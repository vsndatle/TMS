import { Button, Group, Text, TextInput } from '@mantine/core';
import { IconEdit, IconFilterOff, IconPlus, IconRefresh, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PICK_ROW } from '../components/ActionButton';
import { DataGrid, type Column } from '../components/DataGrid';
import { EmptyState } from '../components/EmptyState';
import { PAGE_SIZES, Pager } from '../components/Pager';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { DateRangeInput, IdSelect, OptionSelect, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { TRIP_STATUS, toOptions } from '../lib/constants';
import { errorText, fmtMoney } from '../lib/format';

interface TripRow {
  id: number;
  code: string;
  tripDate: string;
  status: number;
  carrierName: string;
  fromName: string;
  toName: string;
  capacity: string;
  plateNo: string | null;
  driverName: string | null;
  freightPrice: number;
  costTotal: number;
  surchargeTotal: number;
  totalAmount: number;
  creatorName: string;
  invoiceNo: string | null;
  invoiceCompanyName: string | null;
  bookingCount: number;
}

interface Filter {
  q: string;
  carrierId: number | null;
  status: string | null;
  fromId: number | null;
  toId: number | null;
  dateFrom: string | null;
  dateTo: string | null;
}
const EMPTY: Filter = { q: '', carrierId: null, status: null, fromId: null, toId: null, dateFrom: null, dateTo: null };

const COLUMNS: Column<TripRow>[] = [
  { key: 'code', title: 'Mã chuyến', format: 'code' },
  { key: 'tripDate', title: 'Ngày lập', format: 'date' },
  { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={TRIP_STATUS} value={r.status} /> },
  { key: 'carrierName', title: 'Nhà cung cấp', maxWidth: 240 },
  { key: 'route', title: 'Tuyến', render: (r) => `${r.fromName} → ${r.toName}`, maxWidth: 280 },
  { key: 'capacity', title: 'Tải trọng' },
  { key: 'plateNo', title: 'Biển số xe' },
  { key: 'driverName', title: 'Tài xế', maxWidth: 180 },
  { key: 'bookingCount', title: 'Số dòng YC', format: 'number' },
  { key: 'freightPrice', title: 'Giá cước', format: 'money' },
  { key: 'costTotal', title: 'Chi phí phát sinh', format: 'money' },
  { key: 'surchargeTotal', title: 'Tiền tăng cước', format: 'money' },
  { key: 'totalAmount', title: 'Tổng tiền', format: 'money' },
  { key: 'invoiceCompanyName', title: 'Công ty xuất hóa đơn', maxWidth: 220 },
  { key: 'invoiceNo', title: 'Số hóa đơn' },
  { key: 'creatorName', title: 'Người lập', maxWidth: 180 },
];

export function TripsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const [f, setF] = useState<Filter>(EMPTY);
  const [applied, setApplied] = useState<Filter>(EMPTY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<number | null>(null);

  const list = useQuery({
    queryKey: ['trips', applied, page, pageSize],
    queryFn: () => api<Paged<TripRow> & { totalAmount: number }>(`/trips${qs({ ...applied, page, pageSize })}`),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  const sel = rows.find((r) => r.id === selected) ?? null;

  const remove = useMutation({
    mutationFn: (id: number) => api(`/trips/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa chuyến. Các dòng yêu cầu trở về Chờ xác nhận (trừ dòng đã được chuyến khác xác nhận).');
      setSelected(null);
      for (const k of ['trips', 'bookings', 'pending-lines', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: notifyError,
  });

  const apply = (next = f) => {
    setApplied(next);
    setPage(1);
  };
  const clear = () => {
    setF(EMPTY);
    apply(EMPTY);
  };
  const filtered = JSON.stringify(applied) !== JSON.stringify(EMPTY);
  const open = (r: TripRow) => navigate(`/trips/${r.id}`);

  return (
    <WorkPage
      title="Chuyến vận chuyển"
      subtitle="Danh sách chuyến vận chuyển, mới nhất trước. Bấm một dòng để chọn rồi dùng thanh công cụ; bấm đúp (hoặc Enter) để mở chuyến."
      toolbar={
        <Toolbar label="Thao tác với chuyến vận chuyển">
          <ToolButton icon={IconPlus} tone="blue" to="/trips/new">
            Thêm mới
          </ToolButton>
          <ToolButton icon={IconEdit} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && open(sel)}>
            Sửa
          </ToolButton>
          <ToolButton
            icon={IconTrash}
            tone="red"
            blockedReason={sel ? null : PICK_ROW}
            loading={remove.isPending}
            onClick={() => sel && confirmDelete(`chuyến ${sel.code}`, () => remove.mutate(sel.id))}
          >
            Xóa
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={list.isFetching && !list.isLoading} onClick={() => void list.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          <TextInput label="Mã chuyến, biển số, tài xế, số HĐ" value={f.q} onChange={(e) => setF({ ...f, q: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={230} />
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={210} />
          <OptionSelect label="Trạng thái" clearable data={toOptions(TRIP_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={160} />
          <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={170} />
          <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={170} />
          <DateRangeInput label="Ngày lập" from={f.dateFrom} to={f.dateTo} onChange={(dateFrom, dateTo) => setF({ ...f, dateFrom, dateTo })} w={125} />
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
        label="Danh sách chuyến vận chuyển"
        fill
        dense
        columns={COLUMNS}
        rows={rows}
        rowKey={(r) => r.id}
        indexOffset={(page - 1) * pageSize}
        frozen={1}
        selectedKey={selected}
        onRowClick={(r) => setSelected(r.id)}
        onRowDoubleClick={open}
        loading={list.isFetching}
        error={list.isError ? errorText(list.error) : null}
        onRetry={() => void list.refetch()}
        empty={<EmptyState filtered={filtered} what="chuyến" onClear={clear} hint="Chưa có chuyến vận chuyển. Bấm Thêm mới trên thanh công cụ để tạo." />}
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
            extra={
              list.data ? (
                <Text size="sm">
                  Tổng tiền theo điều kiện lọc: <b>{fmtMoney(list.data.totalAmount)}</b>
                </Text>
              ) : null
            }
          />
        }
      />
    </WorkPage>
  );
}
