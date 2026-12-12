import { Button, Group, TextInput } from '@mantine/core';
import { IconClipboardList, IconFileSpreadsheet, IconFilterOff, IconRefresh, IconSearch, IconTruckDelivery } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PICK_ROW } from '../components/ActionButton';
import { DataGrid, type Column } from '../components/DataGrid';
import { EmptyState } from '../components/EmptyState';
import { PAGE_SIZES, Pager } from '../components/Pager';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { DateRangeInput, DotLabel, IdSelect, OptionSelect, StatusBadge, notifyError } from '../components/ui';
import { api, download, qs, type Paged } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { LINE_STATUS, PRIORITY, toOptions } from '../lib/constants';
import { errorText } from '../lib/format';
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

const COLUMNS: Column<Row>[] = [
  { key: 'bookingCode', title: 'Mã yêu cầu', format: 'code' },
  { key: 'requestDate', title: 'Ngày yêu cầu', format: 'date' },
  { key: 'requesterName', title: 'Người yêu cầu', maxWidth: 180 },
  { key: 'requesterPhone', title: 'SĐT người yêu cầu' },
  { key: 'customerName', title: 'Khách hàng', maxWidth: 220 },
  { key: 'carrierName', title: 'Nhà cung cấp', maxWidth: 220 },
  { key: 'tripCode', title: 'Mã chuyến', format: 'code' },
  { key: 'driverName', title: 'Tài xế', maxWidth: 160 },
  { key: 'driverPhone', title: 'SĐT tài xế' },
  { key: 'plateNo', title: 'Biển số xe' },
  { key: 'fromName', title: 'Nơi đi', maxWidth: 180 },
  { key: 'toName', title: 'Nơi đến', maxWidth: 180 },
  { key: 'capacity', title: 'Tải trọng' },
  { key: 'km', title: 'Số km', format: 'number' },
  { key: 'packages', title: 'Số kiện', format: 'number' },
  { key: 'weightKg', title: 'Trọng lượng (kg)', format: 'number' },
  { key: 'volumeM3', title: 'Số khối (m³)', format: 'number' },
  { key: 'readyDate', title: 'Ngày xong hàng', format: 'date' },
  { key: 'expectedDate', title: 'Ngày mong muốn hàng về', format: 'date' },
  { key: 'priority', title: 'Ưu tiên', render: (r) => <DotLabel map={PRIORITY} value={r.priority} /> },
  { key: 'accountingUnit', title: 'Đơn vị hạch toán', maxWidth: 200 },
  { key: 'amount', title: 'Thành tiền', format: 'money' },
  { key: 'status', title: 'Trạng thái dòng', render: (r) => <StatusBadge map={LINE_STATUS} value={r.status} /> },
  { key: 'note', title: 'Ghi chú', maxWidth: 300 },
];

const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export function BookingDetailReportPage() {
  const dispatcher = isDispatcher(useSession((s) => s.user));
  const navigate = useNavigate();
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
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const list = useQuery({
    queryKey: ['report-booking-detail', applied, page, pageSize],
    queryFn: () => api<Paged<Row>>(`/reports/booking-detail${qs({ ...applied, page, pageSize })}`),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  const sel = rows.find((r) => r.lineId === selected) ?? null;

  const apply = (next = f) => {
    setApplied(next);
    setPage(1);
  };
  const clear = () => {
    setF(initial);
    apply(initial);
  };
  const filtered = JSON.stringify(applied) !== JSON.stringify(initial);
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

  const range = (from: 'requestFrom' | 'readyFrom' | 'expectedFrom', to: 'requestTo' | 'readyTo' | 'expectedTo', label: string) => (
    <DateRangeInput label={label} from={f[from]} to={f[to]} onChange={(a, b) => setF({ ...f, [from]: a, [to]: b })} w={125} />
  );
  const text = (k: keyof Filter, label: string, w = 170) => (
    <TextInput label={label} value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.currentTarget.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} w={w} />
  );

  return (
    <WorkPage
      title="Báo cáo chi tiết yêu cầu book xe"
      subtitle="Mỗi dòng là một dòng chi tiết giao nhận của yêu cầu, kèm chuyến, nhà cung cấp, thành tiền phân bổ. Bấm đúp một dòng để mở yêu cầu. Xuất Excel lấy toàn bộ kết quả theo điều kiện lọc."
      toolbar={
        <Toolbar label="Thao tác với báo cáo">
          <ToolButton icon={IconFileSpreadsheet} loading={exporting} onClick={() => void exportXlsx()}>
            Xuất Excel
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconClipboardList} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && navigate(`/bookings/${sel.bookingId}`)}>
            Mở yêu cầu
          </ToolButton>
          {dispatcher && (
            <ToolButton
              icon={IconTruckDelivery}
              blockedReason={!sel ? PICK_ROW : !sel.tripId ? 'Dòng chưa được xếp chuyến.' : null}
              onClick={() => sel?.tripId && navigate(`/trips/${sel.tripId}`)}
            >
              Mở chuyến
            </ToolButton>
          )}
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={list.isFetching && !list.isLoading} onClick={() => void list.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          {range('requestFrom', 'requestTo', 'Ngày yêu cầu')}
          {range('readyFrom', 'readyTo', 'Ngày xong hàng')}
          {range('expectedFrom', 'expectedTo', 'Ngày mong muốn hàng về')}
          <IdSelect label="Nhà cung cấp" data={carriers.options()} value={f.carrierId} onChange={(v) => setF({ ...f, carrierId: v })} w={200} />
          <OptionSelect label="Trạng thái dòng" clearable data={toOptions(LINE_STATUS)} value={f.status} onChange={(v) => setF({ ...f, status: v })} w={170} />
          {text('requester', 'Người yêu cầu', 160)}
          {text('customer', 'Khách hàng', 160)}
          {text('from', 'Nơi đi', 130)}
          {text('to', 'Nơi đến', 130)}
          {text('driverPhone', 'SĐT tài xế', 120)}
          {text('plateNo', 'Biển số xe', 110)}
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
        label="Báo cáo chi tiết yêu cầu book xe"
        fill
        dense
        columns={COLUMNS}
        rows={rows}
        rowKey={(r) => r.lineId}
        indexOffset={(page - 1) * pageSize}
        frozen={1}
        selectedKey={selected}
        onRowClick={(r) => setSelected(r.lineId)}
        onRowDoubleClick={(r) => navigate(`/bookings/${r.bookingId}`)}
        loading={list.isFetching}
        error={list.isError ? errorText(list.error) : null}
        onRetry={() => void list.refetch()}
        empty={<EmptyState filtered={filtered} what="dòng" onClear={clear} hint="Không có dòng nào trong khoảng ngày này." />}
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
