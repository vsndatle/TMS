import { ActionIcon, Button, Checkbox, Group, Select, Text, TextInput, Tooltip } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconEdit, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, IdSelect, PageHeader, Panel, StatusBadge, confirmDelete, notifyError, notifyOk, type Column } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { BOOKING_STATUS, PRIORITY, toOptions } from '../lib/constants';
import { fmtDate } from '../lib/format';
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

export function BookingsPage() {
  const user = useSession((s) => s.user);
  const dispatcher = isDispatcher(user);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const carriers = useCatalog('carriers');
  const initial: Filter = { q: '', requester: '', phone: '', note: '', status: null, carrierId: null, dateFrom: null, dateTo: null, mine: params.get('mine') === '1' || !dispatcher };
  const [f, setF] = useState<Filter>(initial);
  const [applied, setApplied] = useState<Filter>(initial);
  const [page, setPage] = useState(1);

  const list = useQuery({
    queryKey: ['bookings', applied, page],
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
          pageSize: 20,
        })}`,
      ),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/bookings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa yêu cầu.');
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: notifyError,
  });

  const apply = (next = f) => {
    setApplied(next);
    setPage(1);
  };

  const columns: Column<BookingRow>[] = [
    {
      key: 'code',
      title: 'Mã yêu cầu',
      width: 130,
      render: (r) => (
        <Text component={Link} to={`/bookings/${r.id}`} c="blue" fw={600} size="sm" onClick={(e) => e.stopPropagation()}>
          {r.code}
        </Text>
      ),
    },
    { key: 'req', title: 'Người yêu cầu', render: (r) => r.requesterName, minWidth: 160 },
    { key: 'phone', title: 'Số điện thoại', render: (r) => r.phone ?? '', width: 120 },
    { key: 'date', title: 'Ngày yêu cầu', render: (r) => fmtDate(r.requestDate), width: 110 },
    { key: 'prio', title: 'Mức độ ưu tiên', render: (r) => <StatusBadge map={PRIORITY} value={r.priority} />, width: 120 },
    { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={BOOKING_STATUS} value={r.status} />, width: 170 },
    { key: 'lines', title: 'Số dòng', render: (r) => r.lineCount, align: 'right', width: 80 },
    { key: 'carrier', title: 'Nhà cung cấp', render: (r) => r.carriers ?? '', minWidth: 160 },
    { key: 'note', title: 'Ghi chú', render: (r) => r.note ?? '', minWidth: 200 },
    {
      key: 'act',
      title: '',
      width: 90,
      align: 'right',
      render: (r) =>
        r.canEdit ? (
          <Group gap={4} justify="flex-end" wrap="nowrap" onClick={(e) => e.stopPropagation()}>
            <Tooltip label="Sửa">
              <ActionIcon variant="subtle" component={Link} to={`/bookings/${r.id}`}>
                <IconEdit size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Xóa">
              <ActionIcon variant="subtle" color="red" disabled={r.status >= 3 && r.status <= 4} onClick={() => confirmDelete(`yêu cầu ${r.code}`, () => remove.mutate(r.id))}>
                <IconTrash size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ) : null,
    },
  ];

  const text = (key: 'q' | 'requester' | 'phone' | 'note', label: string, w: number) => (
    <TextInput label={label} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={w} />
  );

  return (
    <>
      <PageHeader
        title="Yêu cầu book xe"
        crumb="Danh mục chức năng / Yêu cầu book xe"
        actions={
          <Button component={Link} to="/bookings/new" leftSection={<IconPlus size={16} />}>
            Thêm mới
          </Button>
        }
      />
      <Panel title="Điều kiện lọc">
        <Group align="flex-end" wrap="wrap">
          {text('q', 'Mã yêu cầu', 150)}
          {text('requester', 'Người yêu cầu', 180)}
          {text('phone', 'Số điện thoại', 140)}
          <Select label="Trạng thái" clearable data={toOptions(BOOKING_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={200} />
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={220} />
          <DateInput label="Ngày yêu cầu từ" valueFormat="DD/MM/YYYY" clearable value={f.dateFrom} onChange={(v) => setF({ ...f, dateFrom: v })} w={150} />
          <DateInput label="Đến ngày" valueFormat="DD/MM/YYYY" clearable value={f.dateTo} onChange={(v) => setF({ ...f, dateTo: v })} w={150} />
          {text('note', 'Ghi chú', 200)}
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
        </Group>
      </Panel>
      <Panel title="Danh sách yêu cầu book xe">
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          total={list.data?.total}
          page={page}
          pageSize={20}
          onPage={setPage}
          loading={list.isLoading}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/bookings/${r.id}`)}
          minWidth={1350}
        />
      </Panel>
    </>
  );
}
