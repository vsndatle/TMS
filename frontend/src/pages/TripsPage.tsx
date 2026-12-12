import { Button, Group, Text, TextInput } from '@mantine/core';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DataTable, DateRangeInput, IdSelect, OptionSelect, PageHeader, Panel, StatusBadge, type Column } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { TRIP_STATUS, toOptions } from '../lib/constants';
import { fmtDate, fmtMoney } from '../lib/format';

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

export function TripsPage() {
  const navigate = useNavigate();
  const carriers = useCatalog('carriers');
  const locations = useCatalog('locations');
  const [f, setF] = useState<Filter>(EMPTY);
  const [applied, setApplied] = useState<Filter>(EMPTY);
  const [page, setPage] = useState(1);

  const list = useQuery({
    queryKey: ['trips', applied, page],
    queryFn: () => api<Paged<TripRow> & { totalAmount: number }>(`/trips${qs({ ...applied, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });

  const apply = () => {
    setApplied(f);
    setPage(1);
  };

  const columns: Column<TripRow>[] = [
    {
      key: 'code',
      title: 'Mã chuyến',
      width: 130,
      render: (r) => (
        <Text component={Link} to={`/trips/${r.id}`} c="blue" fw={600} size="sm" onClick={(e) => e.stopPropagation()}>
          {r.code}
        </Text>
      ),
    },
    { key: 'date', title: 'Ngày lập', render: (r) => fmtDate(r.tripDate), width: 100 },
    { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={TRIP_STATUS} value={r.status} />, width: 130 },
    { key: 'carrier', title: 'Nhà cung cấp', render: (r) => r.carrierName, minWidth: 180 },
    { key: 'route', title: 'Tuyến', render: (r) => `${r.fromName} → ${r.toName}`, minWidth: 200 },
    { key: 'cap', title: 'Tải trọng', render: (r) => r.capacity, width: 90 },
    { key: 'plate', title: 'Biển số xe', render: (r) => r.plateNo ?? '', width: 110 },
    { key: 'driver', title: 'Tài xế', render: (r) => r.driverName ?? '', minWidth: 140 },
    { key: 'count', title: 'Số dòng YC', render: (r) => r.bookingCount, align: 'right', width: 90 },
    { key: 'freight', title: 'Giá cước', render: (r) => fmtMoney(r.freightPrice), align: 'right', width: 120 },
    { key: 'cost', title: 'Chi phí phát sinh', render: (r) => fmtMoney(r.costTotal), align: 'right', width: 130 },
    { key: 'sur', title: 'Tiền tăng cước', render: (r) => fmtMoney(r.surchargeTotal), align: 'right', width: 120 },
    { key: 'total', title: 'Tổng tiền', render: (r) => <b>{fmtMoney(r.totalAmount)}</b>, align: 'right', width: 130 },
    { key: 'invoiceCompany', title: 'Công ty xuất hóa đơn', render: (r) => r.invoiceCompanyName ?? '', minWidth: 180 },
    { key: 'invoiceNo', title: 'Số hóa đơn', render: (r) => r.invoiceNo ?? '', width: 120 },
    { key: 'creator', title: 'Người lập', render: (r) => r.creatorName, minWidth: 140 },
  ];

  return (
    <>
      <PageHeader
        title="Chuyến vận chuyển"
        crumb="Danh mục chức năng / Chuyến vận chuyển"
        actions={
          <Button component={Link} to="/trips/new" leftSection={<IconPlus size={16} />}>
            Thêm mới
          </Button>
        }
      />
      <Panel title="Điều kiện lọc">
        <Group align="flex-end" wrap="wrap">
          <TextInput label="Mã chuyến, biển số, tài xế, số HĐ" value={f.q} onChange={(e) => setF({ ...f, q: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={240} />
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={220} />
          <OptionSelect label="Trạng thái" clearable data={toOptions(TRIP_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={160} />
          <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={170} />
          <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={170} />
          <DateRangeInput label="Ngày lập" from={f.dateFrom} to={f.dateTo} onChange={(dateFrom, dateTo) => setF({ ...f, dateFrom, dateTo })} />
          <Button leftSection={<IconSearch size={16} />} onClick={apply}>
            Tìm kiếm
          </Button>
        </Group>
      </Panel>
      <Panel title="Danh sách chuyến vận chuyển">
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          total={list.data?.total}
          page={page}
          pageSize={20}
          onPage={setPage}
          loading={list.isLoading}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/trips/${r.id}`)}
          minWidth={2100}
          footer={
            list.data ? (
              <Text size="sm">
                Tổng tiền theo điều kiện lọc: <b>{fmtMoney(list.data.totalAmount)}</b>
              </Text>
            ) : null
          }
        />
      </Panel>
    </>
  );
}
