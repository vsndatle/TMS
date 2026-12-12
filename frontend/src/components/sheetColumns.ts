import { matchCatalog, type Catalog } from '../lib/catalogs';
import type { GroupedOption } from '../lib/options';
import { sheetSelect, type CellOpts, type SheetColumn } from './SheetGrid';

/** Trường của dòng giữ Id danh mục (number | null) */
type IdKey<T> = { [K in keyof T]: T[K] extends number | null ? K : never }[keyof T] & string;

/**
 * Cột chọn danh mục theo Id trong lưới nhập (nơi đi, khách hàng, loại chi phí...), như cột lookup của MES: bấm một lần là mở danh sách
 * (ô có mũi tên xuống), gõ không dấu để tìm theo tên hoặc mã, Enter chọn kết quả đầu. Dán từ Excel, kéo điền theo tên hoặc mã; chép ra tên
 */
export function sheetCatalog<T extends object>(key: IdKey<T>, title: string, catalog: Catalog, o: CellOpts<T> = {}): SheetColumn<T> {
  const idOf = (r: T) => (r[key] as number | null) ?? null;
  return sheetSelect<T>(
    title,
    {
      options: (r) => catalog.rowOptions(idOf(r)),
      get: (r) => (idOf(r) ? String(idOf(r)) : null),
      set: (r, v) => ({ ...r, [key]: v ? Number(v) : null }),
      // Mục không còn trong danh mục tải về (đã xóa): vẫn hiện tên đã biết, không để ô trống
      fallback: (r) => (idOf(r) ? catalog.name(idOf(r)) : null),
      match: matchCatalog,
      searchByValue: false,
      openOnClick: true,
      nothingFoundMessage: 'Không có dữ liệu khớp. Gõ một phần tên hoặc mã, không cần dấu.',
      emptyMessage: catalog.loading ? 'Đang tải…' : 'Chưa có dữ liệu',
    },
    { minWidth: 160, ...o },
  );
}

/** Cột chọn trong danh sách cố định (mức độ ưu tiên...): giá trị số lưu ở dòng, lựa chọn có giá trị là chuỗi số */
export function sheetFixed<T extends object>(key: IdKey<T>, title: string, options: GroupedOption[], o: CellOpts<T> = {}): SheetColumn<T> {
  const valueOf = (r: T) => (r[key] as number | null) ?? null;
  return sheetSelect<T>(
    title,
    {
      options: () => options,
      get: (r) => (valueOf(r) ? String(valueOf(r)) : null),
      set: (r, v) => ({ ...r, [key]: v ? Number(v) : null }),
      match: (list, text) => {
        const t = text.trim().toLowerCase();
        return list.find((x) => x.label.toLowerCase() === t);
      },
      searchByValue: false,
      openOnClick: true,
    },
    { minWidth: 120, ...o },
  );
}
