import { Button, Group, Select, Text, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconFileSpreadsheet, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, IdSelect, PageHeader, Panel, StatusBadge, notifyError, type Column } from '../components/ui';
import { api, download, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { BOOKING_STATUS, PRIORITY, toOptions } from '../lib/constants';
import { fmtDate, fmtMoney, fmtNum } from '../lib/format';
import { isDispatcher, useSession } from '../lib/session';

interface Row {
  lineId: number;
  bookingId: number;
  bookingCode: string;
  requestDate: string | null;
  requesterName: string;
  requesterPhone: string | null;
  customerName: string;
  carrierName: string | null;
  tripId: number | null;
  tripCode: string | null;
  driverName: string | null;
  driverPhone: string | null;
  plateNo: string | null;
  fromName: string;
  toName: string;
  capacity: string | null;
  km: number | null;
  packages: number;
  weightKg: number;
  volumeM3: number;
  readyDate: string | null;
  expectedDate: string | null;
  priority: number | null;
  amount: number | null;
  status: number;
  note: string | null;
  accountingUnit: string | null;
}

interface Filter {
  requestFrom: string | null;
  requestTo: string | null;
  readyFrom: string | null;
  readyTo: string | null;
  expectedFrom: string | null;
  expectedTo: string | null;
  carrierId: number | null;
  status: string | null;
  requester: string;
  customer: string;
  from: string;
  to: string;
  driverPhone: string;
  plateNo: string;
}

const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export function BookingDetailReportPage() {
  const dispatcher = isDispatcher(useSession((s) => s.user));
  const carriers = useCatalog('carriers');
  const initial: Filter = {
    requestFrom: monthStart(),
    requestTo: null,
    readyFrom: null,
    readyTo: null,
    expectedFrom: null,
    expectedTo: null,
    carrierId: null,
    status: null,
    requester: '',
    customer: '',
    from: '',
    to: '',
    driverPhone: '',
    plateNo: '',
  };
  const [f, setF] = useState<Filter>(initial);
  const [applied, setApplied] = useState<Filter>(initial);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const list = useQuery({
    queryKey: ['report-booking-detail', applied, page],
    queryFn: () => api<Paged<Row>>(`/reports/booking-detail${qs({ ...applied, page, pageSize: 50 })}`),
    placeholderData: keepPreviousData,
  });

  const apply = () => {
    setApplied(f);
    setPage(1);
  };
  const exportXlsx = async () => {
    setExporting(true);
    try {
      await download(`/reports/booking-detail/export${qs({ ...applied })}`, 'Bao-cao-chi-tiet-YC-book-xe.xlsx');
    } catch (e) {
      notifyError(e);
    } finally {
      setExporting(false);
    }
  };

  const date = (k: keyof Filter, label: string) => <DateInput label={label} valueFormat="DD/MM/YYYY" clearable value={f[k] as string | null} onChange={(v) => setF({ ...f, [k]: v })} w={140} />;
  const text = (k: keyof Filter, label: string, w = 170) => (
    <TextInput label={label} value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={w} />
  );

  const columns: Column<Row>[] = [
    {
      key: 'code',
      title: 'Mã yêu cầu',
      width: 120,
      render: (r) => (
        <Text component={Link} to={`/bookings/${r.bookingId}`} size="sm" c="blue">
          {r.bookingCode}
        </Text>
      ),
    },
    { key: 'date', title: 'Ngày yêu cầu', render: (r) => fmtDate(r.requestDate), width: 100 },
    { key: 'req', title: 'Người yêu cầu', render: (r) => r.requesterName, minWidth: 150 },
    { key: 'reqPhone', title: 'SĐT người yêu cầu', render: (r) => r.requesterPhone ?? '', width: 120 },
    { key: 'cust', title: 'Khách hàng', render: (r) => r.customerName, minWidth: 180 },
    { key: 'carrier', title: 'Nhà cung cấp', render: (r) => r.carrierName ?? '', minWidth: 160 },
    {
      key: 'trip',
      title: 'Mã chuyến',
      width: 110,
      render: (r) =>
        r.tripId && dispatcher ? (
          <Text component={Link} to={`/trips/${r.tripId}`} size="sm" c="blue">
            {r.tripCode}
          </Text>
        ) : (
          (r.tripCode ?? '')
        ),
    },
    { key: 'driver', title: 'Tài xế', render: (r) => r.driverName ?? '', minWidth: 130 },
    { key: 'driverPhone', title: 'SĐT tài xế', render: (r) => r.driverPhone ?? '', width: 110 },
    { key: 'plate', title: 'Biển số xe', render: (r) => r.plateNo ?? '', width: 100 },
    { key: 'from', title: 'Nơi đi', render: (r) => r.fromName, minWidth: 130 },
    { key: 'to', title: 'Nơi đến', render: (r) => r.toName, minWidth: 130 },
    { key: 'cap', title: 'Tải trọng', render: (r) => r.capacity ?? '', width: 80 },
    { key: 'km', title: 'Số km', render: (r) => fmtNum(r.km), align: 'right', width: 80 },
    { key: 'pk', title: 'Số kiện', render: (r) => fmtNum(r.packages), align: 'right', width: 80 },
    { key: 'kg', title: 'Trọng lượng (kg)', render: (r) => fmtNum(r.weightKg), align: 'right', width: 110 },
    { key: 'm3', title: 'Số khối (m³)', render: (r) => fmtNum(r.volumeM3), align: 'right', width: 100 },
    { key: 'ready', title: 'Ngày xong hàng', render: (r) => fmtDate(r.readyDate), width: 110 },
    { key: 'exp', title: 'Ngày mong muốn hàng về', render: (r) => fmtDate(r.expectedDate), width: 130 },
    { key: 'prio', title: 'Ưu tiên', render: (r) => <StatusBadge map={PRIORITY} value={r.priority} />, width: 110 },
    { key: 'unit', title: 'Đơn vị hạch toán', render: (r) => r.accountingUnit ?? '', minWidth: 150 },
    { key: 'amount', title: 'Thành tiền', render: (r) => fmtMoney(r.amount), align: 'right', width: 120 },
    { key: 'status', title: 'Trạng thái', render: (r) => <StatusBadge map={BOOKING_STATUS} value={r.status} />, width: 170 },
    { key: 'note', title: 'Ghi chú', render: (r) => r.note ?? '', minWidth: 200 },
  ];

  return (
    <>
      <PageHeader
        title="Báo cáo chi tiết yêu cầu book xe"
        crumb="Báo cáo / Báo cáo chi tiết yêu cầu book xe"
        actions={
          <Button color="teal" leftSection={<IconFileSpreadsheet size={16} />} loading={exporting} onClick={() => void exportXlsx()}>
            Xuất Excel
          </Button>
        }
      />
      <Panel title="Điều kiện lọc">
        <Group align="flex-end" wrap="wrap">
          {date('requestFrom', 'Ngày yêu cầu từ')}
          {date('requestTo', 'Đến ngày')}
          {date('readyFrom', 'Ngày xong hàng từ')}
          {date('readyTo', 'Đến ngày')}
          {date('expectedFrom', 'Ngày mong muốn từ')}
          {date('expectedTo', 'Đến ngày')}
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={200} />
          <Select label="Trạng thái" clearable data={toOptions(BOOKING_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={190} />
          {text('requester', 'Người yêu cầu')}
          {text('customer', 'Khách hàng')}
          {text('from', 'Nơi đi', 140)}
          {text('to', 'Nơi đến', 140)}
          {text('driverPhone', 'SĐT tài xế', 130)}
          {text('plateNo', 'Biển số xe', 120)}
          <Button leftSection={<IconSearch size={16} />} onClick={apply}>
            Tìm kiếm
          </Button>
        </Group>
      </Panel>
      <Panel title="Kết quả">
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          total={list.data?.total}
          page={page}
          pageSize={50}
          onPage={setPage}
          loading={list.isLoading}
          rowKey={(r) => r.lineId}
          minWidth={3200}
        />
      </Panel>
    </>
  );
}
