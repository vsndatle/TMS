import ExcelJS from 'exceljs';
import type { DetailRow } from './report.service';

/** Trạng thái dòng chi tiết giao nhận (LineStatus): báo cáo chi tiết mỗi dòng một dòng */
export const LINE_STATUS: Record<number, string> = { 1: 'Tạo mới', 2: 'Chờ xác nhận', 3: 'Xác nhận booking', 4: 'Đã nhận hàng', 7: 'Hủy booking' };
export const PRIORITY = ['', 'Cao', 'Trung bình', 'Thấp'];

const MONEY = '#,##0;[Red]-#,##0';
const NUM = '#,##0.###';
const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCECFB' } };
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFB7C9DB' } },
  left: { style: 'thin', color: { argb: 'FFB7C9DB' } },
  bottom: { style: 'thin', color: { argb: 'FFB7C9DB' } },
  right: { style: 'thin', color: { argb: 'FFB7C9DB' } },
};

/** 'YYYY-MM-DD' → Date (Excel hiện dạng ngày) */
const asDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => {
    c.font = { bold: true };
    c.fill = HEADER_FILL;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = BORDER;
  });
}

export async function bookingDetailWorkbook(rows: DetailRow[], title: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Chi tiet YC book xe', { views: [{ state: 'frozen', ySplit: 3 }] });
  const cols: [string, number, (r: DetailRow) => unknown, string?][] = [
    ['Mã yêu cầu', 15, (r) => r.bookingCode],
    ['Ngày yêu cầu', 12, (r) => asDate(r.requestDate), 'dd/mm/yyyy'],
    ['Người yêu cầu', 20, (r) => r.requesterName],
    ['SĐT người yêu cầu', 14, (r) => r.requesterPhone],
    ['Khách hàng', 22, (r) => r.customerName],
    ['Nhà cung cấp', 22, (r) => r.carrierName],
    ['Mã chuyến', 15, (r) => r.tripCode],
    ['Tên tài xế', 18, (r) => r.driverName],
    ['SĐT tài xế', 14, (r) => r.driverPhone],
    ['Biển số xe', 12, (r) => r.plateNo],
    ['Nơi đi', 20, (r) => r.fromName],
    ['Nơi đến', 20, (r) => r.toName],
    ['Tải trọng', 10, (r) => r.capacity],
    ['Số km', 8, (r) => r.km, NUM],
    ['Số kiện', 8, (r) => r.packages, NUM],
    ['Khối lượng (kg)', 11, (r) => r.weightKg, NUM],
    ['Thể tích (m³)', 10, (r) => r.volumeM3, NUM],
    ['Ngày xong hàng', 12, (r) => asDate(r.readyDate), 'dd/mm/yyyy'],
    ['Ngày mong muốn hàng về', 13, (r) => asDate(r.expectedDate), 'dd/mm/yyyy'],
    ['Độ ưu tiên', 10, (r) => (r.priority ? PRIORITY[r.priority] : null)],
    ['Thành tiền (VND)', 15, (r) => r.amount, MONEY],
    ['Cty hạch toán', 14, (r) => r.accountingUnit],
    ['Trạng thái', 18, (r) => LINE_STATUS[r.status] ?? r.status],
    ['Ghi chú', 30, (r) => r.note],
  ];
  ws.addRow([title]).font = { bold: true, size: 14, color: { argb: 'FF0869CE' } };
  ws.addRow([`Xuất lúc ${new Date().toLocaleString('vi-VN')}`]).font = { italic: true, color: { argb: 'FF64748B' } };
  const header = ws.addRow(['STT', ...cols.map((c) => c[0])]);
  styleHeader(header);
  header.height = 32;
  ws.getColumn(1).width = 6;
  cols.forEach((c, i) => {
    ws.getColumn(i + 2).width = c[1];
    if (c[3]) ws.getColumn(i + 2).numFmt = c[3];
  });
  rows.forEach((r, i) => {
    const row = ws.addRow([i + 1, ...cols.map((c) => c[2](r) ?? null)]);
    row.eachCell({ includeEmpty: true }, (cell) => (cell.border = BORDER));
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: cols.length + 1 } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface TransportData {
  from: string;
  to: string;
  months: string[];
  rows: { unitCode: string; unitName: string; cells: { trips: number; amount: number }[]; totalTrips: number; totalAmount: number }[];
  totals: { cells: { trips: number; amount: number }[]; trips: number; amount: number };
}

export async function transportWorkbook(d: TransportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Bao cao van chuyen', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }] });
  const fmt = (s: string) => s.split('-').reverse().join('/');
  const multiYear = d.months[0]?.slice(0, 4) !== d.months[d.months.length - 1]?.slice(0, 4);
  const label = (m: string) => (multiYear ? `Tháng ${m.slice(5, 7)}/${m.slice(0, 4)}` : `Tháng ${m.slice(5, 7)}`);
  const lastCol = 2 + (d.months.length + 1) * 2;

  ws.addRow(['BÁO CÁO TỔNG CHI PHÍ VẬN CHUYỂN']).font = { bold: true, size: 14, color: { argb: 'FF0869CE' } };
  ws.addRow([`Từ ngày ${fmt(d.from)} đến ngày ${fmt(d.to)}`]).font = { italic: true };
  ws.addRow([]);
  const h1 = ws.addRow(['STT', 'Danh mục chi phí hạch toán về đơn vị GC', ...d.months.flatMap((m) => [label(m), '']), 'Tổng cộng', '']);
  const h2 = ws.addRow(['', '', ...Array.from({ length: d.months.length + 1 }, () => ['Số Chuyến / Lô', 'Chi phí (VND)']).flat()]);
  ws.mergeCells(4, 1, 5, 1);
  ws.mergeCells(4, 2, 5, 2);
  for (let i = 0; i <= d.months.length; i++) ws.mergeCells(4, 3 + i * 2, 4, 4 + i * 2);
  styleHeader(h1);
  styleHeader(h2);
  h2.height = 30;
  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 34;
  for (let c = 3; c <= lastCol; c++) {
    ws.getColumn(c).width = c % 2 === 1 ? 10 : 16;
    ws.getColumn(c).numFmt = c % 2 === 1 ? '#,##0' : MONEY;
  }
  d.rows.forEach((r, i) => {
    const row = ws.addRow([i + 1, r.unitCode && r.unitCode !== r.unitName ? `${r.unitCode} - ${r.unitName}` : r.unitName, ...r.cells.flatMap((c) => [c.trips || null, c.amount || null]), r.totalTrips || null, r.totalAmount || null]);
    row.eachCell({ includeEmpty: true }, (cell) => (cell.border = BORDER));
  });
  const total = ws.addRow(['', 'Tổng cộng', ...d.totals.cells.flatMap((c) => [c.trips || null, c.amount || null]), d.totals.trips || null, d.totals.amount || null]);
  total.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true };
    cell.border = BORDER;
    cell.fill = HEADER_FILL;
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
