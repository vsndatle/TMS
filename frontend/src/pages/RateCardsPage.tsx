import { Alert, Button, Group, Modal, Tabs, Text, TextInput } from '@mantine/core';
import { IconArrowBackUp, IconCircleCheck, IconCopy, IconDeviceFloppy, IconEdit, IconEye, IconFilterOff, IconPlus, IconRefresh, IconSearch, IconTrash, IconX } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { PICK_ROW } from '../components/ActionButton';
import { DataGrid, type Column } from '../components/DataGrid';
import { DateField } from '../components/DateField';
import { EmptyState } from '../components/EmptyState';
import { PAGE_SIZES, Pager } from '../components/Pager';
import { SheetGrid, sheetDecimal, sheetSelect, sheetSuggest, type SheetColumn } from '../components/SheetGrid';
import { sheetCatalog } from '../components/sheetColumns';
import { ToolButton, ToolSep, Toolbar, useToolHotkeys } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { IdSelect, OptionSelect, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { RATE_APPROVED, RATE_STATUS, toOptions } from '../lib/constants';
import { errorText, fmtDate, todayStr } from '../lib/format';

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
  km: number | null;
  capacity: string;
  price: number | null;
}
interface CostLine {
  key: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  stopLocationId: number | null;
  costTypeId: number | null;
  price: number | null;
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
const newRoute = (): RouteLine => ({ key: nextKey(), fromLocationId: null, toLocationId: null, km: null, capacity: '', price: null });
const newCost = (): CostLine => ({ key: nextKey(), fromLocationId: null, toLocationId: null, stopLocationId: null, costTypeId: null, price: null, capacity: null });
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
    costs: d.costs.map((c) => ({ key: nextKey(), ...c })),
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

const COLUMNS: Column<RouteRow>[] = [
  { key: 'carrierName', title: 'Nhà cung cấp', maxWidth: 260 },
  { key: 'fromName', title: 'Nơi đi', maxWidth: 200 },
  { key: 'toName', title: 'Nơi đến', maxWidth: 200 },
  { key: 'km', title: 'Số km', format: 'number' },
  { key: 'capacity', title: 'Tải trọng' },
  { key: 'price', title: 'Giá cước', format: 'money' },
  { key: 'validFrom', title: 'Hiệu lực từ', format: 'date' },
  {
    key: 'validTo',
    title: 'Đến ngày',
    render: (r) =>
      r.validTo ? (
        fmtDate(r.validTo)
      ) : (
        <Text size="sm" c="dimmed" span>
          Đến khi có báo giá mới
        </Text>
      ),
  },
  { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={RATE_STATUS} value={r.status} /> },
];

export function RateCardsPage() {
  const qc = useQueryClient();
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const initial: Filter = { carrierId: null, fromId: null, toId: null, capacity: '', activeOn: null, status: null };
  const [f, setF] = useState<Filter>(initial);
  const [applied, setApplied] = useState<Filter>(initial);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<CardForm | null>(null);

  const capacities = useQuery({ queryKey: ['capacities'], queryFn: () => api<string[]>('/rate-cards/capacities') });
  const list = useQuery({
    queryKey: ['rate-routes', applied, page, pageSize],
    queryFn: () => api<Paged<RouteRow>>(`/rate-cards/routes${qs({ ...applied, page, pageSize })}`),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  const sel = rows.find((r) => r.routeId === selected) ?? null;
  const approved = sel?.status === RATE_APPROVED;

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
      setSelected(null);
      refresh();
    },
    onError: notifyError,
  });

  const apply = (next = f) => {
    setApplied(next);
    setPage(1);
  };
  const clear = () => {
    setF(initial);
    apply(initial);
  };
  const filtered = JSON.stringify(applied) !== JSON.stringify(initial);

  return (
    <WorkPage
      title="Tuyến và giá cước"
      subtitle='Mỗi dòng là một tuyến (nơi đi → nơi đến, tải trọng) của một báo giá. Báo giá Nháp sửa được, chuyến chưa dùng. Báo giá Đã duyệt không sửa được; đổi giá thì Sao chép thành báo giá mới có "hiệu lực từ" sau báo giá cũ rồi duyệt. Chuyến lấy báo giá đã duyệt có "hiệu lực từ" mới nhất tại ngày lập chuyến. Bấm đúp một dòng để mở báo giá.'
      toolbar={
        <Toolbar label="Thao tác với báo giá">
          <ToolButton icon={IconPlus} tone="blue" onClick={() => setForm(emptyForm())}>
            Thêm báo giá
          </ToolButton>
          <ToolButton icon={approved ? IconEye : IconEdit} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && void open(sel.rateCardId)}>
            {approved ? 'Xem' : 'Sửa'}
          </ToolButton>
          <ToolButton
            icon={IconCircleCheck}
            blockedReason={!sel ? PICK_ROW : approved ? 'Báo giá đã duyệt.' : null}
            loading={approveRow.isPending}
            onClick={() => sel && approveRow.mutate(sel.rateCardId)}
          >
            Duyệt
          </ToolButton>
          <ToolButton icon={IconCopy} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && void open(sel.rateCardId, true)} tip="Sao chép thành báo giá mới (đổi giá)">
            Sao chép
          </ToolButton>
          <ToolButton
            icon={IconTrash}
            tone="red"
            blockedReason={!sel ? PICK_ROW : approved ? 'Báo giá đã duyệt: không xóa được tuyến. Bỏ duyệt trước (khi chưa có chuyến dùng).' : null}
            loading={removeRoute.isPending}
            onClick={() => sel && confirmDelete(`tuyến ${sel.fromName} → ${sel.toName} (${sel.capacity}) của ${sel.carrierName}`, () => removeRoute.mutate(sel.routeId))}
          >
            Xóa tuyến
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={list.isFetching && !list.isLoading} onClick={() => void list.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={230} />
          <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={170} />
          <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={170} />
          <OptionSelect
            label="Tải trọng"
            clearable
            data={(capacities.data ?? []).map((c) => ({ value: c, label: c }))}
            value={f.capacity || null}
            onChange={(v) => setF({ ...f, capacity: v ?? '' })}
            w={130}
          />
          <DateField label="Hiệu lực tại ngày" value={f.activeOn} onChange={(v) => setF({ ...f, activeOn: v || null })} w={140} />
          <OptionSelect label="Trạng thái" clearable data={toOptions(RATE_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={130} />
          <Button leftSection={<IconSearch size={16} />} onClick={() => apply()}>
            Tìm kiếm
          </Button>
          {filtered && (
            <Button variant="subtle" color="gray" leftSection={<IconFilterOff size={16} />} onClick={clear}>
              Xóa lọc
            </Button>
          )}
        </Group>
      }
    >
      <DataGrid
        label="Danh sách tuyến và giá cước"
        fill
        dense
        columns={COLUMNS}
        rows={rows}
        rowKey={(r) => r.routeId}
        indexOffset={(page - 1) * pageSize}
        frozen={1}
        selectedKey={selected}
        onRowClick={(r) => setSelected(r.routeId)}
        onRowDoubleClick={(r) => void open(r.rateCardId)}
        loading={list.isFetching}
        error={list.isError ? errorText(list.error) : null}
        onRetry={() => void list.refetch()}
        empty={<EmptyState filtered={filtered} what="tuyến" onClear={clear} hint="Chưa có báo giá. Bấm Thêm báo giá trên thanh công cụ để tạo." />}
        footer={
          <Pager
            page={page}
            pageSize={pageSize}
            total={list.data?.total ?? 0}
            onPage={setPage}
            pageSizes={PAGE_SIZES}
            onPageSize={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        }
      />
      {form && <RateCardModal form={form} setForm={setForm} capacities={capacities.data ?? []} onSaved={refresh} onCopy={(id) => void open(id, true)} />}
    </WorkPage>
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
  // Tuyến mới nhất cho ô tải trọng của lưới chi phí: đọc qua ref để cột không dựng lại theo từng phím gõ ở lưới tuyến
  const routesRef = useRef(form.routes);
  routesRef.current = form.routes;

  // Cột chỉ dựng lại khi danh mục tải xong hoặc đổi chế độ xem (báo giá đã duyệt: mọi ô khóa)
  const routeColumns = useMemo<SheetColumn<RouteLine>[]>(
    () => [
      sheetCatalog<RouteLine>('fromLocationId', 'Nơi đi', locations, { required: !ro, disabled: ro, minWidth: 190 }),
      sheetCatalog<RouteLine>('toLocationId', 'Nơi đến', locations, { required: !ro, disabled: ro, minWidth: 190 }),
      sheetDecimal<RouteLine>('km', 'Số km', { decimals: 2, disabled: ro, minWidth: 90 }),
      sheetSuggest<RouteLine>(
        'Tải trọng',
        {
          id: 'capacity',
          get: (r) => r.capacity,
          set: (r, v) => ({ ...r, capacity: v }),
          options: () => (capacities.length ? [{ group: 'Tải trọng đã có', items: capacities.map((c) => ({ value: c })) }] : []),
          maxLength: 50,
          placeholder: 'VD: 5T',
        },
        { required: !ro, disabled: ro, minWidth: 120 },
      ),
      sheetDecimal<RouteLine>('price', 'Giá cước', { decimals: 2, required: !ro, disabled: ro, minWidth: 140 }),
    ],
    [locations, capacities, ro],
  );
  const costColumns = useMemo<SheetColumn<CostLine>[]>(
    () => [
      sheetCatalog<CostLine>('fromLocationId', 'Nơi đi', locations, { required: !ro, disabled: ro, minWidth: 170 }),
      sheetCatalog<CostLine>('toLocationId', 'Nơi đến', locations, { required: !ro, disabled: ro, minWidth: 170 }),
      sheetCatalog<CostLine>('stopLocationId', 'Địa điểm dừng', locations, { disabled: ro, minWidth: 170 }),
      sheetCatalog<CostLine>('costTypeId', 'Loại chi phí', costTypes, { required: !ro, disabled: ro, minWidth: 190 }),
      sheetSelect<CostLine>(
        'Tải trọng',
        {
          // Tải trọng chọn được: các tải trọng của tuyến cùng nơi đi, nơi đến trong báo giá (máy chủ kiểm lại khi lưu)
          options: (c) => {
            const caps = routesRef.current
              .filter((r) => r.fromLocationId === c.fromLocationId && r.toLocationId === c.toLocationId)
              .map((r) => r.capacity.trim())
              .filter(Boolean);
            return [...new Set([...caps, ...(c.capacity ? [c.capacity] : [])])].map((v) => ({ value: v, label: v }));
          },
          get: (c) => c.capacity,
          set: (c, v) => ({ ...c, capacity: v }),
          openOnClick: true,
          nothingFoundMessage: 'Không có tải trọng khớp',
          emptyMessage: 'Chưa có tuyến cùng nơi đi, nơi đến',
        },
        { disabled: ro, minWidth: 130 },
      ),
      sheetDecimal<CostLine>('price', 'Giá', { decimals: 2, disabled: ro, minWidth: 130 }),
    ],
    [locations, costTypes, ro],
  );

  const save = useMutation({
    mutationFn: (approve: boolean) => {
      if (!form.carrierId) throw new Error('Chưa chọn nhà cung cấp.');
      if (!form.validFrom) throw new Error('Chưa nhập "hiệu lực từ".');
      if (!form.routes.length) throw new Error('Báo giá cần ít nhất một tuyến.');
      const routes = form.routes.map((r, i) => {
        if (!r.fromLocationId || !r.toLocationId || !r.capacity.trim() || r.price === null) throw new Error(`Thông tin tuyến dòng ${i + 1}: nhập đủ nơi đi, nơi đến, tải trọng, giá cước (ô vàng).`);
        return { fromLocationId: r.fromLocationId, toLocationId: r.toLocationId, km: r.km ?? 0, capacity: r.capacity.trim(), price: r.price };
      });
      const costs = form.costs.map((c, i) => {
        if (!c.fromLocationId || !c.toLocationId || !c.costTypeId) throw new Error(`Chi phí dòng ${i + 1}: nhập đủ nơi đi, nơi đến, loại chi phí (ô vàng).`);
        return { fromLocationId: c.fromLocationId, toLocationId: c.toLocationId, stopLocationId: c.stopLocationId, costTypeId: c.costTypeId, price: c.price, capacity: c.capacity };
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

  useToolHotkeys({ save: ro || save.isPending ? null : () => save.mutate(false) });
  const title = ro ? 'Xem báo giá (đã duyệt)' : form.id ? 'Sửa báo giá nháp' : 'Thêm báo giá';
  // Gợi ý chặng của dòng chi phí mới theo tuyến đầu tiên cho nhanh
  const firstRoute = form.routes[0];

  return (
    // Esc trong lưới là bỏ chọn ô, đóng danh sách: không đóng cả popup (như popup có lưới của MES)
    <Modal opened onClose={() => setForm(null)} title={<Text fw={700}>{title}</Text>} size="min(1100px, 96vw)" closeOnClickOutside={false} closeOnEscape={false}>
      <div className="modal-toolbar">
        <Toolbar label="Thao tác với báo giá">
          {!ro && (
            <>
              <ToolButton icon={IconDeviceFloppy} primary loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)} shortcut="Ctrl+S">
                Lưu nháp
              </ToolButton>
              <ToolButton icon={IconCircleCheck} loading={save.isPending && save.variables === true} onClick={() => save.mutate(true)} tip="Lưu rồi duyệt: chuyến lấy được giá của báo giá này">
                Lưu và duyệt
              </ToolButton>
            </>
          )}
          {ro && form.id && (
            <>
              <ToolButton icon={IconCopy} onClick={() => onCopy(form.id!)} tip="Báo giá mới (Nháp) cùng tuyến, chi phí; đặt hiệu lực từ mới rồi đổi giá">
                Sao chép thành báo giá mới
              </ToolButton>
              <ToolButton
                icon={IconArrowBackUp}
                blockedReason={form.usedTrips ? 'Đã có chuyến dùng báo giá này: không bỏ duyệt được.' : null}
                tip="Đưa về Nháp để sửa"
                loading={unapprove.isPending}
                onClick={() => unapprove.mutate()}
              >
                Bỏ duyệt
              </ToolButton>
            </>
          )}
          {!ro && form.id && (
            <ToolButton icon={IconTrash} tone="red" loading={remove.isPending} onClick={() => confirmDelete('báo giá nháp này', () => remove.mutate())}>
              Xóa báo giá
            </ToolButton>
          )}
          <ToolSep />
          <ToolButton icon={IconX} onClick={() => setForm(null)}>
            {ro ? 'Đóng' : 'Hủy'}
          </ToolButton>
        </Toolbar>
      </div>
      {ro && (
        <Alert color="teal" mb="sm" py={8}>
          Đã duyệt{form.approvedBy ? ` bởi ${form.approvedBy}` : ''}
          {form.approvedAt ? ` lúc ${new Date(form.approvedAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
          {form.usedTrips ? `, đang được ${form.usedTrips} chuyến dùng` : ''}. Báo giá đã duyệt không sửa được; đổi giá thì bấm <b>Sao chép thành báo giá mới</b>, đặt "hiệu lực từ" sau {fmtDate(form.validFrom)} rồi duyệt.
        </Alert>
      )}
      <div className="form-head-wrap">
        <div className="form-head" style={{ marginBottom: 'var(--mantine-spacing-sm)' }}>
          <IdSelect
            className="fh-3"
            label="Nhà cung cấp"
            required
            data={carriers.options([form.carrierId])}
            value={form.carrierId}
            onChange={(v) => setForm({ ...form, carrierId: v })}
            disabled={ro}
            placeholder="Gõ tên hoặc mã để tìm"
          />
          <DateField label="Hiệu lực từ" required clearable={false} value={form.validFrom} onChange={(v) => setForm({ ...form, validFrom: v || null })} disabled={ro} />
          <DateField
            className="fh-2"
            label="Đến ngày"
            placeholder="Đến khi có báo giá mới"
            value={form.validTo}
            minDate={form.validFrom ?? undefined}
            onChange={(v) => setForm({ ...form, validTo: v || null })}
            disabled={ro}
          />
          <TextInput className="fh-2" label="Ghi chú" placeholder="Nhập ghi chú (nếu có)" maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.currentTarget.value })} disabled={ro} />
        </div>
      </div>
      {/* keepMounted={false}: lưới chỉ dựng khi thẻ hiện ra, đo độ rộng cột theo khung thật (khung ẩn rộng 0) */}
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="routes">Thông tin tuyến ({form.routes.length})</Tabs.Tab>
          <Tabs.Tab value="costs">Chi phí ({form.costs.length})</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="routes" pt="sm">
          <div>
            <SheetGrid
              label="Thông tin tuyến của báo giá"
              fitRows={10}
              value={form.routes}
              onChange={(routes) => setForm({ ...form, routes })}
              columns={routeColumns}
              rowKey={(r) => r.key}
              {...(ro ? { createRow: undefined, duplicateRow: undefined } : { createRow: newRoute, duplicateRow: (r: RouteLine) => ({ ...r, key: nextKey() }) })}
              empty="Báo giá chưa có tuyến"
              hint={
                ro
                  ? 'Báo giá đã duyệt: chỉ xem, chép được (Ctrl+C) sang Excel.'
                  : 'Ô vàng bắt buộc. Gõ không dấu để tìm nơi đi, nơi đến; dán từ Excel được (nơi đi, nơi đến theo tên hoặc mã); kéo ô vuông ở góc để điền xuống; chuột phải để chèn, nhân bản, xóa dòng. Tải trọng gõ mới hoặc chọn trong các tải trọng đã có.'
              }
            />
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="costs" pt="sm">
          <div>
            <SheetGrid
              label="Chi phí của báo giá"
              fitRows={10}
              value={form.costs}
              onChange={(costs) => setForm({ ...form, costs })}
              columns={costColumns}
              rowKey={(c) => c.key}
              {...(ro
                ? { createRow: undefined, duplicateRow: undefined }
                : {
                    createRow: () => ({ ...newCost(), fromLocationId: firstRoute?.fromLocationId ?? null, toLocationId: firstRoute?.toLocationId ?? null }),
                    duplicateRow: (c: CostLine) => ({ ...c, key: nextKey() }),
                  })}
              empty="Chưa có chi phí"
              hint="Chi phí cấu hình theo chặng (nơi đi → nơi đến của chuyến) và tải trọng: khi chuyến chọn nhà cung cấp, tuyến, tải trọng thì chi phí khớp được tự điền vào phần chi phí phát sinh. Tải trọng để trống: áp mọi tải trọng. Địa điểm dừng không bắt buộc."
            />
          </div>
        </Tabs.Panel>
      </Tabs>
    </Modal>
  );
}
