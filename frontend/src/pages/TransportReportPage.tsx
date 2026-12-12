import { Button, Group, Text } from '@mantine/core';
import { IconFileSpreadsheet, IconRefresh, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { DateRangeInput, IdSelect, notifyError } from '../components/ui';
import { api, download, qs } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { fmtDate, fmtMoney } from '../lib/format';

interface Cell {
  trips: number;
  amount: number;
}
interface Report {
  from: string;
  to: string;
  months: string[];
  rows: { unitId: number | null; unitCode: string; unitName: string; cells: Cell[]; totalTrips: number; totalAmount: number }[];
  totals: { cells: Cell[]; trips: number; amount: number };
}

const year = new Date().getFullYear();
const monthLabel = (ym: string) => `Tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)}`;

export function TransportReportPage() {
  const units = useCatalog('accounting-units');
  const initial = { from: `${year}-01-01` as string | null, to: `${year}-12-31` as string | null, unitId: null as number | null };
  const [f, setF] = useState(initial);
  const [applied, setApplied] = useState(initial);
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: ['report-transport', applied],
    queryFn: () => api<Report>(`/reports/transport${qs(applied)}`),
    placeholderData: keepPreviousData,
  });
  const r = q.data;

  const exportXlsx = async () => {
    setExporting(true);
    try {
      await download(`/reports/transport/export${qs(applied)}`, 'Bao-cao-van-chuyen.xlsx');
    } catch (e) {
      notifyError(e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <WorkPage
      title="Báo cáo vận chuyển"
      subtitle='Số chuyến/lô: số chuyến (theo ngày lập) có hàng của đơn vị; dòng Tổng cộng đếm mỗi chuyến một lần. Chi phí: phần tiền chuyến phân bổ về đơn vị (giá cước + chi phí phát sinh chia theo m³, cộng thành tiền tăng cước). Dòng không chọn đơn vị hạch toán gom vào "Chưa xác định".'
      toolbar={
        <Toolbar label="Thao tác với báo cáo">
          <ToolButton icon={IconFileSpreadsheet} loading={exporting} onClick={() => void exportXlsx()}>
            Xuất Excel
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={q.isFetching && !q.isLoading} onClick={() => void q.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          <DateRangeInput label="Ngày lập chuyến" from={f.from} to={f.to} onChange={(from, to) => setF({ ...f, from, to })} clearable={false} w={125} />
          <IdSelect label="Đơn vị hạch toán" data={units.options()} value={f.unitId} onChange={(v) => setF({ ...f, unitId: v })} w={260} />
          <Button
            leftSection={<IconSearch size={16} />}
            onClick={() => {
              if (f.from && f.to && f.from > f.to) return notifyError(new Error('"Từ ngày" phải trước "Đến ngày".'));
              setApplied(f);
            }}
            loading={q.isFetching}
          >
            Xem báo cáo
          </Button>
        </Group>
      }
    >
      <div className="report-box">
        {/* Tiêu đề màn đã là "Báo cáo vận chuyển": trong khung chỉ ghi kỳ báo cáo đang xem */}
        {r && (
          <div className="report-period">
            Kỳ báo cáo: từ ngày <b>{fmtDate(r.from)}</b> đến ngày <b>{fmtDate(r.to)}</b>
          </div>
        )}
        {q.isError && <Text c="red">{(q.error as Error).message}</Text>}
        {r && (
          <div className="report-scroll">
            <table className="report-grid">
              <thead>
                <tr>
                  <th rowSpan={2} style={{ width: 50 }}>
                    STT
                  </th>
                  <th rowSpan={2} style={{ minWidth: 220 }}>
                    Đơn vị hạch toán
                  </th>
                  {r.months.map((m) => (
                    <th key={m} colSpan={2}>
                      {monthLabel(m)}
                    </th>
                  ))}
                  <th colSpan={2}>Tổng cộng</th>
                </tr>
                <tr>
                  {[...r.months, 'total'].map((m) => [
                    <th key={`${m}-t`}>Số chuyến/lô</th>,
                    <th key={`${m}-a`} style={{ minWidth: 120 }}>
                      Chi phí
                    </th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {r.rows.map((row, i) => (
                  <tr key={row.unitId ?? 'none'}>
                    <td>{i + 1}</td>
                    <td className="name">{row.unitName}</td>
                    {row.cells.map((c, j) => [
                      <td key={`${j}-t`} className="num">
                        {c.trips || ''}
                      </td>,
                      <td key={`${j}-a`} className="num">
                        {c.amount ? fmtMoney(c.amount) : ''}
                      </td>,
                    ])}
                    <td className="num">
                      <b>{row.totalTrips || ''}</b>
                    </td>
                    <td className="num">
                      <b>{row.totalAmount ? fmtMoney(row.totalAmount) : ''}</b>
                    </td>
                  </tr>
                ))}
                {!r.rows.length && (
                  <tr>
                    <td colSpan={r.months.length * 2 + 4}>Chưa có đơn vị hạch toán / số liệu</td>
                  </tr>
                )}
                <tr className="total">
                  <td />
                  <td className="name">Tổng cộng</td>
                  {r.totals.cells.map((c, j) => [
                    <td key={`${j}-t`} className="num">
                      {c.trips || ''}
                    </td>,
                    <td key={`${j}-a`} className="num">
                      {c.amount ? fmtMoney(c.amount) : ''}
                    </td>,
                  ])}
                  <td className="num">{r.totals.trips}</td>
                  <td className="num">{fmtMoney(r.totals.amount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </WorkPage>
  );
}
