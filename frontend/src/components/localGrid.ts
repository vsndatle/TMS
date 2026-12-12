import { useCallback, useMemo, useRef, useState } from 'react';
import { localValuesLoader, passesColumnFilters, type ColumnFilter, type ColumnFilters, type FilterValue, type LoadValues } from '../lib/columnFilter';
import { defaultFilterLabel, type Column } from './DataGrid';

const vnDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/**
 * Giá trị để lọc của một ô: số giữ nguyên; chữ bỏ khoảng trắng hai đầu (chỉ khoảng trắng là ô trống, như máy chủ); cột ngày lấy
 * YYYY-MM-DD, cột ngày giờ lọc theo ngày giờ Việt Nam như lọc ở máy chủ (quyết định 11.2); đúng, sai thành "Có", "Không"
 */
export function filterValueOf<T>(c: Column<T>, row: T): FilterValue {
  const v = c.filterValue ? c.filterValue(row) : (row as Record<string, unknown>)[c.key];
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (v instanceof Date) return vnDay.format(v);
  const s = String(v).trim();
  if (!s) return null;
  if (c.format === 'datetime') {
    // Chuỗi không đọc được thành ngày thì lọc theo chính chuỗi đó, không làm hỏng popup
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? s : vnDay.format(d);
  }
  if (c.format === 'date') return s.slice(0, 10);
  return s;
}

/**
 * Cột có nút lọc tại máy: mọi cột trừ cột đánh dấu `filter: false`, cột tiền (`money`, cột giá theo 11.2; muốn lọc thì khai `filterKey`)
 * và cột chỉ có `render` mà không có `filterValue` (nút, ảnh)
 */
const localFilterable = <T,>(c: Column<T>) => c.format !== 'money' && (!c.render || !!c.filterValue);

/**
 * Lọc theo cột tại máy cho bảng đã tải hết dữ liệu về trình duyệt (task 5.86, quyết định 11.7 PROPOSED): popup khung chi tiết, danh
 * mục nhỏ. Danh sách tải theo trang vẫn lọc ở máy chủ (11.2). Trả cột đã gắn khóa lọc (`filterKey` = `key`), dòng sau lọc và props lọc
 * cho `DataGrid` (`grid`). Bộ lọc giữ trong state của khung; dữ liệu tải lại thì giữ bộ lọc, cột không còn thì bỏ bộ lọc của cột đó
 * (màn bỏ cột bị Ẩn khỏi `columns` trước khi đưa vào). Màn có nút làm việc với dòng đang chọn phải bỏ chọn khi dòng không còn trong
 * `rows` trả về (quy tắc 12.G.3, review 5.86 M5).
 */
export function useLocalGrid<T extends object>(rows: T[], columns: Column<T>[]) {
  const cols = useMemo(
    () => columns.map((c) => (c.filter === false ? (c.filterKey ? { ...c, filterKey: undefined } : c) : c.filterKey || !localFilterable(c) ? c : { ...c, filterKey: c.key })),
    [columns],
  );
  const byField = useMemo(() => new Map(cols.filter((c) => c.filterKey).map((c) => [c.filterKey!, c])), [cols]);
  const valueOf = useCallback((row: T, field: string) => {
    const c = byField.get(field);
    return c ? filterValueOf(c, row) : null;
  }, [byField]);
  const [raw, setRaw] = useState<ColumnFilters>({});
  // Bộ lọc của cột không còn (đổi chế độ xem, cột bị Ẩn) không còn tác dụng
  const filters = useMemo(() => Object.fromEntries(Object.entries(raw).filter(([f]) => byField.has(f))), [raw, byField]);
  const shown = useMemo(() => (Object.keys(filters).length ? rows.filter((r) => passesColumnFilters(r, filters, valueOf)) : rows), [rows, filters, valueOf]);
  // Đọc dòng, bộ lọc lúc mở popup qua ref: hàm giữ tham chiếu, nút lọc (memo) không vẽ lại mỗi lần dữ liệu đổi
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const loadValues = useCallback<LoadValues>(
    (field, search) =>
      localValuesLoader(rowsRef.current, filtersRef.current, valueOf, (f, v) => {
        const c = byField.get(f);
        return (c?.filterLabel ?? defaultFilterLabel(c?.format))(v);
      })(field, search),
    [valueOf, byField],
  );
  const onColumnFilter = useCallback((field: string, f: ColumnFilter | null) => {
    setRaw((prev) => {
      const next = { ...prev };
      if (f) next[field] = f;
      else delete next[field];
      return next;
    });
  }, []);
  const clear = useCallback(() => setRaw({}), []);
  const names = Object.keys(filters).map((f) => byField.get(f)?.title ?? f);
  return {
    columns: cols,
    rows: shown,
    total: rows.length,
    filters,
    active: names.length > 0,
    /** Tên các cột đang lọc (dòng "Lọc theo cột: …") */
    names,
    clear,
    /** Truyền vào `DataGrid`: `<DataGrid {...local.grid} />` */
    grid: { columnFilters: filters, onColumnFilter, loadValues },
  };
}
