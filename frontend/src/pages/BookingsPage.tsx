import { Button, Checkbox, Group, TextInput } from '@mantine/core';
import { IconEdit, IconEye, IconFilterOff, IconPlus, IconRefresh, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PICK_ROW } from '../components/ActionButton';
import { DataGrid, type Column } from '../components/DataGrid';
import { EmptyState } from '../components/EmptyState';
import { PAGE_SIZES, Pager } from '../components/Pager';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { DateRangeInput, DotLabel, IdSelect, OptionSelect, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { BOOKING_STATUS, PRIORITY, bookingInTrip, toOptions } from '../lib/constants';
import { errorText } from '../lib/format';
import { isDispatcher, useSession } from '../lib/session';

interface BookingRow {
  id: number;
  code: string;
  requesterId: number;
  requesterName: string;
  phone: string | null;
  requestDate: string;
  priority: number | null;
  status: number;
  note: string | null;
  lineCount: number;
  carriers: string | null;
  canEdit: boolean;
}

interface Filter {
  q: string;
  requester: string;
  phone: string;
  note: string;
  status: string | null;
  carrierId: number | null;
  dateFrom: string | null;
  dateTo: string | null;
  mine: boolean;
}

const COLUMNS: Column<BookingRow>[] = [
  { key: 'code', title: 'Mã yêu cầu', format: 'code' },
  { key: 'requestDate', title: 'Ngày yêu cầu', format: 'date' },
  { key: 'requesterName', title: 'Người yêu cầu', maxWidth: 200 },
  { key: 'phone', title: 'Số điện thoại' },
  { key: 'priority', title: 'Mức độ ưu tiên', render: (r) => <DotLabel map={PRIORITY} value={r.priority} /> },
  { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={BOOKING_STATUS} value={r.status} /> },
  { key: 'lineCount', title: 'Số dòng', format: 'number' },
  { key: 'carriers', title: 'Nhà cung cấp', maxWidth: 240 },
  { key: 'note', title: 'Ghi chú', maxWidth: 320 },
];

/** Lý do không xóa được yêu cầu đang chọn (null: xóa được) */
function deleteBlocked(r: BookingRow | null): string | null {
  if (!r) return PICK_ROW;
  if (!r.canEdit) return 'Bạn chỉ xem được yêu cầu của người khác.';
  if (bookingInTrip(r.status)) return 'Yêu cầu đã được xếp chuyến: gỡ các dòng khỏi chuyến trước khi xóa.';
  return null;
}

export function BookingsPage() {
  const user = useSession((s) => s.user);
  const dispatcher = isDispatcher(user);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const carriers = useCatalog('carriers');
  const blank = useMemo<Filter>(
    () => ({ q: '', requester: '', phone: '', note: '', status: null, carrierId: null, dateFrom: null, dateTo: null, mine: params.get('mine') === '1' || !dispatcher }),
    [params, dispatcher],
  );
  const [f, setF] = useState<Filter>(blank);
  const [applied, setApplied] = useState<Filter>(blank);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<number | null>(null);

  const list = useQuery({
    queryKey: ['bookings', applied, page, pageSize],
    queryFn: () =>
      api<Paged<BookingRow>>(
        `/bookings${qs({
          q: applied.q,
          requester: applied.requester,
          phone: applied.phone,
          note: applied.note,
          status: applied.status,
          carrierId: applied.carrierId,
          dateFrom: applied.dateFrom,
          dateTo: applied.dateTo,
          mine: applied.mine ? 'true' : '',
          page,
          pageSize,
        })}`,
      ),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  const sel = rows.find((r) => r.id === selected) ?? null;

  const remove = useMutation({
    mutationFn: (id: number) => api(`/bookings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa yêu cầu.');
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: notifyError,
  });

  const apply = (next = f) => {
    setApplied(next);
    setPage(1);
  };
  const clear = () => {
    setF(blank);
    apply(blank);
  };
  const filtered = JSON.stringify({ ...applied, mine: false }) !== JSON.stringify({ ...blank, mine: false });
  const open = (r: BookingRow) => navigate(`/bookings/${r.id}`);
  const text = (key: 'q' | 'requester' | 'phone' | 'note', label: string, w: number) => (
    <TextInput label={label} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={w} />
  );
  const delReason = deleteBlocked(sel);

  return (
    <WorkPage
      title="Yêu cầu book xe"
      subtitle="Danh sách yêu cầu book xe, mới nhất trước. Bấm một dòng để chọn rồi dùng thanh công cụ; bấm đúp (hoặc Enter) để mở yêu cầu."
      toolbar={
        <Toolbar label="Thao tác với yêu cầu book xe">
          <ToolButton icon={IconPlus} tone="blue" to="/bookings/new">
            Thêm mới
          </ToolButton>
          <ToolButton icon={sel && !sel.canEdit ? IconEye : IconEdit} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && open(sel)}>
            {sel && !sel.canEdit ? 'Xem' : 'Sửa'}
          </ToolButton>
          <ToolButton icon={IconTrash} tone="red" blockedReason={delReason} loading={remove.isPending} onClick={() => sel && confirmDelete(`yêu cầu ${sel.code}`, () => remove.mutate(sel.id))}>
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
          {text('q', 'Mã yêu cầu', 140)}
          {text('requester', 'Người yêu cầu', 170)}
          {text('phone', 'Số điện thoại', 130)}
          <OptionSelect label="Trạng thái" clearable data={toOptions(BOOKING_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={220} />
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={210} />
          <DateRangeInput label="Ngày yêu cầu" from={f.dateFrom} to={f.dateTo} onChange={(dateFrom, dateTo) => setF({ ...f, dateFrom, dateTo })} w={125} />
          {text('note', 'Ghi chú', 180)}
          <Checkbox
            label="Chỉ yêu cầu của tôi"
            checked={f.mine}
            onChange={(e) => {
              const next = { ...f, mine: e.currentTarget.checked };
              setF(next);
              apply(next);
            }}
            mb={8}
          />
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
        label="Danh sách yêu cầu book xe"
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
        empty={<EmptyState filtered={filtered} what="yêu cầu" onClear={clear} hint="Chưa có yêu cầu book xe. Bấm Thêm mới trên thanh công cụ để tạo." />}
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
    </WorkPage>
  );
}
