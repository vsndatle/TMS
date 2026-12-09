const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

/** Tiền VND: 12.500.000 */
export const fmtMoney = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '' : money.format(v));
export const fmtNum = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '' : num.format(v));
export const fmtPercent = (v: number | null | undefined) => (v === null || v === undefined ? '' : `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`);
/** 'YYYY-MM-DD' → 'DD/MM/YYYY' */
export const fmtDate = (v: string | null | undefined) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');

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
