const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

/** Tiền VND: 12.500.000 */
export const fmtMoney = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '' : money.format(v));
/** Số kiểu Việt Nam (tối đa 3 chữ số lẻ); giá trị không phải số ra chuỗi rỗng, không ra "NaN" */
export const fmtNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? num.format(v) : '');
export const fmtPercent = (v: number | null | undefined) => (v === null || v === undefined ? '' : `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`);
/** 'YYYY-MM-DD' → 'DD/MM/YYYY' */
export const fmtDate = (v: string | null | undefined) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');
/** Ngày giờ (ISO) → dd/mm/yyyy hh:mm theo giờ máy */
export const fmtDateTime = (v: string | null | undefined) => {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function todayStr(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Giá trị NumberInput (number | string) → number | null */
export const toNum = (v: number | string | null | undefined): number | null => {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Thông báo lỗi người dùng đọc được (lỗi kiểm dữ liệu kèm trường sai) */
export function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as Error).message);
  return 'Có lỗi xảy ra.';
}

/**
 * Ngày gõ tay dạng dd/mm/yyyy (chấp nhận d/m/yyyy, dấu "/", "-" hoặc ".") → YYYY-MM-DD. Ngày không có thật thì null.
 * Không để trình duyệt tự đoán: new Date("05/12/2026") hiểu là 12/05 (như MES).
 */
export function parseDmy(text: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Chữ thường, bỏ dấu tiếng Việt cho ô tìm: gõ "kho ha noi" vẫn khớp "Kho Hà Nội" */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}
