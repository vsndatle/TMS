import { ActionIcon, Alert, Badge, Button, Center, Grid, Group, Loader, NumberInput, Paper, ScrollArea, Select, SimpleGrid, Text, TextInput, Textarea, Tooltip } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconAlertTriangle, IconArrowDown, IconArrowLeft, IconDatabaseImport, IconDeviceFloppy, IconPlus, IconReceipt2, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PickBookingModal, type PendingLine } from '../components/PickBookingModal';
import { IdSelect, PageHeader, Panel, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { PRIORITY, TRIP_NEW, TRIP_STATUS, toOptions } from '../lib/constants';
import { fmtDate, fmtMoney, fmtNum, fmtPercent, toNum, todayStr } from '../lib/format';
import { useSession } from '../lib/session';
import { calcTrip, costAmount } from '../lib/tripCalc';

/** Dòng yêu cầu trong chuyến: thông tin lấy từ yêu cầu (chỉ đọc) + phần điều phối nhập */
interface TripLine extends Omit<PendingLine, 'note' | 'draftTrips'> {
  /** Dòng đã được chuyến khác xác nhận (chuyến này còn Tạo mới): lưu chuyến Đang booking sẽ bị chặn */
  confirmedTripCode?: string | null;
  pickupDate: string | null;
  dropDate: string | null;
  dailyFuelPrice: number | string;
  quotedFuelPrice: number | string;
  fuelLiters: number | string;
  accountingUnitId: number | null;
}
interface CostLine {
  key: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  stopLocationId: number | null;
  costTypeId: number | null;
  price: number | string;
  quantity: number | string;
  pickupDate: string | null;
  dropDate: string | null;
  note: string;
  isManual: boolean;
}
interface Header {
  tripDate: string | null;
  status: number;
  carrierId: number | null;
  /** Tuyến của chuyến: chọn trong báo giá của nhà cung cấp (phản hồi BA đợt 1), không lấy theo dòng yêu cầu */
  fromLocationId: number | null;
  toLocationId: number | null;
  capacity: string | null;
  driverName: string;
  driverPhone: string;
  plateNo: string;
  pickupDate: string | null;
  dropDate: string | null;
  invoiceNo: string;
  invoiceCompanyId: number | null;
  note: string;
}
interface TripDetail {
  id: number;
  code: string;
  creatorName: string;
  tripDate: string;
  status: number;
  carrierId: number;
  driverName: string | null;
  driverPhone: string | null;
  plateNo: string | null;
  fromLocationId: number;
  toLocationId: number;
  capacity: string;
  km: number;
  freightPrice: number;
  rateCardId: number | null;
  rateValidFrom: string | null;
  rateValidTo: string | null;
  pickupDate: string;
  dropDate: string;
  invoiceNo: string | null;
  invoiceCompanyId: number | null;
  note: string | null;
  version: number;
  bookings: (Omit<TripLine, 'dailyFuelPrice' | 'quotedFuelPrice' | 'fuelLiters'> & { dailyFuelPrice: number | null; quotedFuelPrice: number | null; fuelLiters: number | null })[];
  costs: (Omit<CostLine, 'key' | 'note' | 'price' | 'quantity'> & { note: string | null; price: number; quantity: number })[];
}
/** Tuyến trong báo giá của nhà cung cấp tại ngày lập (GET /rate-cards/carrier-routes) */
interface CarrierRoute {
  fromLocationId: number;
  fromName: string;
  toLocationId: number;
  toName: string;
}
interface RouteRate {
  rateCardId: number;
  capacity: string;
  km: number;
  price: number;
  validFrom: string;
  validTo: string | null;
}
interface Lookup {
  routes: RouteRate[];
  costs: { capacity: string; items: { fromLocationId: number; toLocationId: number; stopLocationId: number | null; costTypeId: number; price: number }[] }[];
}
/** Kết quả lấy báo giá: nhớ điều kiện đã tra để biết còn dùng được không */
interface Offers extends Lookup {
  carrierId: number;
  fromId: number;
  toId: number;
  tripDate: string;
}
/** Báo giá chuyến đang dùng: chụp lại khi lấy báo giá, lưu theo chuyến; chỉ đổi khi bấm Lấy báo giá hoặc đổi nhà cung cấp/tải trọng */
interface Quote extends RouteRate {
  carrierId: number;
  fromId: number;
  toId: number;
  /** Ngày lập lúc lấy báo giá */
  tripDate: string;
}

const sameCapacity = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

let seq = 1;
const blankCost = (h: Header, from: number | null, to: number | null): CostLine => ({
  key: seq++,
  fromLocationId: from,
  toLocationId: to,
  stopLocationId: null,
  costTypeId: null,
  price: '',
  quantity: 1,
  pickupDate: h.pickupDate,
  dropDate: h.dropDate,
  note: '',
  isManual: true,
});

export function TripEditorPage() {
  const { id } = useParams();
  const tripId = id ? Number(id) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const costTypes = useCatalog('cost-types');
  const units = useCatalog('accounting-units');
  const invoiceCompanies = useCatalog('invoice-companies');

  const detail = useQuery({ queryKey: ['trip', tripId], queryFn: () => api<TripDetail>(`/trips/${tripId}`), enabled: !!tripId });
  const d = detail.data;
  const today = todayStr();
  const [h, setH] = useState<Header | null>(
    tripId
      ? null
      : {
          tripDate: today,
          status: 2,
          carrierId: null,
          fromLocationId: null,
          toLocationId: null,
          capacity: null,
          driverName: '',
          driverPhone: '',
          plateNo: '',
          pickupDate: today,
          dropDate: today,
          invoiceNo: '',
          invoiceCompanyId: null,
          note: '',
        },
  );
  const [lines, setLines] = useState<TripLine[]>([]);
  const [costs, setCosts] = useState<CostLine[]>([]);
  const [picking, setPicking] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [offers, setOffers] = useState<Offers | null>(null);
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    if (!d) return;
    setQuote(
      d.rateCardId && d.rateValidFrom
        ? {
            rateCardId: d.rateCardId,
            capacity: d.capacity,
            km: d.km,
            price: d.freightPrice,
            validFrom: d.rateValidFrom,
            validTo: d.rateValidTo,
            carrierId: d.carrierId,
            fromId: d.fromLocationId,
            toId: d.toLocationId,
            tripDate: d.tripDate,
          }
        : null,
    );
    setH({
      tripDate: d.tripDate,
      status: d.status,
      carrierId: d.carrierId,
      fromLocationId: d.fromLocationId,
      toLocationId: d.toLocationId,
      capacity: d.capacity,
      driverName: d.driverName ?? '',
      driverPhone: d.driverPhone ?? '',
      plateNo: d.plateNo ?? '',
      pickupDate: d.pickupDate,
      dropDate: d.dropDate,
      invoiceNo: d.invoiceNo ?? '',
      invoiceCompanyId: d.invoiceCompanyId,
      note: d.note ?? '',
    });
    setLines(d.bookings.map((b) => ({ ...b, dailyFuelPrice: b.dailyFuelPrice ?? '', quotedFuelPrice: b.quotedFuelPrice ?? '', fuelLiters: b.fuelLiters ?? '' })));
    setCosts(d.costs.map((c) => ({ ...c, key: seq++, note: c.note ?? '' })));
  }, [d]);

  const routeOf = (x: Header | null) => (x?.fromLocationId && x.toLocationId ? { fromId: x.fromLocationId, toId: x.toLocationId } : null);
  const route = routeOf(h);

  // Bước 1: nhà cung cấp có báo giá đã duyệt còn hiệu lực tại Ngày lập (chỉ để lọc danh sách chọn)
  const carrierQ = useQuery({
    queryKey: ['rate-carriers', h?.tripDate],
    queryFn: () => api<{ id: number; name: string }[]>(`/rate-cards/carriers${qs({ date: h!.tripDate })}`),
    enabled: !!h?.tripDate,
  });
  // Bước 2: nơi đi → nơi đến trong báo giá của nhà cung cấp đã chọn
  const routesQ = useQuery({
    queryKey: ['rate-carrier-routes', h?.carrierId, h?.tripDate],
    queryFn: () => api<CarrierRoute[]>(`/rate-cards/carrier-routes${qs({ carrierId: h!.carrierId, date: h!.tripDate })}`),
    enabled: !!h?.carrierId && !!h?.tripDate,
  });

  // Báo giá đang dùng còn khớp nhà cung cấp và tuyến hiện tại không (đổi ngày lập vẫn giữ giá đã lấy)
  const activeQuote = quote && route && h && quote.carrierId === h.carrierId && quote.fromId === route.fromId && quote.toId === route.toId && sameCapacity(quote.capacity, h.capacity) ? quote : null;
  // Danh sách tải trọng của lần lấy báo giá gần nhất: chỉ dùng khi cùng nhà cung cấp, tuyến và ngày lập
  const activeOffers = offers && route && h && offers.carrierId === h.carrierId && offers.fromId === route.fromId && offers.toId === route.toId && offers.tripDate === h.tripDate ? offers : null;
  const freightPrice = activeQuote?.price ?? null;
  const km = activeQuote?.km ?? null;
  const quoteStale = !!activeQuote && !!h && activeQuote.tripDate !== h.tripDate;

  const calc = useMemo(
    () =>
      calcTrip(
        freightPrice ?? 0,
        lines.map((l) => ({ volumeM3: l.volumeM3, weightKg: l.weightKg, dailyFuelPrice: toNum(l.dailyFuelPrice), quotedFuelPrice: toNum(l.quotedFuelPrice), fuelLiters: toNum(l.fuelLiters) })),
        costs.map((c) => costAmount(toNum(c.price) ?? 0, toNum(c.quantity) ?? 0)),
      ),
    [freightPrice, lines, costs],
  );

  /** Bước 3: tra báo giá đã duyệt mới nhất tại Ngày lập cho từng tải trọng của tuyến (không đổi giá chuyến) */
  const loadOffers = async (header: Header): Promise<Offers | null> => {
    const r = routeOf(header);
    if (!r || !header.carrierId || !header.tripDate) {
      notifyError(new Error('Chọn ngày lập, nhà cung cấp, nơi đi và nơi đến trước khi lấy báo giá.'));
      return null;
    }
    setQuoting(true);
    try {
      const data = await api<Lookup>(`/rate-cards/lookup${qs({ carrierId: header.carrierId, fromId: r.fromId, toId: r.toId, date: header.tripDate })}`);
      const o: Offers = { ...data, carrierId: header.carrierId, fromId: r.fromId, toId: r.toId, tripDate: header.tripDate };
      setOffers(o);
      if (!data.routes.length) notifyError(new Error(`Nhà cung cấp chưa có báo giá đã duyệt cho tuyến này tại ngày ${fmtDate(header.tripDate)}.`));
      return o;
    } catch (e) {
      notifyError(e);
      return null;
    } finally {
      setQuoting(false);
    }
  };

  /** Áp báo giá của một tải trọng: giá cước, số km, và chi phí cấu hình (thay dòng chi phí theo báo giá, giữ dòng nhập tay) */
  const applyRate = (o: Offers, r: RouteRate, header: Header) => {
    setH((cur) => (cur ? { ...cur, capacity: r.capacity } : cur));
    setQuote({ ...r, carrierId: o.carrierId, fromId: o.fromId, toId: o.toId, tripDate: o.tripDate });
    const items = o.costs.find((c) => sameCapacity(c.capacity, r.capacity))?.items ?? [];
    setCosts((old) => {
      const auto = old.filter((c) => !c.isManual);
      return [
        ...items.map((it) => {
          // Giữ số lượng, ngày, ghi chú đã nhập của dòng chi phí cùng loại, cùng chặng
          const prev = auto.find((c) => c.costTypeId === it.costTypeId && c.fromLocationId === it.fromLocationId && c.toLocationId === it.toLocationId && c.stopLocationId === it.stopLocationId);
          return {
            ...blankCost(header, it.fromLocationId, it.toLocationId),
            stopLocationId: it.stopLocationId,
            costTypeId: it.costTypeId,
            price: it.price,
            isManual: false,
            ...(prev ? { quantity: prev.quantity, pickupDate: prev.pickupDate, dropDate: prev.dropDate, note: prev.note } : {}),
          };
        }),
        ...old.filter((c) => c.isManual),
      ];
    });
  };

  /** Nút Lấy báo giá: lấy lại báo giá mới nhất tại Ngày lập cho tải trọng đang chọn */
  const fetchQuote = async (header: Header, before: number | null = activeQuote?.price ?? null) => {
    const o = await loadOffers(header);
    if (!o || !o.routes.length) return;
    const r = o.routes.find((x) => sameCapacity(x.capacity, header.capacity)) ?? (o.routes.length === 1 ? o.routes[0] : undefined);
    if (!r) {
      setQuote(null);
      setH((cur) => (cur ? { ...cur, capacity: null } : cur));
      // Chưa chọn tải trọng (vừa chọn nhà cung cấp có nhiều tải trọng): danh sách đã có, người dùng tự chọn
      if (header.capacity) notifyError(new Error(`Tải trọng ${header.capacity} không có trong báo giá mới nhất: chọn lại tải trọng.`));
      return;
    }
    applyRate(o, r, header);
    notifyOk(
      before !== null && before !== r.price
        ? `Đã lấy báo giá hiệu lực từ ${fmtDate(r.validFrom)}: giá cước ${fmtMoney(before)} → ${fmtMoney(r.price)} đ.`
        : `Đã lấy báo giá hiệu lực từ ${fmtDate(r.validFrom)}: giá cước ${fmtMoney(r.price)} đ.`,
    );
  };

  /** Đổi nhà cung cấp hoặc tuyến: bỏ báo giá và chi phí theo báo giá cũ; đủ nhà cung cấp + tuyến thì lấy báo giá mới */
  const changeQuoteKey = (next: Header) => {
    setH(next);
    setQuote(null);
    setCosts((old) => old.filter((c) => c.isManual));
    if (next.carrierId && routeOf(next)) void fetchQuote(next, null);
  };
  /** Đổi nhà cung cấp: giữ tuyến đang chọn (so giá các nhà cung cấp cùng tuyến), chọn lại tải trọng */
  const changeCarrier = (carrierId: number | null) => h && changeQuoteKey({ ...h, carrierId, capacity: null });
  const carrierRoutes = routesQ.data ?? [];
  /** Đổi nơi đi: giữ nơi đến nếu báo giá có tuyến đó, báo giá chỉ có một nơi đến thì chọn luôn */
  const changeFrom = (fromLocationId: number | null) => {
    if (!h) return;
    const tos = carrierRoutes.filter((r) => r.fromLocationId === fromLocationId);
    const toLocationId = tos.some((r) => r.toLocationId === h.toLocationId) ? h.toLocationId : tos.length === 1 ? tos[0].toLocationId : null;
    changeQuoteKey({ ...h, fromLocationId, toLocationId, capacity: null });
  };
  const changeTo = (toLocationId: number | null) => h && changeQuoteKey({ ...h, toLocationId, capacity: null });

  /** Chọn tải trọng trong danh sách vừa lấy báo giá */
  const changeCapacity = (capacity: string | null) => {
    if (!h) return;
    const r = activeOffers?.routes.find((x) => sameCapacity(x.capacity, capacity));
    if (activeOffers && r) applyRate(activeOffers, r, h);
    else {
      setH({ ...h, capacity });
      if (!capacity) setQuote(null);
    }
  };

  const pick = (picked: PendingLine[]) => {
    if (!h) return;
    setLines((old) => [
      ...old,
      ...picked.map((p) => ({
        ...p,
        pickupDate: h.pickupDate ?? p.readyDate,
        dropDate: h.dropDate ?? p.expectedDate,
        dailyFuelPrice: old[0]?.dailyFuelPrice ?? '',
        quotedFuelPrice: old[0]?.quotedFuelPrice ?? '',
        fuelLiters: '',
        accountingUnitId: null,
      })),
    ]);
    setPicking(false);
  };

  const setLine = (lineId: number, patch: Partial<TripLine>) => setLines(lines.map((l) => (l.bookingLineId === lineId ? { ...l, ...patch } : l)));
  const fillDown = (k: 'dailyFuelPrice' | 'quotedFuelPrice' | 'fuelLiters' | 'accountingUnitId' | 'pickupDate' | 'dropDate') => {
    if (!lines.length) return;
    const v = lines[0][k];
    setLines(lines.map((l) => ({ ...l, [k]: v })));
  };
  const setCost = (key: number, patch: Partial<CostLine>) => setCosts(costs.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  /** Đổi ngày nhận/hạ của chuyến: dòng đang theo ngày cũ (hoặc trống) đi theo ngày mới */
  const setHeaderDate = (k: 'pickupDate' | 'dropDate', v: string | null) => {
    if (!h) return;
    const prev = h[k];
    setH({ ...h, [k]: v });
    setLines(lines.map((l) => (l[k] === prev || !l[k] ? { ...l, [k]: v } : l)));
    setCosts(costs.map((c) => (c[k] === prev || !c[k] ? { ...c, [k]: v } : c)));
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!h) return null;
      if (!lines.length) throw new Error('Chuyến cần ít nhất một yêu cầu book xe (bấm Lấy dữ liệu).');
      if (!h.tripDate || !h.pickupDate || !h.dropDate) throw new Error('Nhập đủ ngày lập, ngày nhận, ngày hạ.');
      if (!h.carrierId) throw new Error('Chưa chọn nhà cung cấp.');
      if (!h.fromLocationId || !h.toLocationId) throw new Error('Chưa chọn nơi đi, nơi đến của chuyến.');
      if (!h.capacity) throw new Error('Chưa chọn tải trọng.');
      if (!activeQuote) throw new Error('Chưa lấy báo giá cho nhà cung cấp, tuyến và tải trọng này: bấm Lấy báo giá.');
      const bookings = lines.map((l, i) => {
        if (!l.pickupDate || !l.dropDate) throw new Error(`Yêu cầu dòng ${i + 1}: nhập ngày nhận hàng, ngày hạ hàng.`);
        return {
          bookingLineId: l.bookingLineId,
          pickupDate: l.pickupDate,
          dropDate: l.dropDate,
          dailyFuelPrice: toNum(l.dailyFuelPrice),
          quotedFuelPrice: toNum(l.quotedFuelPrice),
          fuelLiters: toNum(l.fuelLiters),
          accountingUnitId: l.accountingUnitId,
        };
      });
      const costBody = costs.map((c, i) => {
        if (!c.fromLocationId || !c.toLocationId || !c.costTypeId || toNum(c.price) === null) throw new Error(`Chi phí dòng ${i + 1}: nhập đủ nơi đi, nơi đến, loại chi phí, giá.`);
        const quantity = toNum(c.quantity);
        if (quantity === null || quantity <= 0) throw new Error(`Chi phí dòng ${i + 1}: số lượng phải lớn hơn 0.`);
        return {
          fromLocationId: c.fromLocationId,
          toLocationId: c.toLocationId,
          stopLocationId: c.stopLocationId,
          costTypeId: c.costTypeId,
          price: toNum(c.price)!,
          quantity,
          pickupDate: c.pickupDate,
          dropDate: c.dropDate,
          note: c.note,
          isManual: c.isManual,
        };
      });
      const body = { ...h, rateCardId: activeQuote.rateCardId, bookings, costs: costBody, version: d?.version };
      if (tripId) {
        await api(`/trips/${tripId}`, { method: 'PUT', body });
        return null;
      }
      return api<{ id: number; code: string }>('/trips', { method: 'POST', body });
    },
    onSuccess: (created) => {
      notifyOk(created ? `Đã tạo chuyến ${created.code}.` : 'Đã lưu chuyến.');
      for (const k of ['trips', 'bookings', 'pending-lines', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] });
      if (created) navigate(`/trips/${created.id}`, { replace: true });
      else void detail.refetch();
    },
    onError: notifyError,
  });

  const remove = useMutation({
    mutationFn: () => api(`/trips/${tripId}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa chuyến. Các dòng yêu cầu trở về Chờ xác nhận (trừ dòng đã được chuyến khác xác nhận).');
      for (const k of ['trips', 'bookings', 'pending-lines', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] });
      navigate('/trips');
    },
    onError: notifyError,
  });

  if (tripId && detail.isError) {
    return (
      <Alert color="red" title="Không mở được chuyến">
        {(detail.error as Error).message}
      </Alert>
    );
  }
  if (!h) {
    return (
      <Center h={300}>
        <Loader />
      </Center>
    );
  }

  const carrierIds = carrierQ.data?.map((c) => c.id);
  const carrierOpts = carriers.options([h.carrierId]).filter((o) => !carrierIds || carrierIds.includes(Number(o.value)) || Number(o.value) === h.carrierId);
  // Tuyến đang lưu mà báo giá hiện tại không còn (chuyến cũ, đổi ngày lập): vẫn hiện để không mất giá trị
  const missing = (id: number | null, inList: boolean) => (id && !inList ? [{ value: String(id), label: routesQ.data ? `${locations.name(id)} (không có trong báo giá)` : locations.name(id) }] : []);
  const fromList = [...new Map(carrierRoutes.map((r) => [r.fromLocationId, r.fromName])).entries()].map(([id, name]) => ({ value: String(id), label: name }));
  const fromOpts = [...fromList, ...missing(h.fromLocationId, fromList.some((o) => Number(o.value) === h.fromLocationId))];
  const toList = carrierRoutes.filter((r) => r.fromLocationId === h.fromLocationId).map((r) => ({ value: String(r.toLocationId), label: r.toName }));
  const toOpts = [...toList, ...missing(h.toLocationId, toList.some((o) => Number(o.value) === h.toLocationId))];
  const capacityOpts = (activeOffers?.routes ?? []).map((r) => ({ value: r.capacity, label: `${r.capacity} · ${fmtMoney(r.price)} đ` }));
  if (h.capacity && !capacityOpts.some((o) => sameCapacity(o.value, h.capacity)))
    capacityOpts.push({ value: h.capacity, label: activeOffers ? `${h.capacity} (không có trong báo giá mới nhất)` : `${h.capacity} · ${fmtMoney(activeQuote?.price)} đ` });
  const locOpts = locations.options(costs.flatMap((c) => [c.fromLocationId, c.toLocationId, c.stopLocationId]));
  const unitOpts = units.options(lines.map((l) => l.accountingUnitId));
  const noRate = !!activeOffers && !activeOffers.routes.length;
  const sum = (k: 'packages' | 'weightKg' | 'volumeM3') => lines.reduce((s, l) => s + (l[k] || 0), 0);
  const fillBtn = (k: Parameters<typeof fillDown>[0]) =>
    lines.length > 1 && (
      <Tooltip label="Áp dụng giá trị dòng đầu cho tất cả dòng">
        <ActionIcon size="xs" variant="subtle" onClick={() => fillDown(k)} ml={2}>
          <IconArrowDown size={12} />
        </ActionIcon>
      </Tooltip>
    );

  return (
    <>
      <PageHeader
        title={d ? `Chuyến vận chuyển ${d.code}` : 'Thêm chuyến vận chuyển'}
        crumb="Danh mục chức năng / Chuyến vận chuyển"
        actions={
          <>
            <Button variant="default" component={Link} to="/trips" leftSection={<IconArrowLeft size={16} />}>
              Danh sách
            </Button>
            {d && (
              <Button variant="light" color="red" leftSection={<IconTrash size={16} />} onClick={() => confirmDelete(`chuyến ${d.code}`, () => remove.mutate())}>
                Xóa
              </Button>
            )}
            <Button leftSection={<IconDeviceFloppy size={16} />} loading={save.isPending} onClick={() => save.mutate()}>
              Lưu
            </Button>
          </>
        }
      />
      <Panel
        title="Thông tin chuyến"
        right={
          <Tooltip label="Lấy báo giá đã duyệt mới nhất tại Ngày lập; giá chuyến chỉ đổi khi bấm nút này">
            <Button size="xs" color="teal" leftSection={<IconReceipt2 size={14} />} loading={quoting} disabled={!route || !h.carrierId} onClick={() => void fetchQuote(h)}>
              Lấy báo giá
            </Button>
          </Tooltip>
        }
      >
        <Grid>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Mã chuyến" value={d?.code ?? '(Tự động)'} disabled />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Người lập" value={d?.creatorName ?? user?.fullName ?? ''} disabled />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <DateInput label="Ngày lập" required valueFormat="DD/MM/YYYY" value={h.tripDate} onChange={(v) => setH({ ...h, tripDate: v })} description="Lấy báo giá mới nhất tại ngày này" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <Select
              label="Trạng thái"
              required
              allowDeselect={false}
              data={toOptions(TRIP_STATUS)}
              value={String(h.status)}
              onChange={(v) => v && setH({ ...h, status: Number(v) })}
              description={h.status === TRIP_NEW ? 'Chưa xác nhận dòng nào; chuyến khác vẫn lấy được các dòng' : 'Các dòng của chuyến được xác nhận'}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <IdSelect
              label="Nhà cung cấp"
              required
              data={carrierOpts}
              value={h.carrierId}
              onChange={changeCarrier}
              description={carrierIds ? `${carrierIds.length} nhà cung cấp có báo giá đã duyệt tại ngày lập` : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <IdSelect
              label="Nơi đi"
              required
              data={fromOpts}
              value={h.fromLocationId}
              onChange={changeFrom}
              disabled={!h.carrierId}
              placeholder={h.carrierId ? undefined : 'Chọn nhà cung cấp trước'}
              description={h.carrierId && routesQ.data ? `${fromList.length} nơi đi trong báo giá` : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <IdSelect
              label="Nơi đến"
              required
              data={toOpts}
              value={h.toLocationId}
              onChange={changeTo}
              disabled={!h.carrierId || !h.fromLocationId}
              placeholder={h.fromLocationId ? undefined : 'Chọn nơi đi trước'}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <Select
              label="Tải trọng"
              required
              data={capacityOpts}
              value={h.capacity}
              onChange={changeCapacity}
              onDropdownOpen={() => {
                // Chưa có danh sách tải trọng (chuyến cũ mở lại, hoặc đã đổi ngày lập): tra danh sách, chưa đổi giá
                if (!activeOffers && !quoting && route && h.carrierId && h.tripDate) void loadOffers(h);
              }}
              disabled={!route || !h.carrierId}
              placeholder={route ? undefined : 'Chọn nơi đi, nơi đến trước'}
              rightSection={quoting ? <Loader size={14} /> : undefined}
              error={noRate ? 'Nhà cung cấp chưa có báo giá đã duyệt cho tuyến này tại ngày lập' : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Số km" value={fmtNum(km)} readOnly className="readonly-input" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Giá cước" value={fmtMoney(freightPrice)} placeholder="Chưa lấy báo giá" readOnly className="readonly-input" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <DateInput label="Ngày nhận" required valueFormat="DD/MM/YYYY" value={h.pickupDate} onChange={(v) => setHeaderDate('pickupDate', v)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <DateInput label="Ngày hạ" required valueFormat="DD/MM/YYYY" value={h.dropDate} onChange={(v) => setHeaderDate('dropDate', v)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Tên tài xế" maxLength={150} value={h.driverName} onChange={(e) => setH({ ...h, driverName: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="SĐT tài xế" maxLength={30} value={h.driverPhone} onChange={(e) => setH({ ...h, driverPhone: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Biển số xe" maxLength={30} value={h.plateNo} onChange={(e) => setH({ ...h, plateNo: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <IdSelect
              label="Công ty xuất hóa đơn"
              data={invoiceCompanies.options([h.invoiceCompanyId])}
              value={h.invoiceCompanyId}
              onChange={(v) => setH({ ...h, invoiceCompanyId: v })}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Số hóa đơn" maxLength={50} value={h.invoiceNo} onChange={(e) => setH({ ...h, invoiceNo: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 9 }}>
            <Textarea label="Ghi chú" autosize minRows={1} maxRows={4} maxLength={1000} value={h.note} onChange={(e) => setH({ ...h, note: e.currentTarget.value })} />
          </Grid.Col>
        </Grid>
        <Text size="xs" mt="sm" c={quoteStale || (!activeQuote && route && h.carrierId) ? 'orange.8' : 'dimmed'}>
          {activeQuote
            ? `Báo giá đang dùng: hiệu lực từ ${fmtDate(activeQuote.validFrom)}${activeQuote.validTo ? ` đến ${fmtDate(activeQuote.validTo)}` : ''}, lấy theo ngày lập ${fmtDate(activeQuote.tripDate)}. Giá lưu theo chuyến, chỉ đổi khi bấm Lấy báo giá.`
            : route && h.carrierId
              ? 'Chưa lấy báo giá cho nhà cung cấp, tuyến và tải trọng này: bấm Lấy báo giá.'
              : 'Chọn nhà cung cấp → nơi đi, nơi đến → tải trọng: hệ thống lấy giá cước và chi phí trong báo giá đã duyệt mới nhất tại ngày lập.'}
          {quoteStale && ' Ngày lập đã đổi so với lúc lấy báo giá: bấm Lấy báo giá nếu muốn áp giá theo ngày mới.'}
        </Text>
      </Panel>

      <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
        {[
          ['Giá cước', freightPrice ?? 0],
          ['Tổng chi phí phát sinh', calc.costTotal],
          ['Tổng thành tiền tăng cước', calc.surchargeTotal],
          ['Tổng tiền', calc.totalAmount],
        ].map(([label, v], i) => (
          <Paper key={label} withBorder radius="md" p="sm" bg={i === 3 ? 'blue.0' : undefined}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text fw={700} fz={i === 3 ? 22 : 18} c={i === 3 ? 'blue.8' : undefined}>
              {fmtMoney(v as number)}
            </Text>
          </Paper>
        ))}
      </SimpleGrid>

      <Panel
        title={`Danh sách yêu cầu book xe (${lines.length})`}
        right={
          <Button size="xs" leftSection={<IconDatabaseImport size={14} />} onClick={() => setPicking(true)}>
            Lấy dữ liệu
          </Button>
        }
      >
        <ScrollArea type="auto" offsetScrollbars>
          <table className="edit-grid">
            <thead>
              <tr>
                <th style={{ width: 44 }}>STT</th>
                <th>Mã yêu cầu</th>
                <th>Người yêu cầu</th>
                <th>Khách hàng</th>
                <th>Tuyến của dòng</th>
                <th>Số kiện</th>
                <th>Kg</th>
                <th>m³</th>
                <th>Ưu tiên</th>
                <th>Ngày mong muốn</th>
                <th className="req" style={{ width: 140 }}>
                  Ngày nhận hàng{fillBtn('pickupDate')}
                </th>
                <th className="req" style={{ width: 140 }}>
                  Ngày hạ hàng{fillBtn('dropDate')}
                </th>
                <th style={{ width: 120 }}>Giá dầu theo ngày{fillBtn('dailyFuelPrice')}</th>
                <th style={{ width: 120 }}>Dầu báo giá{fillBtn('quotedFuelPrice')}</th>
                <th style={{ width: 110 }}>Số lít tiêu hao{fillBtn('fuelLiters')}</th>
                <th>Định mức báo giá theo tuyến</th>
                <th>% biên độ tăng</th>
                <th>Thành tiền tăng cộng cước</th>
                <th style={{ minWidth: 190 }}>Đơn vị hạch toán{fillBtn('accountingUnitId')}</th>
                <th>Chi phí phân bổ</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const c = calc.bookings[i];
                return (
                  <tr key={l.bookingLineId}>
                    <td className="ro">{i + 1}</td>
                    <td className="ro">
                      <Group gap={4} wrap="nowrap">
                        <Text component={Link} to={`/bookings/${l.bookingId}`} size="sm" c="blue">
                          {l.bookingCode}
                        </Text>
                        {l.confirmedTripCode && (
                          <Tooltip label={`Dòng đã xác nhận booking ở chuyến ${l.confirmedTripCode}: gỡ khỏi chuyến này trước khi chuyển Đang booking`}>
                            <IconAlertTriangle size={16} color="var(--mantine-color-orange-7)" />
                          </Tooltip>
                        )}
                      </Group>
                    </td>
                    <td className="ro">{l.requesterName}</td>
                    <td className="ro">{l.customerName}</td>
                    <td className="ro">
                      {l.fromName} → {l.toName}
                    </td>
                    <td className="ro num">{fmtNum(l.packages)}</td>
                    <td className="ro num">{fmtNum(l.weightKg)}</td>
                    <td className="ro num">{fmtNum(l.volumeM3)}</td>
                    <td className="ro">
                      <StatusBadge map={PRIORITY} value={l.priority} />
                    </td>
                    <td className="ro">{fmtDate(l.expectedDate)}</td>
                    <td>
                      <DateInput valueFormat="DD/MM/YYYY" value={l.pickupDate} onChange={(v) => setLine(l.bookingLineId, { pickupDate: v })} />
                    </td>
                    <td>
                      <DateInput valueFormat="DD/MM/YYYY" value={l.dropDate} onChange={(v) => setLine(l.bookingLineId, { dropDate: v })} />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={2} value={l.dailyFuelPrice} onChange={(v) => setLine(l.bookingLineId, { dailyFuelPrice: v })} />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={2} value={l.quotedFuelPrice} onChange={(v) => setLine(l.bookingLineId, { quotedFuelPrice: v })} />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={3} value={l.fuelLiters} onChange={(v) => setLine(l.bookingLineId, { fuelLiters: v })} />
                    </td>
                    <td className="ro num">{fmtMoney(c?.routeQuota)}</td>
                    <td className="ro num">{fmtPercent(c?.increaseRate)}</td>
                    <td className="ro num">{fmtMoney(c?.surchargeAmount)}</td>
                    <td>
                      <IdSelect data={unitOpts} value={l.accountingUnitId} onChange={(v) => setLine(l.bookingLineId, { accountingUnitId: v })} />
                    </td>
                    <td className="ro num">
                      <b>{fmtMoney(c?.allocatedAmount)}</b>
                    </td>
                    <td>
                      <Tooltip label="Gỡ khỏi chuyến (dòng trở về Chờ xác nhận khi lưu)">
                        <ActionIcon variant="subtle" color="red" onClick={() => setLines(lines.filter((x) => x.bookingLineId !== l.bookingLineId))}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </td>
                  </tr>
                );
              })}
              {!lines.length && (
                <tr>
                  <td colSpan={21} style={{ textAlign: 'center', color: '#868e96', padding: 16 }}>
                    Chưa có yêu cầu. Bấm <b>Lấy dữ liệu</b> để chọn các dòng yêu cầu đang chờ xác nhận.
                  </td>
                </tr>
              )}
            </tbody>
            {lines.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>Tổng cộng</td>
                  <td className="num">{fmtNum(sum('packages'))}</td>
                  <td className="num">{fmtNum(sum('weightKg'))}</td>
                  <td className="num">{fmtNum(sum('volumeM3'))}</td>
                  <td colSpan={9} />
                  <td className="num">{fmtMoney(calc.surchargeTotal)}</td>
                  <td />
                  <td className="num">{fmtMoney(calc.bookings.reduce((s, b) => s + b.allocatedAmount, 0))}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </ScrollArea>
        <Text size="xs" c="dimmed" mt={6}>
          Định mức = số lít × dầu báo giá · % biên độ tăng = (giá dầu theo ngày − dầu báo giá) / dầu báo giá · Thành tiền tăng = định mức × % biên độ tăng · Chi phí phân bổ = (giá cước + chi phí phát sinh) chia theo m³ + thành tiền tăng của dòng.
        </Text>
      </Panel>

      <Panel
        title={`Chi phí phát sinh (${costs.length})`}
        right={
          <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setCosts([...costs, blankCost(h, route?.fromId ?? null, route?.toId ?? null)])}>
            Thêm chi phí
          </Button>
        }
      >
        <ScrollArea type="auto" offsetScrollbars>
          <table className="edit-grid">
            <thead>
              <tr>
                <th style={{ width: 44 }}>STT</th>
                <th className="req" style={{ minWidth: 160 }}>Nơi đi</th>
                <th className="req" style={{ minWidth: 160 }}>Nơi đến</th>
                <th style={{ minWidth: 160 }}>Địa điểm dừng</th>
                <th className="req" style={{ minWidth: 190 }}>Loại chi phí</th>
                <th className="req" style={{ width: 140 }}>Giá</th>
                <th className="req" style={{ width: 100 }}>Số lượng</th>
                <th style={{ width: 130 }}>Thành tiền</th>
                <th style={{ width: 140 }}>Ngày nhận</th>
                <th style={{ width: 140 }}>Ngày hạ</th>
                <th style={{ minWidth: 200 }}>Ghi chú</th>
                <th style={{ width: 90 }}>Nguồn</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {costs.map((c, i) => (
                <tr key={c.key}>
                  <td className="ro">{i + 1}</td>
                  <td>
                    <IdSelect data={locOpts} value={c.fromLocationId} onChange={(v) => setCost(c.key, { fromLocationId: v })} />
                  </td>
                  <td>
                    <IdSelect data={locOpts} value={c.toLocationId} onChange={(v) => setCost(c.key, { toLocationId: v })} />
                  </td>
                  <td>
                    <IdSelect data={locOpts} value={c.stopLocationId} onChange={(v) => setCost(c.key, { stopLocationId: v })} />
                  </td>
                  <td>
                    <IdSelect data={costTypes.options([c.costTypeId])} value={c.costTypeId} onChange={(v) => setCost(c.key, { costTypeId: v })} />
                  </td>
                  <td>
                    <NumberInput min={0} decimalScale={2} value={c.price} onChange={(v) => setCost(c.key, { price: v })} />
                  </td>
                  <td>
                    <NumberInput min={0} decimalScale={3} value={c.quantity} onChange={(v) => setCost(c.key, { quantity: v })} />
                  </td>
                  <td className="ro num">{fmtMoney(costAmount(toNum(c.price) ?? 0, toNum(c.quantity) ?? 0))}</td>
                  <td>
                    <DateInput valueFormat="DD/MM/YYYY" clearable value={c.pickupDate} onChange={(v) => setCost(c.key, { pickupDate: v })} />
                  </td>
                  <td>
                    <DateInput valueFormat="DD/MM/YYYY" clearable value={c.dropDate} onChange={(v) => setCost(c.key, { dropDate: v })} />
                  </td>
                  <td>
                    <TextInput maxLength={500} value={c.note} onChange={(e) => setCost(c.key, { note: e.currentTarget.value })} />
                  </td>
                  <td className="ro">
                    <Badge size="sm" variant="light" color={c.isManual ? 'gray' : 'blue'} style={{ textTransform: 'none' }}>
                      {c.isManual ? 'Nhập tay' : 'Báo giá'}
                    </Badge>
                  </td>
                  <td>
                    <ActionIcon variant="subtle" color="red" onClick={() => setCosts(costs.filter((x) => x.key !== c.key))}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </td>
                </tr>
              ))}
              {!costs.length && (
                <tr>
                  <td colSpan={13} style={{ textAlign: 'center', color: '#868e96', padding: 12 }}>
                    Chưa có chi phí phát sinh. Chi phí cấu hình trong báo giá được tự điền khi lấy báo giá hoặc chọn tải trọng.
                  </td>
                </tr>
              )}
            </tbody>
            {costs.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={7}>Tổng chi phí phát sinh</td>
                  <td className="num">{fmtMoney(calc.costTotal)}</td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            )}
          </table>
        </ScrollArea>
        <Text size="xs" c="dimmed" mt={6}>
          Thành tiền = Giá × Số lượng. Lấy lại báo giá thì dòng chi phí theo báo giá được nạp lại giá mới (giữ số lượng, ngày, ghi chú đã nhập); dòng nhập tay giữ nguyên.
        </Text>
      </Panel>

      {picking && <PickBookingModal opened onClose={() => setPicking(false)} onPick={pick} exclude={lines.map((l) => l.bookingLineId)} />}
    </>
  );
}
