// Lọc theo cột kiểu Excel, chép từ MES (frontend/src/lib/columnFilter.ts). TMS chỉ dùng lọc tại máy của lưới nhập (SheetGrid
// `filterable`), không có bộ lọc theo cột trên URL nên bỏ phần đọc, ghi URL và gọi máy chủ

/** Giá trị của một ô để lọc: chuỗi, số, ngày dạng YYYY-MM-DD; null là ô trống. */
export type FilterValue = string | number | null;
/** Bộ lọc của một cột: chỉ giữ các giá trị đã chọn (in), hoặc bỏ các giá trị đã bỏ tích (notIn). */
export interface ColumnFilter {
  mode: 'in' | 'notIn';
  values: FilterValue[];
}
export type ColumnFilters = Record<string, ColumnFilter>;
export interface ValuesPage {
  values: FilterValue[];
  /** Còn giá trị chưa trả về (quá 500): gõ để thu hẹp */
  truncated: boolean;
}
export type LoadValues = (field: string, search: string) => Promise<ValuesPage>;

/** Số giá trị tối đa của một lần lọc. */
export const MAX_FILTER_VALUES = 500;
/** Độ dài tối đa của bộ lọc khi mã hóa (giữ như MES để popup lọc chặn bộ lọc quá lớn). */
export const MAX_FILTER_URL = 6000;
export const filterUrlLength = (filters: ColumnFilters) => encodeURIComponent(serializeColumnFilters(filters) ?? '').length;

/** Dạng chuỗi của bộ lọc; không có bộ lọc nào thì undefined. */
export function serializeColumnFilters(filters: ColumnFilters): string | undefined {
  const entries = Object.entries(filters);
  if (entries.length === 0) return undefined;
  return JSON.stringify(Object.fromEntries(entries.map(([field, f]) => [field, { [f.mode]: f.values }])));
}

// So chuỗi không phân biệt hoa thường như popup lọc (ColumnFilter.tsx)
const localKey = (v: FilterValue) => (v === null ? '\u0000' : typeof v === 'number' ? `n:${v}` : `s:${v.toLowerCase()}`);
const byValue = (a: FilterValue, b: FilterValue) =>
  a === null ? -1 : b === null ? 1 : typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'vi', { numeric: true });

/**
 * Bộ lọc theo cột cho bảng đã tải đủ ở máy: dòng có qua mọi bộ lọc không. `skip` bỏ bộ lọc của cột đang mở popup, để popup còn
 * hiện các giá trị cột đó đang bỏ.
 */
export function passesColumnFilters<T>(row: T, filters: ColumnFilters, valueOf: (row: T, field: string) => FilterValue, skip?: string): boolean {
  return Object.entries(filters).every(([field, f]) => {
    if (field === skip) return true;
    const k = localKey(valueOf(row, field));
    const hit = f.values.some((v) => localKey(v) === k);
    return f.mode === 'in' ? hit : !hit;
  });
}

/** Giá trị cho popup lọc của bảng đã tải đủ ở máy: theo bộ lọc của các cột khác, tìm theo chữ hiện ra, sắp tăng dần */
export function localValuesLoader<T>(rows: T[], filters: ColumnFilters, valueOf: (row: T, field: string) => FilterValue, label: (field: string, v: Exclude<FilterValue, null>) => string): LoadValues {
  return async (field, search) => {
    const t = search.trim().toLowerCase();
    const seen = new Map<string, FilterValue>();
    for (const r of rows) {
      if (!passesColumnFilters(r, filters, valueOf, field)) continue;
      const v = valueOf(r, field);
      if (t && (v === null || !label(field, v).toLowerCase().includes(t))) continue;
      // Cùng giá trị khác hoa thường: giữ cách viết gặp trước
      const k = localKey(v);
      if (!seen.has(k)) seen.set(k, v);
    }
    const values = [...seen.values()].sort(byValue);
    return { values: values.slice(0, MAX_FILTER_VALUES), truncated: values.length > MAX_FILTER_VALUES };
  };
}
