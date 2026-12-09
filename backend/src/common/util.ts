/** Cột DATE từ tedious là Date nửa đêm UTC: đổi về 'YYYY-MM-DD' */
export function ymd(v: Date | string | null | undefined): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}

/** Ngày hôm nay theo giờ máy chủ (đặt múi giờ Asia/Ho_Chi_Minh) */
export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Làm tròn tiền VND (đồng, 0 chữ số thập phân) */
export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const roundVnd = (n: number) => Math.round(n);

export const clampPageSize = (n: number | undefined, d = 20) => Math.min(200, Math.max(1, Number.isFinite(n) && n ? Math.trunc(n) : d));
export const clampPage = (n: number | undefined) => Math.max(1, Number.isFinite(n) && n ? Math.trunc(n) : 1);

/** Escape ký tự đại diện của LIKE trong chuỗi người dùng gõ */
export const likeText = (s: string) => `%${s.trim().replace(/[[%_]/g, (c) => `[${c}]`)}%`;

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
