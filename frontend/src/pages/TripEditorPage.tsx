import { Alert, Center, Group, Loader, Paper, SimpleGrid, Text, TextInput, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconDatabaseImport, IconDeviceFloppy, IconList, IconPlus, IconReceipt2, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DateField } from '../components/DateField';
import { FieldHint } from '../components/FieldHint';
import { PickBookingModal, type PendingLine } from '../components/PickBookingModal';
import { SheetGrid, sheetDate, sheetDecimal, sheetReadonly, sheetText, type SheetColumn } from '../components/SheetGrid';
import { sheetCatalog } from '../components/sheetColumns';
import { ToolButton, ToolSep, Toolbar, useToolHotkeys } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { DotLabel, IdSelect, OptionSelect, Panel, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { PRIORITY, TRIP_NEW, TRIP_STATUS, toOptions } from '../lib/constants';
import { fmtDate, fmtMoney, fmtNum, fmtPercent, todayStr } from '../lib/format';
import { useLeaveGuard } from '../lib/leaveGuard';
import { useSession } from '../lib/session';
import { calcTrip, costAmount, type CalcBookingResult } from '../lib/tripCalc';

/** Dòng yêu cầu trong chuyến: thông tin lấy từ yêu cầu (chỉ đọc) + phần điều phối nhập */
interface TripLine extends Omit<PendingLine, 'note' | 'draftTrips'> {
  /** Dòng đã được chuyến khác xác nhận (chuyến này còn Tạo mới): lưu chuyến Đang booking sẽ bị chặn */
  confirmedTripCode?: string | null;
  pickupDate: string | null;
  dropDate: string | null;
  dailyFuelPrice: number | null;
  quotedFuelPrice: number | null;
  fuelLiters: number | null;
  accountingUnitId: number | null;
}
/** Dòng của lưới yêu cầu: kèm số tính ra của dòng (định mức, biên độ, chi phí phân bổ) để ô chỉ xem vẽ lại theo dữ liệu mới nhất */
type TripRow = TripLine & { calc?: CalcBookingResult };
interface CostLine {
  key: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  stopLocationId: number | null;
  costTypeId: number | null;
  price: number | null;
  quantity: number | null;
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
  bookings: TripLine[];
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
  price: null,
  quantity: 1,
  pickupDate: h.pickupDate,
  dropDate: h.dropDate,
  note: '',
  isManual: true,
});

const amountOf = (c: CostLine) => costAmount(c.price ?? 0, c.quantity ?? 0);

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
  const [h, setHState] = useState<Header | null>(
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
  const [lines, setLinesState] = useState<TripLine[]>([]);
  const [costs, setCostsState] = useState<CostLine[]>([]);
  const [picking, setPicking] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [offers, setOffers] = useState<Offers | null>(null);
  const [quoting, setQuoting] = useState(false);
  // Đã sửa từ lúc mở hoặc lưu gần nhất: tải lại trang, đóng tab thì hỏi lại (như MES)
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(dirty);
  const setH: typeof setHState = (v) => {
    setHState(v);
    setDirty(true);
  };
  const setLines: typeof setLinesState = (v) => {
    setLinesState(v);
    setDirty(true);
  };
  const setCosts: typeof setCostsState = (v) => {
    setCostsState(v);
    setDirty(true);
  };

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
    setHState({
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
    setLinesState(d.bookings);
    setCostsState(d.costs.map((c) => ({ ...c, key: seq++, note: c.note ?? '' })));
    setDirty(false);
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
        lines.map((l) => ({ volumeM3: l.volumeM3, weightKg: l.weightKg, dailyFuelPrice: l.dailyFuelPrice, quotedFuelPrice: l.quotedFuelPrice, fuelLiters: l.fuelLiters })),
        costs.map(amountOf),
      ),
    [freightPrice, lines, costs],
  );
  // Dòng mới mỗi lần số tính đổi (giá cước, chi phí đổi ở lưới khác): lưới vẽ lại ô chi phí phân bổ của mọi dòng
  const rows = useMemo<TripRow[]>(() => lines.map((l, i) => ({ ...l, calc: calc.bookings[i] })), [lines, calc]);

  // Cột của hai lưới chỉ dựng lại khi danh mục tải xong, không theo từng phím gõ (lưới xử lý lại cả lưới khi cột đổi)
  const lineColumns = useMemo<SheetColumn<TripRow>[]>(
    () => [
      sheetReadonly<TripRow>(
        'Mã yêu cầu',
        (r) => (
          <Group gap={4} wrap="nowrap">
            <Text component={Link} to={`/bookings/${r.bookingId}`} size="sm" c="blue">
              {r.bookingCode}
            </Text>
            {r.confirmedTripCode && (
              <Tooltip label={`Dòng đã xác nhận booking ở chuyến ${r.confirmedTripCode}: gỡ khỏi chuyến này trước khi chuyển Đang booking`}>
                <IconAlertTriangle size={16} color="var(--mantine-color-orange-7)" aria-label={`Đã xác nhận ở chuyến ${r.confirmedTripCode}`} />
              </Tooltip>
            )}
          </Group>
        ),
        (r) => r.bookingCode,
        { minWidth: 120, className: (r) => (r.confirmedTripCode ? 'sheet-warn' : undefined) },
      ),
      sheetReadonly<TripRow>('Người yêu cầu', (r) => r.requesterName, (r) => r.requesterName, { minWidth: 130 }),
      sheetReadonly<TripRow>('Khách hàng', (r) => r.customerName, (r) => r.customerName, { minWidth: 160 }),
      sheetReadonly<TripRow>('Tuyến của dòng', (r) => `${r.fromName} → ${r.toName}`, (r) => `${r.fromName} → ${r.toName}`, { minWidth: 180 }),
      sheetReadonly<TripRow>('Số kiện', (r) => fmtNum(r.packages), (r) => r.packages, { align: 'right', minWidth: 80 }),
      sheetReadonly<TripRow>('Kg', (r) => fmtNum(r.weightKg), (r) => r.weightKg, { align: 'right', minWidth: 80 }),
      sheetReadonly<TripRow>('m³', (r) => fmtNum(r.volumeM3), (r) => r.volumeM3, { align: 'right', minWidth: 70 }),
      sheetReadonly<TripRow>('Ưu tiên', (r) => <DotLabel map={PRIORITY} value={r.priority} />, (r) => (r.priority ? (PRIORITY[r.priority]?.label ?? null) : null), { minWidth: 100 }),
      sheetReadonly<TripRow>('Ngày mong muốn', (r) => fmtDate(r.expectedDate), (r) => fmtDate(r.expectedDate) || null, { minWidth: 110 }),
      sheetDate<TripRow>('pickupDate', 'Ngày nhận hàng', { required: true }),
      sheetDate<TripRow>('dropDate', 'Ngày hạ hàng', { required: true }),
      sheetDecimal<TripRow>('dailyFuelPrice', 'Giá dầu theo ngày', { decimals: 2, minWidth: 120 }),
      sheetDecimal<TripRow>('quotedFuelPrice', 'Dầu báo giá', { decimals: 2, minWidth: 110 }),
      sheetDecimal<TripRow>('fuelLiters', 'Số lít tiêu hao', { decimals: 3, minWidth: 110 }),
      sheetReadonly<TripRow>('Định mức báo giá theo tuyến', (r) => fmtMoney(r.calc?.routeQuota), (r) => r.calc?.routeQuota ?? null, { align: 'right', minWidth: 130 }),
      sheetReadonly<TripRow>('% biên độ tăng', (r) => fmtPercent(r.calc?.increaseRate), (r) => fmtPercent(r.calc?.increaseRate) || null, { align: 'right', minWidth: 100 }),
      sheetReadonly<TripRow>('Thành tiền tăng cộng cước', (r) => fmtMoney(r.calc?.surchargeAmount), (r) => r.calc?.surchargeAmount ?? null, { align: 'right', minWidth: 130 }),
      sheetCatalog<TripRow>('accountingUnitId', 'Đơn vị hạch toán', units, { minWidth: 190 }),
      sheetReadonly<TripRow>('Chi phí phân bổ', (r) => fmtMoney(r.calc?.allocatedAmount), (r) => r.calc?.allocatedAmount ?? null, {
        align: 'right',
        minWidth: 130,
        className: () => 'sheet-strong',
      }),
    ],
    [units],
  );
  const costColumns = useMemo<SheetColumn<CostLine>[]>(
    () => [
      sheetCatalog<CostLine>('fromLocationId', 'Nơi đi', locations, { required: true }),
      sheetCatalog<CostLine>('toLocationId', 'Nơi đến', locations, { required: true }),
      sheetCatalog<CostLine>('stopLocationId', 'Địa điểm dừng', locations),
      sheetCatalog<CostLine>('costTypeId', 'Loại chi phí', costTypes, { required: true, minWidth: 180 }),
      sheetDecimal<CostLine>('price', 'Giá', { decimals: 2, required: true, minWidth: 120 }),
      sheetDecimal<CostLine>('quantity', 'Số lượng', { decimals: 3, required: true, minWidth: 90, error: (c) => c.quantity !== null && c.quantity <= 0 }),
      sheetReadonly<CostLine>('Thành tiền', (c) => fmtMoney(amountOf(c)), (c) => amountOf(c), { align: 'right', minWidth: 120 }),
      sheetDate<CostLine>('pickupDate', 'Ngày nhận'),
      sheetDate<CostLine>('dropDate', 'Ngày hạ'),
      sheetText<CostLine>('note', 'Ghi chú', { minWidth: 180 }),
      sheetReadonly<CostLine>('Nguồn', (c) => (c.isManual ? 'Nhập tay' : 'Báo giá'), (c) => (c.isManual ? 'Nhập tay' : 'Báo giá'), { minWidth: 90 }),
    ],
    [locations, costTypes],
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
        dailyFuelPrice: old[0]?.dailyFuelPrice ?? null,
        quotedFuelPrice: old[0]?.quotedFuelPrice ?? null,
        fuelLiters: null,
        accountingUnitId: null,
      })),
    ]);
    setPicking(false);
  };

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
        if (!l.pickupDate || !l.dropDate) throw new Error(`Yêu cầu dòng ${i + 1}: nhập ngày nhận hàng, ngày hạ hàng (ô vàng).`);
        return {
          bookingLineId: l.bookingLineId,
          pickupDate: l.pickupDate,
          dropDate: l.dropDate,
          dailyFuelPrice: l.dailyFuelPrice,
          quotedFuelPrice: l.quotedFuelPrice,
          fuelLiters: l.fuelLiters,
          accountingUnitId: l.accountingUnitId,
        };
      });
      const costBody = costs.map((c, i) => {
        if (!c.fromLocationId || !c.toLocationId || !c.costTypeId || c.price === null) throw new Error(`Chi phí dòng ${i + 1}: nhập đủ nơi đi, nơi đến, loại chi phí, giá (ô vàng).`);
        if (c.quantity === null || c.quantity <= 0) throw new Error(`Chi phí dòng ${i + 1}: số lượng phải lớn hơn 0.`);
        return {
          fromLocationId: c.fromLocationId,
          toLocationId: c.toLocationId,
          stopLocationId: c.stopLocationId,
          costTypeId: c.costTypeId,
          price: c.price,
          quantity: c.quantity,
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
      setDirty(false);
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
      setDirty(false);
      notifyOk('Đã xóa chuyến. Các dòng yêu cầu trở về Chờ xác nhận (trừ dòng đã được chuyến khác xác nhận).');
      for (const k of ['trips', 'bookings', 'pending-lines', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] });
      navigate('/trips');
    },
    onError: notifyError,
  });

  useToolHotkeys({ save: h && !save.isPending ? () => save.mutate() : null });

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
  const noRate = !!activeOffers && !activeOffers.routes.length;
  const sum = (k: 'packages' | 'weightKg' | 'volumeM3') => lines.reduce((s, l) => s + (l[k] || 0), 0);

  const quoteReason = !h.carrierId ? 'Chọn nhà cung cấp trước.' : !route ? 'Chọn nơi đi, nơi đến của chuyến trước.' : null;

  return (
    <WorkPage
      scroll
      title={d ? `Chuyến vận chuyển ${d.code}` : 'Thêm chuyến vận chuyển'}
      subtitle="Chọn nhà cung cấp → nơi đi, nơi đến → tải trọng (giá cước, chi phí lấy theo báo giá đã duyệt tại ngày lập); Lấy dữ liệu để chọn các dòng yêu cầu đang chờ xác nhận; nhập chi phí phát sinh, giá dầu rồi Lưu (Ctrl+S). Tổng tiền tự tính lại khi sửa."
      meta={d && <StatusBadge map={TRIP_STATUS} value={d.status} />}
      toolbar={
        <Toolbar label="Thao tác với chuyến vận chuyển" end={dirty ? <Text size="sm" c="orange.8">Có thay đổi chưa lưu</Text> : undefined}>
          <ToolButton icon={IconList} to="/trips">
            Danh sách
          </ToolButton>
          <ToolButton icon={IconPlus} tone="blue" to="/trips/new">
            Thêm mới
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconDeviceFloppy} primary loading={save.isPending} onClick={() => save.mutate()} shortcut="Ctrl+S">
            Lưu
          </ToolButton>
          <ToolButton icon={IconTrash} tone="red" blockedReason={d ? null : 'Chuyến chưa lưu.'} loading={remove.isPending} onClick={() => d && confirmDelete(`chuyến ${d.code}`, () => remove.mutate())}>
            Xóa
          </ToolButton>
          <ToolSep />
          <ToolButton
            icon={IconReceipt2}
            blockedReason={quoteReason}
            tip="Lấy báo giá đã duyệt mới nhất tại Ngày lập; giá chuyến chỉ đổi khi bấm nút này"
            loading={quoting}
            onClick={() => void fetchQuote(h)}
          >
            Lấy báo giá
          </ToolButton>
          <ToolButton icon={IconDatabaseImport} onClick={() => setPicking(true)} tip="Chọn các dòng yêu cầu book xe đang chờ xác nhận đưa vào chuyến">
            Lấy dữ liệu
          </ToolButton>
        </Toolbar>
      }
    >
      <Panel title="Thông tin chuyến">
        {/* Đầu phiếu như MES: lưới 8 cột thẳng hàng; hàng 1 chứng từ, hàng 2 tuyến và giá (theo thứ tự chọn nhà cung cấp → nơi đi, nơi
            đến → tải trọng), hàng 3 thực hiện, hàng 4 hóa đơn. Ô do hệ thống điền (mã, người lập, số km, giá cước) xám, chỉ đọc */}
        <div className="form-head-wrap">
          <div className="form-head">
            <TextInput label="Mã chuyến" value={d?.code ?? ''} placeholder="Tự sinh khi lưu" readOnly className="field-readonly" />
            <FieldHint hint="Hệ thống lấy báo giá đã duyệt mới nhất tại ngày này.">
              <DateField label="Ngày lập" required clearable={false} value={h.tripDate} onChange={(v) => setH({ ...h, tripDate: v || null })} />
            </FieldHint>
            <FieldHint hint={h.status === TRIP_NEW ? 'Tạo mới: chưa xác nhận dòng nào; chuyến khác vẫn lấy được các dòng.' : 'Các dòng của chuyến được xác nhận booking.'}>
              <OptionSelect label="Trạng thái" required data={toOptions(TRIP_STATUS)} value={String(h.status)} onChange={(v) => v && setH({ ...h, status: Number(v) })} />
            </FieldHint>
            <FieldHint hint={carrierIds ? `${carrierIds.length} nhà cung cấp có báo giá đã duyệt tại ngày lập.` : undefined}>
              <IdSelect className="fh-3" label="Nhà cung cấp" required data={carrierOpts} value={h.carrierId} onChange={changeCarrier} placeholder="Gõ tên hoặc mã để tìm" />
            </FieldHint>
            <TextInput className="fh-2 field-readonly" label="Người lập" value={d?.creatorName ?? user?.fullName ?? ''} readOnly />

            <FieldHint hint={h.carrierId && routesQ.data ? `${fromList.length} nơi đi trong báo giá của nhà cung cấp.` : undefined}>
              <IdSelect
                className="fh-2"
                label="Nơi đi"
                required
                data={fromOpts}
                value={h.fromLocationId}
                onChange={changeFrom}
                disabled={!h.carrierId}
                placeholder={h.carrierId ? 'Gõ để tìm' : 'Chọn nhà cung cấp trước'}
              />
            </FieldHint>
            <IdSelect
              className="fh-2"
              label="Nơi đến"
              required
              data={toOpts}
              value={h.toLocationId}
              onChange={changeTo}
              disabled={!h.carrierId || !h.fromLocationId}
              placeholder={h.fromLocationId ? 'Gõ để tìm' : 'Chọn nơi đi trước'}
            />
            <OptionSelect
              className="fh-2"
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
              placeholder={route ? undefined : 'Chọn tuyến trước'}
              rightSection={quoting ? <Loader size={14} /> : undefined}
              emptyMessage={quoting ? 'Đang tải…' : 'Chưa có tải trọng trong báo giá'}
              error={noRate ? 'Chưa có báo giá đã duyệt cho tuyến này tại ngày lập' : undefined}
            />
            <TextInput label="Số km" value={fmtNum(km)} readOnly className="field-readonly" />
            <TextInput className="field-readonly" label="Giá cước" value={fmtMoney(freightPrice)} placeholder="Chưa lấy báo giá" readOnly />

            <DateField label="Ngày nhận" required clearable={false} value={h.pickupDate} onChange={(v) => setHeaderDate('pickupDate', v || null)} />
            <DateField label="Ngày hạ" required clearable={false} value={h.dropDate} onChange={(v) => setHeaderDate('dropDate', v || null)} />
            <TextInput className="fh-2" label="Tên tài xế" maxLength={150} value={h.driverName} onChange={(e) => setH({ ...h, driverName: e.currentTarget.value })} />
            <TextInput label="SĐT tài xế" maxLength={30} value={h.driverPhone} onChange={(e) => setH({ ...h, driverPhone: e.currentTarget.value })} />
            <TextInput label="Biển số xe" maxLength={30} value={h.plateNo} onChange={(e) => setH({ ...h, plateNo: e.currentTarget.value })} />
            <IdSelect
              className="fh-2"
              label="Công ty xuất hóa đơn"
              data={invoiceCompanies.options([h.invoiceCompanyId])}
              value={h.invoiceCompanyId}
              onChange={(v) => setH({ ...h, invoiceCompanyId: v })}
              placeholder="Gõ tên hoặc mã số thuế"
            />

            <TextInput className="fh-2" label="Số hóa đơn" maxLength={50} value={h.invoiceNo} onChange={(e) => setH({ ...h, invoiceNo: e.currentTarget.value })} />
            <TextInput className="fh-6" label="Ghi chú" placeholder="Nhập ghi chú (nếu có)" maxLength={1000} value={h.note} onChange={(e) => setH({ ...h, note: e.currentTarget.value })} />
          </div>
        </div>
        <Text size="xs" mt="sm" c={quoteStale || (!activeQuote && route && h.carrierId) ? 'orange.8' : 'dimmed'}>
          {activeQuote
            ? `Báo giá đang dùng: hiệu lực từ ${fmtDate(activeQuote.validFrom)}${activeQuote.validTo ? ` đến ${fmtDate(activeQuote.validTo)}` : ''}, lấy theo ngày lập ${fmtDate(activeQuote.tripDate)}. Giá lưu theo chuyến, chỉ đổi khi bấm Lấy báo giá.`
            : route && h.carrierId
              ? 'Chưa lấy báo giá cho nhà cung cấp, tuyến và tải trọng này: bấm Lấy báo giá.'
              : 'Chọn nhà cung cấp, rồi nơi đi, nơi đến, rồi tải trọng: hệ thống lấy giá cước và chi phí trong báo giá đã duyệt mới nhất tại ngày lập.'}
          {quoteStale && ' Ngày lập đã đổi so với lúc lấy báo giá: bấm Lấy báo giá nếu muốn áp giá theo ngày mới.'}
        </Text>
      </Panel>

      <SimpleGrid cols={{ base: 2, md: 4 }}>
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

      <Panel title={`Danh sách yêu cầu book xe (${lines.length})`}>
        <div>
          <SheetGrid
            label="Danh sách yêu cầu book xe của chuyến"
            fitRows={12}
            value={rows}
            onChange={(next) => setLines(next.map(({ calc: _calc, ...l }) => l))}
            columns={lineColumns}
            rowKey={(r) => r.bookingLineId}
            onDeleteRow={(r) => setLines((old) => old.filter((x) => x.bookingLineId !== r.bookingLineId))}
            deleteLabel="Gỡ khỏi chuyến (dòng trở về Chờ xác nhận khi lưu)"
            frozen={1}
            empty={
              <>
                Chưa có yêu cầu. Bấm <b>Lấy dữ liệu</b> trên thanh công cụ để chọn các dòng yêu cầu đang chờ xác nhận.
              </>
            }
            footer={
              lines.length > 0 && (
                <div className="sheet-totals" aria-live="polite">
                  <span>
                    Tổng số kiện <output>{fmtNum(sum('packages'))}</output>
                  </span>
                  <span>
                    Tổng kg <output>{fmtNum(sum('weightKg'))}</output>
                  </span>
                  <span>
                    Tổng m³ <output>{fmtNum(sum('volumeM3'))}</output>
                  </span>
                  <span>
                    Thành tiền tăng <output>{fmtMoney(calc.surchargeTotal)}</output>
                  </span>
                  <span>
                    Chi phí phân bổ <output>{fmtMoney(calc.bookings.reduce((s, b) => s + b.allocatedAmount, 0))}</output>
                  </span>
                </div>
              )
            }
            hint="Ô vàng bắt buộc, ô xám lấy từ yêu cầu hoặc tự tính. Cùng giá dầu, cùng đơn vị cho nhiều dòng: chọn ô dòng đầu rồi kéo ô vuông nhỏ ở góc xuống, hoặc Ctrl+C rồi chọn vùng và Ctrl+V. Định mức = số lít × dầu báo giá; % biên độ tăng = (giá dầu theo ngày − dầu báo giá) / dầu báo giá; thành tiền tăng = định mức × % biên độ tăng; chi phí phân bổ = (giá cước + chi phí phát sinh) chia theo m³ + thành tiền tăng của dòng."
          />
        </div>
      </Panel>

      <Panel title={`Chi phí phát sinh (${costs.length})`}>
        <div>
          <SheetGrid
            label="Chi phí phát sinh"
            fitRows={8}
            value={costs}
            onChange={setCosts}
            columns={costColumns}
            rowKey={(c) => c.key}
            createRow={() => blankCost(h, route?.fromId ?? null, route?.toId ?? null)}
            duplicateRow={(c) => ({ ...c, key: seq++, isManual: true })}
            footer={
              costs.length > 0 && (
                <div className="sheet-totals" aria-live="polite">
                  <span>
                    Tổng chi phí phát sinh <output>{fmtMoney(calc.costTotal)}</output>
                  </span>
                </div>
              )
            }
            hint="Chi phí cấu hình trong báo giá được tự điền khi lấy báo giá hoặc chọn tải trọng (nguồn Báo giá); lấy lại báo giá thì dòng theo báo giá nạp lại giá mới, giữ số lượng, ngày, ghi chú đã nhập; dòng nhập tay giữ nguyên. Thành tiền = Giá × Số lượng. Dán từ Excel được; chuột phải để chèn, nhân bản, xóa dòng."
          />
        </div>
      </Panel>

      {picking && <PickBookingModal opened onClose={() => setPicking(false)} onPick={pick} exclude={lines.map((l) => l.bookingLineId)} />}
    </WorkPage>
  );
}
