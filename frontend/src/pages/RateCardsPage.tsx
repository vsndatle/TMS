import { ActionIcon, Alert, Autocomplete, Button, Group, Modal, NumberInput, ScrollArea, Select, Tabs, Text, TextInput, Tooltip } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconCircleCheck, IconCopy, IconEdit, IconEye, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable, IdSelect, PageHeader, Panel, StatusBadge, confirmDelete, notifyError, notifyOk, type Column } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { RATE_APPROVED, RATE_STATUS, toOptions } from '../lib/constants';
import { fmtDate, fmtMoney, fmtNum, toNum, todayStr } from '../lib/format';

interface RouteRow {
  routeId: number;
  rateCardId: number;
  carrierId: number;
  carrierName: string;
  fromLocationId: number;
  fromName: string;
  toLocationId: number;
  toName: string;
  km: number;
  capacity: string;
  price: number;
  validFrom: string;
  validTo: string | null;
  status: number;
}

interface RouteLine {
  key: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  km: number | string;
  capacity: string;
  price: number | string;
}
interface CostLine {
  key: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  stopLocationId: number | null;
  costTypeId: number | null;
  price: number | string;
  /** Trống: áp mọi tải trọng của tuyến */
  capacity: string | null;
}
interface CardForm {
  id: number | null;
  carrierId: number | null;
  validFrom: string | null;
  validTo: string | null;
  note: string;
  status: number;
  approvedBy: string | null;
  approvedAt: string | null;
  usedTrips: number;
  version?: number;
  routes: RouteLine[];
  costs: CostLine[];
}
interface CardDetail {
  id: number;
  carrierId: number;
  validFrom: string;
  validTo: string | null;
  note: string | null;
  status: number;
  approvedBy: string | null;
  approvedAt: string | null;
  usedTrips: number;
  version: number;
  routes: { fromLocationId: number; toLocationId: number; km: number; capacity: string; price: number }[];
  costs: { fromLocationId: number; toLocationId: number; stopLocationId: number | null; costTypeId: number; price: number | null; capacity: string | null }[];
}

let seq = 1;
const nextKey = () => seq++;
const newRoute = (): RouteLine => ({ key: nextKey(), fromLocationId: null, toLocationId: null, km: '', capacity: '', price: '' });
const newCost = (): CostLine => ({ key: nextKey(), fromLocationId: null, toLocationId: null, stopLocationId: null, costTypeId: null, price: '', capacity: null });
const emptyForm = (): CardForm => ({ id: null, carrierId: null, validFrom: todayStr(), validTo: null, note: '', status: 1, approvedBy: null, approvedAt: null, usedTrips: 0, routes: [newRoute()], costs: [] });

/** Ngày sau một ngày 'YYYY-MM-DD' */
function nextDay(d: string) {
  const t = new Date(`${d}T00:00:00`);
  t.setDate(t.getDate() + 1);
  return todayStr(t);
}

/** Sao chép: báo giá mới (Nháp), hiệu lực từ hôm nay hoặc ngày sau báo giá gốc nếu báo giá gốc có hiệu lực từ tương lai */
function fromDetail(d: CardDetail, copy = false): CardForm {
  const today = todayStr();
  return {
    id: copy ? null : d.id,
    carrierId: d.carrierId,
    validFrom: copy ? (d.validFrom >= today ? nextDay(d.validFrom) : today) : d.validFrom,
    validTo: copy ? null : d.validTo,
    note: d.note ?? '',
    status: copy ? 1 : d.status,
    approvedBy: copy ? null : d.approvedBy,
    approvedAt: copy ? null : d.approvedAt,
    usedTrips: copy ? 0 : d.usedTrips,
    version: copy ? undefined : d.version,
    routes: d.routes.map((r) => ({ key: nextKey(), ...r })),
    costs: d.costs.map((c) => ({ key: nextKey(), ...c, price: c.price ?? '' })),
  };
}

interface Filter {
  carrierId: number | null;
  fromId: number | null;
  toId: number | null;
  capacity: string;
  activeOn: string | null;
  status: string | null;
}

export function RateCardsPage() {
  const qc = useQueryClient();
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const initial: Filter = { carrierId: null, fromId: null, toId: null, capacity: '', activeOn: null, status: null };
  const [f, setF] = useState<Filter>(initial);
  const [applied, setApplied] = useState<Filter>(initial);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<CardForm | null>(null);

  const capacities = useQuery({ queryKey: ['capacities'], queryFn: () => api<string[]>('/rate-cards/capacities') });
  const list = useQuery({
    queryKey: ['rate-routes', applied, page],
    queryFn: () => api<Paged<RouteRow>>(`/rate-cards/routes${qs({ ...applied, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['rate-routes'] });
    void qc.invalidateQueries({ queryKey: ['capacities'] });
    void qc.invalidateQueries({ queryKey: ['rate-carriers'] });
  };

  const open = async (rateCardId: number, copy = false) => {
    try {
      setForm(fromDetail(await api<CardDetail>(`/rate-cards/${rateCardId}`), copy));
    } catch (e) {
      notifyError(e);
    }
  };

  const approveRow = useMutation({
    mutationFn: async (rateCardId: number) => {
      const d = await api<CardDetail>(`/rate-cards/${rateCardId}`);
      await api(`/rate-cards/${rateCardId}/approve`, { method: 'POST', body: { version: d.version } });
    },
    onSuccess: () => {
      notifyOk('Đã duyệt báo giá.');
      refresh();
    },
    onError: notifyError,
  });

  const removeRoute = useMutation({
    mutationFn: (routeId: number) => api(`/rate-cards/routes/${routeId}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa tuyến.');
      refresh();
    },
    onError: notifyError,
  });

  const columns: Column<RouteRow>[] = [
    { key: 'carrier', title: 'Nhà cung cấp', render: (r) => r.carrierName, minWidth: 200 },
    { key: 'from', title: 'Nơi đi', render: (r) => r.fromName, minWidth: 140 },
    { key: 'to', title: 'Nơi đến', render: (r) => r.toName, minWidth: 140 },
    { key: 'km', title: 'Số km', render: (r) => fmtNum(r.km), align: 'right', width: 90 },
    { key: 'cap', title: 'Tải trọng', render: (r) => r.capacity, width: 100 },
    { key: 'price', title: 'Giá cước', render: (r) => fmtMoney(r.price), align: 'right', width: 130 },
    { key: 'vf', title: 'Hiệu lực từ', render: (r) => fmtDate(r.validFrom), width: 110 },
    { key: 'vt', title: 'Đến ngày', render: (r) => (r.validTo ? fmtDate(r.validTo) : <Text size="sm" c="dimmed">Đến khi có báo giá mới</Text>), width: 150 },
    { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={RATE_STATUS} value={r.status} />, width: 110 },
    {
      key: 'act',
      title: '',
      width: 150,
      align: 'right',
      render: (r) => {
        const approved = r.status === RATE_APPROVED;
        return (
          <Group gap={4} justify="flex-end" wrap="nowrap" onClick={(e) => e.stopPropagation()}>
            <Tooltip label={approved ? 'Xem báo giá' : 'Sửa báo giá'}>
              <ActionIcon variant="subtle" onClick={() => void open(r.rateCardId)}>
                {approved ? <IconEye size={18} /> : <IconEdit size={18} />}
              </ActionIcon>
            </Tooltip>
            {!approved && (
              <Tooltip label="Duyệt báo giá">
                <ActionIcon variant="subtle" color="teal" loading={approveRow.isPending && approveRow.variables === r.rateCardId} onClick={() => approveRow.mutate(r.rateCardId)}>
                  <IconCircleCheck size={18} />
                </ActionIcon>
              </Tooltip>
            )}
            <Tooltip label="Sao chép thành báo giá mới (đổi giá)">
              <ActionIcon variant="subtle" color="grape" onClick={() => void open(r.rateCardId, true)}>
                <IconCopy size={18} />
              </ActionIcon>
            </Tooltip>
            {!approved && (
              <Tooltip label="Xóa tuyến">
                <ActionIcon variant="subtle" color="red" onClick={() => confirmDelete(`tuyến ${r.fromName} → ${r.toName} (${r.capacity}) của ${r.carrierName}`, () => removeRoute.mutate(r.routeId))}>
                  <IconTrash size={18} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        );
      },
    },
  ];

  const apply = () => {
    setApplied(f);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Tuyến và giá cước"
        crumb="Danh mục chức năng / Tuyến và giá cước"
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setForm(emptyForm())}>
            Thêm báo giá
          </Button>
        }
      />
      <Panel title="Điều kiện lọc">
        <Group align="flex-end" wrap="wrap">
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={240} />
          <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={180} />
          <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={180} />
          <Autocomplete label="Tải trọng" data={capacities.data ?? []} value={f.capacity} onChange={(v) => setF({ ...f, capacity: v })} w={130} />
          <DateInput label="Hiệu lực tại ngày" valueFormat="DD/MM/YYYY" clearable value={f.activeOn} onChange={(v) => setF({ ...f, activeOn: v })} w={150} />
          <Select label="Trạng thái" clearable data={toOptions(RATE_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={130} />
          <Button leftSection={<IconSearch size={16} />} onClick={apply}>
            Tìm kiếm
          </Button>
        </Group>
      </Panel>
      <Panel title="Danh sách tuyến và giá cước">
        <Text size="xs" c="dimmed" mb="xs">
          Báo giá Nháp sửa được, chuyến chưa dùng. Báo giá Đã duyệt không sửa được; đổi giá thì Sao chép thành báo giá mới có "hiệu lực từ" sau báo giá cũ rồi duyệt. Chuyến lấy báo giá đã duyệt có "hiệu lực từ" mới nhất tại ngày lập chuyến.
        </Text>
        <DataTable columns={columns} rows={list.data?.items ?? []} total={list.data?.total} page={page} pageSize={20} onPage={setPage} loading={list.isLoading} rowKey={(r) => r.routeId} onRowClick={(r) => void open(r.rateCardId)} minWidth={1350} />
      </Panel>
      {form && <RateCardModal form={form} setForm={setForm} capacities={capacities.data ?? []} onSaved={refresh} onCopy={(id) => void open(id, true)} />}
    </>
  );
}

function RateCardModal({
  form,
  setForm,
  capacities,
  onSaved,
  onCopy,
}: {
  form: CardForm;
  setForm: (f: CardForm | null) => void;
  capacities: string[];
  onSaved: () => void;
  onCopy: (id: number) => void;
}) {
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const costTypes = useCatalog('cost-types');
  const [tab, setTab] = useState<string | null>('routes');
  const ro = form.status === RATE_APPROVED;

  const setRoute = (key: number, patch: Partial<RouteLine>) => setForm({ ...form, routes: form.routes.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  const setCost = (key: number, patch: Partial<CostLine>) => setForm({ ...form, costs: form.costs.map((c) => (c.key === key ? { ...c, ...patch } : c)) });

  const save = useMutation({
    mutationFn: (approve: boolean) => {
      if (!form.carrierId) throw new Error('Chưa chọn nhà cung cấp.');
      if (!form.validFrom) throw new Error('Chưa nhập "hiệu lực từ".');
      const routes = form.routes.map((r, i) => {
        if (!r.fromLocationId || !r.toLocationId || !r.capacity.trim() || toNum(r.price) === null) throw new Error(`Thông tin tuyến dòng ${i + 1}: nhập đủ nơi đi, nơi đến, tải trọng, giá cước.`);
        return { fromLocationId: r.fromLocationId, toLocationId: r.toLocationId, km: toNum(r.km) ?? 0, capacity: r.capacity.trim(), price: toNum(r.price)! };
      });
      const costs = form.costs.map((c, i) => {
        if (!c.fromLocationId || !c.toLocationId || !c.costTypeId) throw new Error(`Chi phí dòng ${i + 1}: nhập đủ nơi đi, nơi đến, loại chi phí.`);
        return { fromLocationId: c.fromLocationId, toLocationId: c.toLocationId, stopLocationId: c.stopLocationId, costTypeId: c.costTypeId, price: toNum(c.price), capacity: c.capacity };
      });
      const body = { carrierId: form.carrierId, validFrom: form.validFrom, validTo: form.validTo, note: form.note, routes, costs, version: form.version, approve };
      return form.id ? api(`/rate-cards/${form.id}`, { method: 'PUT', body }) : api(`/rate-cards`, { method: 'POST', body });
    },
    onSuccess: (_r, approve) => {
      notifyOk(approve ? 'Đã lưu và duyệt báo giá.' : 'Đã lưu báo giá nháp.');
      setForm(null);
      onSaved();
    },
    onError: notifyError,
  });

  const unapprove = useMutation({
    mutationFn: () => api(`/rate-cards/${form.id}/unapprove`, { method: 'POST', body: { version: form.version } }),
    onSuccess: () => {
      notifyOk('Đã bỏ duyệt: báo giá trở về Nháp.');
      setForm(null);
      onSaved();
    },
    onError: notifyError,
  });

  const remove = useMutation({
    mutationFn: () => api(`/rate-cards/${form.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa báo giá.');
      setForm(null);
      onSaved();
    },
    onError: notifyError,
  });

  const locOpts = locations.options([...form.routes.flatMap((r) => [r.fromLocationId, r.toLocationId]), ...form.costs.flatMap((c) => [c.fromLocationId, c.toLocationId, c.stopLocationId])]);
  /** Tải trọng chọn được cho dòng chi phí: các tải trọng của tuyến cùng nơi đi, nơi đến trong báo giá (máy chủ kiểm lại khi lưu) */
  const capacityOpts = (c: CostLine) => {
    const caps = form.routes.filter((r) => r.fromLocationId === c.fromLocationId && r.toLocationId === c.toLocationId).map((r) => r.capacity.trim()).filter(Boolean);
    return [...new Set([...caps, ...(c.capacity ? [c.capacity] : [])])];
  };
  const title = ro ? 'Xem báo giá (đã duyệt)' : form.id ? 'Sửa báo giá nháp' : 'Thêm báo giá';

  return (
    <Modal opened onClose={() => setForm(null)} title={<Text fw={700}>{title}</Text>} size="min(1100px, 96vw)" closeOnClickOutside={false}>
      {ro && (
        <Alert color="teal" mb="sm" py={8}>
          Đã duyệt{form.approvedBy ? ` bởi ${form.approvedBy}` : ''}
          {form.approvedAt ? ` lúc ${new Date(form.approvedAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
          {form.usedTrips ? `, đang được ${form.usedTrips} chuyến dùng` : ''}. Báo giá đã duyệt không sửa được; đổi giá thì bấm <b>Sao chép thành báo giá mới</b>, đặt "hiệu lực từ" sau {fmtDate(form.validFrom)} rồi duyệt.
        </Alert>
      )}
      <Group align="flex-end" wrap="wrap" mb="sm">
        <IdSelect label="Nhà cung cấp" required data={carriers.options([form.carrierId])} value={form.carrierId} onChange={(v) => setForm({ ...form, carrierId: v })} w={280} disabled={ro} />
        <DateInput label="Hiệu lực từ" required valueFormat="DD/MM/YYYY" value={form.validFrom} onChange={(v) => setForm({ ...form, validFrom: v })} w={150} disabled={ro} />
        <DateInput
          label="Đến ngày"
          placeholder="Đến khi có báo giá mới"
          clearable
          valueFormat="DD/MM/YYYY"
          value={form.validTo}
          onChange={(v) => setForm({ ...form, validTo: v })}
          w={190}
          disabled={ro}
        />
        <TextInput label="Ghi chú" maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.currentTarget.value })} style={{ flex: 1, minWidth: 200 }} disabled={ro} />
      </Group>
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List>
          <Tabs.Tab value="routes">Thông tin tuyến ({form.routes.length})</Tabs.Tab>
          <Tabs.Tab value="costs">Chi phí ({form.costs.length})</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="routes" pt="sm">
          <ScrollArea.Autosize mah="52vh" type="auto">
            <table className="edit-grid">
              <thead>
                <tr>
                  <th style={{ width: 44 }}>STT</th>
                  <th className="req" style={{ minWidth: 190 }}>Nơi đi</th>
                  <th className="req" style={{ minWidth: 190 }}>Nơi đến</th>
                  <th style={{ width: 100 }}>Số km</th>
                  <th className="req" style={{ width: 130 }}>Tải trọng</th>
                  <th className="req" style={{ width: 160 }}>Giá cước</th>
                  {!ro && <th style={{ width: 44 }} />}
                </tr>
              </thead>
              <tbody>
                {form.routes.map((r, i) => (
                  <tr key={r.key}>
                    <td className="ro">{i + 1}</td>
                    <td>
                      <IdSelect data={locOpts} value={r.fromLocationId} onChange={(v) => setRoute(r.key, { fromLocationId: v })} disabled={ro} />
                    </td>
                    <td>
                      <IdSelect data={locOpts} value={r.toLocationId} onChange={(v) => setRoute(r.key, { toLocationId: v })} disabled={ro} />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={2} value={r.km} onChange={(v) => setRoute(r.key, { km: v })} disabled={ro} />
                    </td>
                    <td>
                      <Autocomplete data={capacities} placeholder="VD: 5T" maxLength={50} value={r.capacity} onChange={(v) => setRoute(r.key, { capacity: v })} disabled={ro} />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={2} value={r.price} onChange={(v) => setRoute(r.key, { price: v })} disabled={ro} />
                    </td>
                    {!ro && (
                      <td>
                        <ActionIcon variant="subtle" color="red" disabled={form.routes.length === 1} onClick={() => setForm({ ...form, routes: form.routes.filter((x) => x.key !== r.key) })}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea.Autosize>
          {!ro && (
            <Button mt="xs" variant="light" size="xs" leftSection={<IconPlus size={14} />} onClick={() => setForm({ ...form, routes: [...form.routes, newRoute()] })}>
              Thêm dòng
            </Button>
          )}
        </Tabs.Panel>
        <Tabs.Panel value="costs" pt="sm">
          <Text size="xs" c="dimmed" mb={6}>
            Chi phí cấu hình theo chặng (nơi đi → nơi đến của chuyến) và tải trọng: khi chuyến chọn nhà cung cấp, tuyến, tải trọng thì chi phí khớp được tự điền vào phần chi phí phát sinh. Tải trọng để trống: áp mọi tải trọng. Địa điểm dừng không bắt buộc.
          </Text>
          <ScrollArea.Autosize mah="48vh" type="auto">
            <table className="edit-grid">
              <thead>
                <tr>
                  <th style={{ width: 44 }}>STT</th>
                  <th className="req" style={{ minWidth: 170 }}>Nơi đi</th>
                  <th className="req" style={{ minWidth: 170 }}>Nơi đến</th>
                  <th style={{ minWidth: 170 }}>Địa điểm dừng</th>
                  <th className="req" style={{ minWidth: 190 }}>Loại chi phí</th>
                  <th style={{ width: 140 }}>Tải trọng</th>
                  <th style={{ width: 150 }}>Giá</th>
                  {!ro && <th style={{ width: 44 }} />}
                </tr>
              </thead>
              <tbody>
                {form.costs.map((c, i) => (
                  <tr key={c.key}>
                    <td className="ro">{i + 1}</td>
                    <td>
                      <IdSelect data={locOpts} value={c.fromLocationId} onChange={(v) => setCost(c.key, { fromLocationId: v })} disabled={ro} />
                    </td>
                    <td>
                      <IdSelect data={locOpts} value={c.toLocationId} onChange={(v) => setCost(c.key, { toLocationId: v })} disabled={ro} />
                    </td>
                    <td>
                      <IdSelect data={locOpts} value={c.stopLocationId} onChange={(v) => setCost(c.key, { stopLocationId: v })} disabled={ro} />
                    </td>
                    <td>
                      <IdSelect data={costTypes.options([c.costTypeId])} value={c.costTypeId} onChange={(v) => setCost(c.key, { costTypeId: v })} disabled={ro} />
                    </td>
                    <td>
                      <Select
                        data={capacityOpts(c)}
                        value={c.capacity}
                        onChange={(v) => setCost(c.key, { capacity: v })}
                        clearable
                        placeholder="Mọi tải trọng"
                        nothingFoundMessage="Chưa có tuyến cùng nơi đi, nơi đến"
                        disabled={ro}
                      />
                    </td>
                    <td>
                      <NumberInput min={0} decimalScale={2} value={c.price} onChange={(v) => setCost(c.key, { price: v })} disabled={ro} />
                    </td>
                    {!ro && (
                      <td>
                        <ActionIcon variant="subtle" color="red" onClick={() => setForm({ ...form, costs: form.costs.filter((x) => x.key !== c.key) })}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </td>
                    )}
                  </tr>
                ))}
                {!form.costs.length && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', color: '#868e96', padding: 12 }}>
                      Chưa có chi phí
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </ScrollArea.Autosize>
          {!ro && (
            <Button
              mt="xs"
              variant="light"
              size="xs"
              leftSection={<IconPlus size={14} />}
              onClick={() => {
                // Gợi ý chặng theo tuyến đầu tiên cho nhanh
                const first = form.routes[0];
                setForm({ ...form, costs: [...form.costs, { ...newCost(), fromLocationId: first?.fromLocationId ?? null, toLocationId: first?.toLocationId ?? null }] });
              }}
            >
              Thêm dòng
            </Button>
          )}
        </Tabs.Panel>
      </Tabs>
      <Group justify="space-between" mt="md">
        <Group gap="xs">
          {!ro && form.id && (
            <Button variant="light" color="red" leftSection={<IconTrash size={16} />} onClick={() => confirmDelete('báo giá nháp này', () => remove.mutate())} loading={remove.isPending}>
              Xóa báo giá
            </Button>
          )}
          {ro && form.id && (
            <Tooltip label={form.usedTrips ? 'Đã có chuyến dùng báo giá này' : 'Đưa về Nháp để sửa'}>
              <Button variant="light" color="orange" disabled={form.usedTrips > 0} loading={unapprove.isPending} onClick={() => unapprove.mutate()}>
                Bỏ duyệt
              </Button>
            </Tooltip>
          )}
        </Group>
        <Group gap="xs">
          <Button variant="default" onClick={() => setForm(null)}>
            {ro ? 'Đóng' : 'Hủy'}
          </Button>
          {ro && form.id && (
            <Button leftSection={<IconCopy size={16} />} onClick={() => onCopy(form.id!)}>
              Sao chép thành báo giá mới
            </Button>
          )}
          {!ro && (
            <>
              <Button variant="light" loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)}>
                Lưu nháp
              </Button>
              <Button color="teal" leftSection={<IconCircleCheck size={16} />} loading={save.isPending && save.variables === true} onClick={() => save.mutate(true)}>
                Lưu và duyệt
              </Button>
            </>
          )}
        </Group>
      </Group>
    </Modal>
  );
}
