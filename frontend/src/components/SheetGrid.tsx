import { ActionIcon, Autocomplete, Button, Select, Text, Tooltip, type ComboboxItem, type ComboboxParsedItem, type OptionsFilter } from '@mantine/core';
import { useDebouncedValue, useElementSize } from '@mantine/hooks';
import { IconArrowAutofitWidth, IconChevronDown, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  checkboxColumn,
  createAddRowsComponent,
  createContextMenuComponent,
  createTextColumn,
  DynamicDataSheetGrid,
  keyColumn,
  type AddRowsComponentProps,
  type CellProps,
  type Column,
  type ContextMenuComponentProps,
  type ContextMenuItem,
  type DataSheetGridRef,
} from 'react-datasheet-grid';
import 'react-datasheet-grid/dist/style.css';
import { localValuesLoader, passesColumnFilters, type ColumnFilter, type ColumnFilters, type FilterValue, type LoadValues } from '../lib/columnFilter';
import { clampW, MAX_W, MIN_W, readWidths, writeWidths, type Widths } from '../lib/columnWidths';
import { fmtDate, fmtNum, fold, parseDmy } from '../lib/format';
import { useLeaveGuard } from '../lib/leaveGuard';
import type { GroupedOption } from '../lib/options';
import { ColumnFreezeContext, FROZEN_MIN_REST, leadingUngrouped, useColumnFreeze, withNarrowNotes, type ColumnFreeze } from '../lib/frozenColumns';
import { toastWarn } from '../lib/notify';
import { ColumnFilterButton, ColumnFreezeButton } from './ColumnFilter';
import { TreeSelect } from './TreeSelect';

// Lưới nhập liệu kiểu bảng tính (react-datasheet-grid), chép từ MES (frontend/src/components/SheetGrid.tsx) để nhập liệu giống MES:
// chọn vùng bằng chuột hoặc Shift + mũi tên, Ctrl+C / Ctrl+V với Excel, kéo góc ô để điền xuống, chuột phải để chèn, nhân bản,
// xóa dòng; ô chọn gõ để tìm không dấu; độ rộng cột tự vừa chữ, kéo được, lưu theo người xem. Số "task", "review" trong chú thích là của MES.
// Khác MES: ô số có phần lẻ đọc dấu chấm nhóm nghìn kiểu Việt (parseViNumber), như ô số cũ của TMS.

// any: dữ liệu riêng của cột (columnData) và kiểu giá trị dán khác nhau theo loại cột
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SheetColumn<T> = Partial<Column<T, any, any>> & {
  /** Tiêu đề nhóm ở tầng trên: các cột kề nhau cùng nhóm có chung một ô (ví dụ bước chuẩn bị › KH, TH) */
  group?: string;
  /** Khóa của nhóm khi hai nhóm kề nhau có thể trùng tên (ví dụ Id bước); mặc định là tên nhóm */
  groupKey?: string;
  /** Nút lọc theo cột do màn dựng (lọc ở máy chủ), thay cho nút lọc tại máy của lưới `filterable` */
  headFilter?: HeadFilter;
  /** Lưới `filterable`: giá trị để lọc thay cho giá trị của ô (ví dụ mã trạng thái thay cho nhãn) */
  filterValue?: (row: T) => FilterValue;
  /** Chữ hiện của một giá trị trong popup lọc tại máy (ngày dd/mm/yyyy, số có dấu chấm nghìn) */
  filterLabel?: (v: Exclude<FilterValue, null>) => string;
  /** `false`: cột không có nút lọc tại máy (cột giá, cột nhạy cảm, quyết định 11.2) */
  filter?: false;
  /** Bề rộng cộng thêm khi đo vừa chữ (mũi tên của ô chọn bấm một lần là mở) */
  fitExtra?: number;
  /** Chữ của ô ở khung cột đứng yên (prop `frozen`); mặc định là chữ chép ra */
  show?: (row: T) => ReactNode;
  /** Ô số: ở khung cột đứng yên canh phải như ô của lưới */
  align?: 'right';
};
/** Nút lọc theo cột do màn dựng sẵn (ColumnFilterButton); `active`: cột đang lọc (vạch dưới tiêu đề như lưới xem) */
export interface HeadFilter {
  node: ReactNode;
  active: boolean;
}
type Size = { minWidth?: number; basis?: number; grow?: number; maxWidth?: number };
export interface CellOpts<T> extends Size {
  /** Ô bắt buộc tô vàng như ô nhập của form */
  required?: boolean;
  /** Ô không sửa được theo dòng (tô xám, dán và xóa bỏ qua) */
  disabled?: boolean | ((row: T) => boolean);
  /** Ô có giá trị sai (tô đỏ), ví dụ số lượng vượt số còn lại */
  error?: (row: T) => boolean;
  /** Class thêm cho ô theo dòng (ví dụ ô vừa đổi chưa lưu, ô làm trễ hạn) */
  className?: (row: T) => string | undefined;
  group?: string;
  groupKey?: string;
  /** Không có nút lọc tại máy (cột giá, cột nhạy cảm) */
  filter?: false;
}

/**
 * Số nguyên gõ hoặc dán từ Excel tiếng Việt lẫn tiếng Anh: "1.234", "1,234", "1 234", "1.234,00" đều là 1234.
 * Số âm, số lẻ, chữ: null (ô trống) để người nhập thấy ngay ô chưa hợp lệ.
 */
export function parseQty(text: string): number | null {
  // \s của JavaScript gồm cả dấu cách không ngắt (Excel dùng để nhóm nghìn)
  let s = text.replace(/\s/g, '');
  const grouped = /^\d{1,3}([.,]\d{3})+$/;
  const zeroDecimals = /^(.*\d)[.,]0{1,2}$/.exec(s);
  if (zeroDecimals && !grouped.test(s)) s = zeroDecimals[1];
  const n = /^\d+$/.test(s) ? Number(s) : grouped.test(s) ? Number(s.replace(/[.,]/g, '')) : NaN;
  return Number.isSafeInteger(n) ? n : null;
}

/** Ngày gõ hoặc dán: dd/mm/yyyy (cả d/m/yyyy, dấu "-" hay "."), dd/mm (năm nay) hoặc yyyy-mm-dd. Sai: null. */
export function parseSheetDate(text: string): string | null {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return parseDmy(`${iso[3]}/${iso[2]}/${iso[1]}`);
  const short = /^(\d{1,2})[/.-](\d{1,2})$/.exec(s);
  if (short) return parseDmy(`${short[1]}/${short[2]}/${new Date().getFullYear()}`);
  return parseDmy(s);
}

/**
 * Số có phần lẻ gõ hoặc dán. Một dấu, chấm hay phẩy, là dấu thập phân ("9,22", "9.22", "1.234" là 1,234): Excel định dạng General
 * không bao giờ hiện nhóm nghìn, nên số dán từ Excel tiếng Anh hay tiếng Việt đều đọc đúng (review 5.69 H2). Có cả hai dấu thì dấu
 * đứng sau là dấu thập phân ("1.234,5", "1,234.5"); nhiều dấu cùng loại là nhóm nghìn. "85%" là 85 như máy chủ đọc file Excel (hiệu
 * suất > 1 máy chủ hiểu là phần trăm). Làm tròn tới `decimals` chữ số lẻ. Số âm, chữ: null (ô trống).
 */
export function parseDecimal(text: string, decimals: number): number | null {
  let s = text.replace(/\s/g, '').replace(/%$/, '');
  if (!s) return null;
  const dot = s.lastIndexOf('.');
  const comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    const decimal = dot > comma ? '.' : ',';
    s = s.split(decimal === '.' ? ',' : '.').join('').replace(decimal, '.');
  } else if (dot >= 0 || comma >= 0) {
    const sep = dot >= 0 ? '.' : ',';
    const parts = s.split(sep);
    if (parts.length > 2) {
      if (!/^\d{1,3}$/.test(parts[0]) || parts.slice(1).some((p) => !/^\d{3}$/.test(p))) return null;
      s = parts.join('');
    } else s = s.replace(sep, '.');
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  const f = 10 ** decimals;
  const rounded = Math.round((n + Number.EPSILON) * f) / f;
  return Number.isFinite(rounded) ? rounded : null;
}

/**
 * Số gõ hoặc dán ở TMS: dấu chấm nhóm nghìn như số TMS hiện ra ("1.250" là 1250, "1.500.000" là 1500000, "1.250,5" là 1250,5); còn lại
 * đọc như `parseDecimal` của MES ("1250,5", "1250.5", "0,75" là số lẻ). Khác MES vì ô số cũ của TMS (NumberInput) và mọi số trên màn đều
 * dùng dấu chấm nhóm nghìn: người nhập đã quen gõ "1.250" là một nghìn hai trăm năm mươi kg, đồng.
 */
export function parseViNumber(text: string, decimals: number): number | null {
  const s = text.replace(/\s/g, '');
  // Chữ số đầu khác 0: "0.250" vẫn là 0,25
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return parseDecimal(s, decimals);
}

const decimalFormats = new Map<number, Intl.NumberFormat>();
function decimalFormat(decimals: number) {
  let f = decimalFormats.get(decimals);
  if (!f) decimalFormats.set(decimals, (f = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: decimals })));
  return f;
}
const decimalCells = new Map<number, ReturnType<typeof createTextColumn<number | null>>>();
/** Ô số có phần lẻ: hiện kiểu Việt (1.234,5), sửa và chép ra không nhóm nghìn, dấu phẩy thập phân để dán lại vào lưới khớp */
function decimalCell(decimals: number) {
  let cell = decimalCells.get(decimals);
  if (cell) return cell;
  const shown = decimalFormat(decimals);
  const plain = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));
  cell = createTextColumn<number | null>({
    alignRight: true,
    deletedValue: null,
    parseUserInput: (v) => parseViNumber(v, decimals),
    parsePastedValue: (v) => parseViNumber(v, decimals),
    formatBlurredInput: (v) => (v == null ? '' : shown.format(v)),
    formatInputOnFocus: plain,
    formatForCopy: plain,
  });
  decimalCells.set(decimals, cell);
  return cell;
}

const numberCell = createTextColumn<number | null>({
  alignRight: true,
  deletedValue: null,
  parseUserInput: parseQty,
  parsePastedValue: parseQty,
  formatBlurredInput: (v) => (v == null ? '' : fmtNum(v)),
  formatInputOnFocus: (v) => (v == null ? '' : String(v)),
  // Chép ra số trơn để Excel ở máy nào cũng hiểu đúng
  formatForCopy: (v) => (v == null ? '' : String(v)),
});
const textCell = createTextColumn<string>({
  deletedValue: '',
  parseUserInput: (v) => v,
  parsePastedValue: (v) => v.replace(/[\n\r]+/g, ' ').trim(),
  formatBlurredInput: (v) => v ?? '',
  formatInputOnFocus: (v) => v ?? '',
  formatForCopy: (v) => v ?? '',
});
// Ngày chỉ ghi vào dòng khi Enter, Tab hoặc rời ô (Esc là bỏ): chữ gõ dở như "20/10" không bị hiểu thành ngày giữa chừng,
// và mỗi phím gõ không làm cả màn tính lại. Ô số, ô chữ vẫn ghi theo từng phím (tổng, số còn lại cập nhật khi đang gõ)
const dateCell = createTextColumn<string | null>({
  placeholder: 'dd/mm/yyyy',
  continuousUpdates: false,
  deletedValue: null,
  parseUserInput: parseSheetDate,
  parsePastedValue: parseSheetDate,
  formatBlurredInput: (v) => fmtDate(v),
  formatInputOnFocus: (v) => fmtDate(v),
  formatForCopy: (v) => fmtDate(v),
});

/**
 * Giờ trong ngày "HH:mm" từ chữ gõ, dán: "7:30", "07.30", "7h30", "7h", "730", "1710". Không đọc được thì trả nguyên chữ (đã bỏ
 * khoảng trắng) để ô tô đỏ và màn chặn lưu, thay vì lặng lẽ xóa ô; rỗng là null.
 */
export function parseTime(text: string): string | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  const m = /^(\d{1,2})(?:[:.h](\d{1,2})?)?$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m) return s;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return s;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// Giờ ghi khi Enter, Tab hoặc rời ô như ô ngày: "7" gõ dở không thành 07:00 giữa chừng
const timeCell = createTextColumn<string | null>({
  placeholder: 'hh:mm',
  continuousUpdates: false,
  deletedValue: null,
  parseUserInput: parseTime,
  parsePastedValue: parseTime,
  formatBlurredInput: (v) => v ?? '',
  formatInputOnFocus: (v) => v ?? '',
  formatForCopy: (v) => v ?? '',
});

/**
 * Thêm tiêu đề, cỡ cột, tô ô bắt buộc/sai và khóa ô theo dòng. Khi dán quá cuối lưới, thư viện hỏi "ô có bị khóa không"
 * với dòng chưa tồn tại (rowData undefined): dòng mới tạo khi dán thì không khóa.
 */
function decorate<T>(column: SheetColumn<T>, title: string, o: CellOpts<T>): SheetColumn<T> {
  const { required, disabled, error, className, group, groupKey, filter, minWidth, basis, grow, maxWidth } = o;
  const isDisabled = (row: T | undefined) => (row == null ? false : typeof disabled === 'function' ? disabled(row) : !!disabled);
  const stateClass = (row: T) => (error?.(row) ? 'sheet-error' : required && !isDisabled(row) ? 'sheet-required' : undefined);
  return {
    ...column,
    // Dấu * ở tiêu đề: ô bắt buộc không chỉ nhận ra bằng nền vàng
    title: required ? `${title} *` : title,
    group,
    groupKey,
    filter,
    minWidth: minWidth ?? 90,
    basis: basis ?? minWidth ?? 90,
    grow: grow ?? 1,
    maxWidth,
    disabled: typeof disabled === 'function' ? ({ rowData }) => isDisabled(rowData) : !!disabled,
    cellClassName: ({ rowData }) => {
      const row = rowData as T | undefined;
      if (row == null) return undefined;
      return [stateClass(row), className?.(row)].filter(Boolean).join(' ') || undefined;
    },
  };
}

type Key<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T] & string;
// any: cột của thư viện có kiểu giá trị ô riêng (số, chữ, ngày); keyColumn gắn cột đó vào một trường của dòng
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const byKey = <T extends object>(key: keyof T & string, column: SheetColumn<any>) => keyColumn<T>(key, column) as SheetColumn<T>;

const numLabel = (v: Exclude<FilterValue, null>) => (typeof v === 'number' ? fmtNum(v) : v);

/** Cột số nguyên (số lượng, năng suất…) */
export const sheetNumber = <T extends object>(key: Key<T, number | null>, title: string, o: CellOpts<T> = {}): SheetColumn<T> => ({
  ...decorate<T>(byKey<T>(key, numberCell), title, { minWidth: 100, ...o }),
  show: (r) => fmtNum(r[key]),
  filterLabel: numLabel,
  align: 'right',
});

/** Cột số có phần lẻ (SMV, hệ số…), làm tròn tới `decimals` chữ số lẻ */
export const sheetDecimal = <T extends object>(key: Key<T, number | null>, title: string, o: CellOpts<T> & { decimals: number }): SheetColumn<T> => ({
  ...decorate<T>(byKey<T>(key, decimalCell(o.decimals)), title, { minWidth: 100, ...o }),
  show: (r) => {
    const v = r[key] as number | null;
    return v == null ? '' : decimalFormat(o.decimals).format(v);
  },
  filterLabel: (v) => (typeof v === 'number' ? decimalFormat(o.decimals).format(v) : v),
  align: 'right',
});

const TRUTHY = new Set(['x', '✓', 'có', 'co', '1', 'true', 'yes']);
/**
 * Cột ô tích (đúng/sai): bấm vào ô hoặc Space để đổi. Chép ra "x" hoặc trống; dán chỉ "x", "có", "1", "true", "yes" là tích (ô của thư
 * viện coi mọi chữ lạ là tích, dán "không" từ Excel sẽ thành tích).
 */
export const sheetCheckbox = <T extends object>(key: Key<T, boolean>, title: string, o: CellOpts<T> = {}): SheetColumn<T> => ({
  ...decorate<T>(
    byKey<T>(key, { ...checkboxColumn, copyValue: ({ rowData }) => (rowData ? 'x' : ''), pasteValue: ({ value }) => TRUTHY.has(value.trim().toLowerCase()) }),
    title,
    { minWidth: 90, ...o },
  ),
  show: (r) => (r[key] ? '✓' : ''),
});

/** Cột chữ (màu, cỡ…) */
export const sheetText = <T extends object>(key: Key<T, string>, title: string, o: CellOpts<T> = {}) =>
  decorate<T>(byKey<T>(key, textCell), title, { minWidth: 120, ...o });

/** Cột giờ trong ngày (lưu "HH:mm"; chữ không đọc được giữ nguyên để màn tô đỏ) */
export const sheetTime = <T extends object>(key: Key<T, string | null>, title: string, o: CellOpts<T> = {}) =>
  decorate<T>(byKey<T>(key, timeCell), title, { minWidth: 80, ...o });

/** Cột ngày (lưu YYYY-MM-DD, hiện và gõ dd/mm/yyyy) */
export const sheetDate = <T extends object>(key: Key<T, string | null>, title: string, o: CellOpts<T> = {}): SheetColumn<T> => ({
  ...decorate<T>(byKey<T>(key, dateCell), title, { minWidth: 120, ...o }),
  filterLabel: (v) => fmtDate(String(v)),
});

function ReadonlyCell<T>({ rowData, columnData }: CellProps<T, (row: T) => ReactNode>) {
  return <span className="sheet-text">{columnData(rowData)}</span>;
}

/** Cột chỉ xem hoặc tự tính (tô xám, chép được, không dán vào được) */
export function sheetReadonly<T>(
  title: string,
  render: (row: T) => ReactNode,
  copy: (row: T) => string | number | null,
  o: Size & {
    align?: 'right';
    group?: string;
    groupKey?: string;
    className?: (row: T) => string | undefined;
    headFilter?: HeadFilter;
    /** Lọc tại máy: giá trị, chữ hiện của giá trị (mặc định chữ chép ra); `false`: không lọc */
    filterValue?: (row: T) => FilterValue;
    filterLabel?: (v: Exclude<FilterValue, null>) => string;
    filter?: false;
  } = {},
): SheetColumn<T> {
  return {
    title,
    group: o.group,
    groupKey: o.groupKey,
    headFilter: o.headFilter,
    filterValue: o.filterValue,
    filterLabel: o.filterLabel,
    filter: o.filter,
    show: render,
    align: o.align,
    component: ReadonlyCell as SheetColumn<T>['component'],
    columnData: render,
    disabled: true,
    minWidth: o.minWidth ?? 90,
    basis: o.basis ?? o.minWidth ?? 90,
    grow: o.grow ?? 1,
    maxWidth: o.maxWidth,
    cellClassName: o.align === 'right' || o.className
      ? ({ rowData }) => [o.align === 'right' ? 'sheet-right' : undefined, rowData == null ? undefined : o.className?.(rowData as T)].filter(Boolean).join(' ') || undefined
      : undefined,
    copyValue: ({ rowData }) => copy(rowData),
    pasteValue: ({ rowData }) => rowData,
    deleteValue: ({ rowData }) => rowData,
    isCellEmpty: () => false,
  };
}

/** groups: nhóm trong danh sách mở ra (ví dụ xưởng của chuyền), thu gọn được; dán và tìm vẫn theo mã, tên của lựa chọn */
export type SheetOption = GroupedOption;
interface SelectData<T> {
  options: (row: T) => SheetOption[];
  get: (row: T) => string | null;
  set: (row: T, value: string | null) => T;
  /** Đơn vị đếm cạnh tên nhóm, ví dụ "chuyền" */
  unit?: string;
  nothingFoundMessage?: string;
  emptyMessage?: string;
  /** Chữ của ô chưa chọn giá trị nào (ví dụ tên máy của dòng không có máy trong danh mục) */
  fallback?: (row: T) => string | null;
  /** Bấm một lần vào ô là mở danh sách (mặc định bấm đúp hoặc Enter), ô có mũi tên xuống */
  openOnClick?: boolean;
  /**
   * Cách khớp chữ dán vào (cả kéo góc ô để điền) thay cách mặc định (mã, nhãn, đuôi mã). Dùng khi giá trị là Id nội bộ hoặc mã
   * hiện ra không duy nhất (MMTB): không khớp đúng một lựa chọn thì trả undefined, ô giữ nguyên
   */
  match?: (options: SheetOption[], text: string) => SheetOption | undefined;
  /** Tìm cả theo giá trị (mã); `false` khi giá trị là Id nội bộ (TMS: danh mục chọn theo Id) */
  searchByValue?: boolean;
}

/**
 * Gửi một phím cho lưới như người dùng bấm: thư viện không có hàm mở sửa ô hay dời ô, chỉ nghe phím trên cả trang. Ô bị khóa thì
 * thư viện bỏ qua. Dựa vào cách nghe phím của react-datasheet-grid 4.11.6 (ghim phiên bản, ADR 0008): nâng thư viện thì kiểm lại
 * bấm một lần vào ô MMTB, Tab ở ô Nhân sự may CĐ của Bảng quy trình may
 */
const sendGridKey = (key: 'Enter' | 'Tab', shiftKey = false) => document.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
/** Cho ô đang chọn vào chế độ sửa như khi bấm Enter */
const startEditing = () => sendGridKey('Enter');

function SelectCell<T>({ rowData, setRowData, active, focus, stopEditing, columnData }: CellProps<T, SelectData<T> & { title: string }>) {
  const options = columnData.options(rowData);
  const value = columnData.get(rowData);
  if (!focus) {
    const text = options.find((o) => o.value === value)?.label ?? value ?? columnData.fallback?.(rowData) ?? '';
    if (!columnData.openOnClick) return <span className="sheet-text">{text}</span>;
    // Lần bấm đầu thư viện đã chọn ô (mousedown) trước khi tới click; Shift, Ctrl + bấm là chọn vùng, không mở
    return (
      <div className="sheet-open" onClick={(e) => active && !e.shiftKey && !e.ctrlKey && !e.metaKey && startEditing()}>
        <span className="sheet-text">{text}</span>
        <IconChevronDown size={14} className="sheet-open-icon" aria-hidden />
      </div>
    );
  }
  // Gõ để lọc rồi Enter là chọn kết quả đầu, không phải dùng mũi tên. Lưới nghe phím trên cả trang: Enter chọn xong lọt ra thì ô vừa thôi
  // sửa lại mở ra (như ô chọn tìm trên máy chủ), Esc đóng danh sách lọt ra thì lưới bỏ luôn ô đang chọn (dán tiếp không được). Ô thôi sửa
  // khi danh sách đóng (onDropdownClose). Khung bọc không chiếm chỗ (display: contents)
  return (
    <div
      className="sheet-select-keys"
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.stopPropagation();
        // Không tới khung lưới nữa (stopFormSubmit): Enter không được gửi form chứa lưới
        if (e.key === 'Enter') e.preventDefault();
      }}
    >
      <TreeSelect
        className="sheet-select"
        variant="unstyled"
        size="xs"
        aria-label={columnData.title}
        options={options}
        value={value}
        unit={columnData.unit}
        searchByValue={columnData.searchByValue}
        nothingFoundMessage={columnData.nothingFoundMessage}
        emptyMessage={columnData.emptyMessage}
        autoFocus
        defaultDropdownOpened
        // Chọn xong thì danh sách đóng (onDropdownClose) và ô thôi sửa; giá trị mới đã vào lưới trước đó
        onChange={(v) => setRowData(columnData.set(rowData, v))}
        onDropdownClose={() => stopEditing({ nextRow: false })}
      />
    </div>
  );
}

/** Tìm lựa chọn khớp chữ dán vào: theo mã, theo nhãn, hoặc theo đuôi mã (dán "L03" vào chuyền "A01-L03") */
function matchOption(options: SheetOption[], text: string): SheetOption | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return undefined;
  return (
    options.find((o) => o.value.toLowerCase() === t) ??
    options.find((o) => o.label.toLowerCase() === t) ??
    options.find((o) => o.value.toLowerCase().endsWith(`-${t}`) || o.label.toLowerCase().startsWith(`${t} (`))
  );
}

/** Cột chọn từ danh sách (chuyền…): Enter hoặc đúp chuột để mở danh sách, gõ để tìm; dán theo mã hoặc tên */
export function sheetSelect<T>(title: string, data: SelectData<T>, o: CellOpts<T> = {}): SheetColumn<T> {
  const column = decorate<T>(
    {
      component: SelectCell as SheetColumn<T>['component'],
      columnData: { ...data, title },
      // Danh sách nằm ngoài lưới (portal): lưới không được tự xử lý phím hay bỏ chọn ô khi bấm vào danh sách
      disableKeys: true,
      keepFocus: true,
      copyValue: ({ rowData }) => {
        const v = data.get(rowData);
        return data.options(rowData).find((x) => x.value === v)?.label ?? v ?? data.fallback?.(rowData) ?? null;
      },
      // Không khớp lựa chọn nào thì giữ nguyên ô, không xóa mất giá trị đang có
      pasteValue: ({ rowData, value }) => {
        const hit = (data.match ?? matchOption)(data.options(rowData), String(value));
        return hit ? data.set(rowData, hit.value) : rowData;
      },
      deleteValue: ({ rowData }) => data.set(rowData, null),
      isCellEmpty: ({ rowData }) => !data.get(rowData),
    },
    title,
    { minWidth: 150, ...o },
  );
  // Mũi tên xuống của ô bấm một lần là mở (.sheet-open-icon 14px, lề 6px)
  return data.openOnClick ? { ...column, fitExtra: 20 } : column;
}

interface SearchSelectData<T> {
  /** Chữ của ô khi không sửa, chữ chép ra (ví dụ mã nhân viên) */
  text: (row: T) => string;
  /** Giá trị đang chọn (khóa của lựa chọn), null: chưa chọn */
  get: (row: T) => string | null;
  /** Nhãn của giá trị đang chọn trong danh sách (giá trị đang chọn luôn có trong danh sách) */
  label: (row: T) => string;
  /** Chọn một lựa chọn trong danh sách, null: xóa ô */
  set: (row: T, option: SheetOption | null) => T;
  /** Dán hoặc chép chữ vào ô: màn ghi chữ đó (ví dụ mã) rồi tự tra sau */
  paste: (row: T, text: string) => T;
  /** Tìm trên máy chủ theo chữ gõ (trống: danh sách mặc định) */
  search: (text: string) => Promise<SheetOption[]>;
  /** Khóa cache của lần tìm, thêm chữ gõ ở cuối */
  queryKey: readonly unknown[];
  placeholder?: string;
  nothingFoundMessage?: string;
}

function SearchSelectCell<T>({ rowData, setRowData, focus, stopEditing, columnData }: CellProps<T, SearchSelectData<T> & { title: string }>) {
  const [term, setTerm] = useState('');
  // Đã dùng mũi tên đánh dấu một lựa chọn từ lần gõ cuối: Enter để Select chọn lựa chọn đó. Không dựa vào aria-activedescendant: thuộc
  // tính còn nguyên sau khi gõ tiếp dù Select đã bỏ đánh dấu, Enter thành không làm gì (review 5.50 lượt 2 N3)
  const navigated = useRef(false);
  const [debounced] = useDebouncedValue(term.trim(), 300);
  const value = columnData.get(rowData);
  const label = value ? columnData.label(rowData) : '';
  // Ô vừa mở có chữ tìm bằng nhãn của giá trị đang chọn: chưa phải chữ gõ
  const q = debounced === label ? '' : debounced;
  const found = useQuery({ queryKey: [...columnData.queryKey, q], queryFn: () => columnData.search(q), enabled: focus, staleTime: 60_000 });
  // Lựa chọn của giá trị đang chọn luôn mang nhãn `label`: kết quả tìm có nhãn khác (kèm bộ phận) thì Select đặt lại chữ tìm mỗi lần
  // danh sách đổi, ô nhảy qua lại giữa hai nhãn và xóa chữ đang gõ (review 5.50 M2)
  const options = useMemo(() => {
    const list = (found.data ?? []).map((o) => (o.value === value ? { ...o, label } : o));
    return value && !list.some((o) => o.value === value) ? [{ value, label }, ...list] : list;
  }, [found.data, value, label]);
  if (!focus) return <span className="sheet-text">{columnData.text(rowData)}</span>;
  const typed = term.trim();
  // Kết quả tìm đang có là của đúng chữ đang gõ: hết thời gian chờ và không còn đang tìm
  const settled = !found.isFetching && debounced === typed;
  /**
   * Chữ gõ chưa chọn bằng mũi tên: kết quả tìm có nhãn bắt đầu đúng chữ gõ (gõ đủ mã); Enter mà kết quả đã là của chữ đang gõ thì lấy kết
   * quả đầu; còn lại ghi chữ gõ như khi dán (màn tự tra đúng mã sau). Không lấy kết quả của chữ cũ (gõ rồi Enter ngay khi danh sách chưa
   * về), không lấy lựa chọn chèn thêm của người đang chọn (review 5.50 lượt 2 N1); rời ô không tự chọn kết quả đầu (N2)
   */
  const commitTyped = (mode: 'enter' | 'blur') => {
    if (!typed || typed === label) return;
    const t = typed.toLowerCase();
    // Chọn xong thì chữ tìm là nhãn của lựa chọn vừa chọn: không phải chữ gõ
    const exact = options.find((o) => o.label.toLowerCase() === t);
    if (exact) {
      if (exact.value !== value) setRowData(columnData.set(rowData, exact));
      return;
    }
    const results = found.data ?? [];
    const hit = results.find((o) => o.label.toLowerCase().startsWith(`${t} `)) ?? (mode === 'enter' && settled ? results[0] : undefined);
    if (hit?.value === value) return;
    setRowData(hit ? columnData.set(rowData, hit) : columnData.paste(rowData, typed));
  };
  return (
    <Select
      className="sheet-select"
      variant="unstyled"
      size="xs"
      aria-label={columnData.title}
      placeholder={columnData.placeholder}
      searchable
      autoFocus
      defaultDropdownOpened
      // Bấm lại người đang chọn không xóa ô (xóa bằng phím Delete như mọi ô)
      allowDeselect={false}
      data={options.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      searchValue={term}
      onSearchChange={(text) => {
        navigated.current = false;
        setTerm(text);
      }}
      // Máy chủ đã tìm theo chữ gõ (không dấu, mã hoặc tên): không lọc lại ở trình duyệt
      filter={({ options: all }) => all}
      nothingFoundMessage={found.isFetching ? 'Đang tìm…' : columnData.nothingFoundMessage}
      maxDropdownHeight={260}
      comboboxProps={{ withinPortal: true }}
      // Danh sách về sau khi gõ nên Select chưa đánh dấu lựa chọn nào: Enter mà chưa dùng mũi tên thì tự chọn theo chữ gõ
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') navigated.current = true;
        if (e.key !== 'Enter') return;
        // Lưới nghe phím trên cả trang: Enter lọt ra thì ô vừa thôi sửa lại mở ra
        e.stopPropagation();
        if (navigated.current) return;
        e.preventDefault();
        commitTyped('enter');
        stopEditing({ nextRow: false });
      }}
      onBlur={() => commitTyped('blur')}
      onChange={(v) => setRowData(columnData.set(rowData, v ? (options.find((o) => o.value === v) ?? null) : null))}
      onDropdownClose={() => stopEditing({ nextRow: false })}
    />
  );
}

/** Một nhóm gợi ý của ô chữ có gợi ý: tên nhóm, các lựa chọn (giá trị là chữ ghi vào ô; `meta` hiện mờ bên phải; `search` thêm chữ để tìm, ví dụ mã) */
export interface SuggestGroup {
  group: string;
  items: { value: string; meta?: string; search?: string }[];
}

interface SuggestData<T> {
  /** Khóa cột (độ rộng đã kéo, lọc): như cột `keyColumn` theo trường, ví dụ 'sewingEmployee' (review 5.184 L2) */
  id?: string;
  get: (row: T) => string;
  set: (row: T, value: string) => T;
  /** Gợi ý của dòng (theo cụm của dòng…); rỗng thì ô như ô chữ */
  options: (row: T) => SuggestGroup[];
  maxLength?: number;
  placeholder?: string;
  /** Số lựa chọn tối đa một lần mở (gõ thêm để thu hẹp) */
  limit?: number;
}

/**
 * Phiên bản gợi ý của các cột `sheetSuggest` (ví dụ dữ liệu gợi ý vừa tải về): đổi giá trị thì ô đang mở tính lại danh sách mà không phải dựng
 * lại cột (dựng lại cột làm lưới đo lại độ rộng giữa lúc gõ, review 5.86 M4; review 5.184 lượt 2 N1). Màn bọc lưới bằng Provider
 */
export const SheetSuggestVersion = createContext<unknown>(null);

// Khóa tìm (chữ, chữ thêm như mã; bỏ dấu) nhớ theo lựa chọn: lựa chọn giữ tham chiếu giữa các lần tính (phần ma trận của Bảng quy trình) thì
// không bỏ dấu lại mỗi phím gõ (review 5.184 L5)
const suggestKeys = new WeakMap<SuggestGroup['items'][number], string>();
function suggestKey(it: SuggestGroup['items'][number]): string {
  let k = suggestKeys.get(it);
  if (k === undefined) {
    k = fold(`${it.value} ${it.search ?? ''}`);
    suggestKeys.set(it, k);
  }
  return k;
}

/** Ô chữ có gợi ý khi đang sửa: hook ở thành phần riêng vì ô không sửa thì trả chữ ngay */
function SuggestCell<T>(props: CellProps<T, SuggestData<T> & { title: string }>) {
  if (!props.focus) return <span className="sheet-text">{props.columnData.get(props.rowData)}</span>;
  return <SuggestEditor {...props} />;
}

function SuggestEditor<T>({ rowData, setRowData, stopEditing, columnData }: CellProps<T, SuggestData<T> & { title: string }>) {
  const version = useContext(SheetSuggestVersion);
  // version: gợi ý đổi (cột đọc qua hàm options) mà cột giữ nguyên
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const latest = useMemo(() => columnData.options(rowData), [columnData, rowData, version]);
  // Đang dùng mũi tên trong danh sách thì giữ danh sách đang thấy: gợi ý về giữa chừng thì Mantine giữ số thứ tự đánh dấu cũ trên danh sách mới,
  // Enter chọn nhầm người (review 5.184 lượt 2 N2); gõ chữ thì dùng lại danh sách mới
  const [held, setHeld] = useState<SuggestGroup[] | null>(null);
  const groups = held ?? latest;
  // Giá trị trùng giữa nhóm chỉ giữ lần đầu (Autocomplete cần giá trị duy nhất)
  const { data, keys, metas } = useMemo(() => {
    const seen = new Set<string>();
    const keyMap = new Map<string, string>();
    const metaMap = new Map<string, string>();
    const out = groups
      .map((g) => ({
        group: g.group,
        items: g.items.flatMap((it) => {
          if (seen.has(it.value)) return [];
          seen.add(it.value);
          keyMap.set(it.value, suggestKey(it));
          if (it.meta) metaMap.set(it.value, it.meta);
          return [it.value];
        }),
      }))
      .filter((g) => g.items.length);
    return { data: out, keys: keyMap, metas: metaMap };
  }, [groups]);
  // Ô mở ra với chữ đang có: hiện đủ gợi ý (để đổi người), lọc khi đã gõ
  const [typed, setTyped] = useState(false);
  // Mantine chỉ cắt theo `limit` trong bộ lọc mặc định: bộ lọc riêng tự cắt (như ô Tên nhân công của Sơ đồ chuyền)
  const filter = useCallback<OptionsFilter>(
    ({ options, search, limit }) => {
      const q = typed ? fold(search.trim()) : '';
      const hit = (o: ComboboxItem) => !q || !!keys.get(o.value)?.includes(q);
      const out: ComboboxParsedItem[] = [];
      let left = limit;
      for (const o of options) {
        if (left <= 0) break;
        if ('group' in o) {
          const items: ComboboxItem[] = [];
          for (const it of o.items) {
            if (left <= 0) break;
            if (hit(it)) {
              items.push(it);
              left--;
            }
          }
          if (items.length) out.push({ ...o, items });
        } else if (hit(o)) {
          out.push(o);
          left--;
        }
      }
      return out;
    },
    [keys, typed],
  );
  return (
    // Lưới nghe phím trên cả trang nhưng bỏ qua phím khi đang sửa ô khai disableKeys: ô tự xử lý Enter (xong, xuống dòng như ô chữ; Enter Mantine đã
    // dùng để chọn gợi ý thì ở lại), Esc (xong, ở lại), Tab (xong, sang ô bên cạnh như ô khác; review 5.184 H2, M1)
    <div
      className="sheet-select-keys"
      onKeyDown={(e) => {
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !held) setHeld(latest);
        if (e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'Tab') return;
        // Bộ gõ đang ghép chữ (Telex): Enter là chốt chữ, Esc là bỏ chữ đang ghép, không phải xong ô; Tab vẫn xử lý dưới đây (không để trình
        // duyệt chuyển focus ra nút Xóa dòng; review 5.184 lượt 2)
        if ((e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) && e.key !== 'Tab') return;
        // Mantine chọn gợi ý đang đánh dấu bằng Enter thì đã chặn mặc định và gọi onOptionSubmit (xong ô, ở lại)
        const pickedByEnter = e.key === 'Enter' && e.isDefaultPrevented();
        e.stopPropagation();
        e.preventDefault();
        if (pickedByEnter) return;
        if (e.key === 'Tab') {
          const shiftKey = e.shiftKey;
          stopEditing({ nextRow: false });
          // Trình duyệt không được tự chuyển focus (nút Xóa dòng ở cột dính là phần tử nhận Tab kế tiếp): thôi sửa rồi gửi lại Tab cho lưới. Lưới
          // không cho Tab ở cột có disableKeys xuống đầu dòng sau: cột này là cột nhập cuối thì Tab đứng yên
          setTimeout(() => sendGridKey('Tab', shiftKey), 0);
          return;
        }
        stopEditing({ nextRow: e.key === 'Enter' });
      }}
    >
      <Autocomplete
        className="sheet-select"
        variant="unstyled"
        size="xs"
        aria-label={columnData.title}
        placeholder={columnData.placeholder}
        maxLength={columnData.maxLength}
        autoFocus
        defaultDropdownOpened
        data={data}
        filter={filter}
        limit={columnData.limit ?? 200}
        maxDropdownHeight={280}
        comboboxProps={{ withinPortal: true, width: 320, position: 'bottom-start' }}
        value={columnData.get(rowData)}
        // Vào sửa thì chọn cả chữ: gõ là thay tên cũ như ô chữ của lưới, không nối vào (review 5.184 H1)
        onFocus={(e) => e.currentTarget.select()}
        onChange={(v) => {
          setTyped(true);
          setHeld(null);
          setRowData(columnData.set(rowData, v));
        }}
        onOptionSubmit={() => stopEditing({ nextRow: false })}
        // Bấm ra ngoài (không phải vào danh sách: lựa chọn giữ focus ở ô) thì xong
        onBlur={() => stopEditing({ nextRow: false })}
        renderOption={({ option }) => {
          const meta = metas.get(option.value);
          return meta ? (
            <span className="sheet-suggest-option">
              <span>{option.value}</span> <span className="sheet-suggest-meta">{meta}</span>
            </span>
          ) : (
            option.value
          );
        }}
      />
    </div>
  );
}

/**
 * Cột chữ có gợi ý theo dòng (Nhân sự may CĐ của Bảng quy trình: người của Ma trận kỹ năng làm được cụm của dòng, task 5.184): gõ tự do như ô chữ,
 * Enter hoặc đúp chuột để sửa, danh sách gợi ý mở ra, gõ không dấu để lọc theo chữ hoặc mã; chép, dán, xóa như ô chữ
 */
export function sheetSuggest<T>(title: string, data: SuggestData<T>, o: CellOpts<T> = {}): SheetColumn<T> {
  return decorate<T>(
    {
      id: data.id,
      component: SuggestCell as SheetColumn<T>['component'],
      columnData: { ...data, title },
      // Danh sách nằm ngoài lưới (portal): lưới không được tự xử lý phím hay bỏ chọn ô khi bấm vào danh sách
      disableKeys: true,
      keepFocus: true,
      copyValue: ({ rowData }) => data.get(rowData) || null,
      pasteValue: ({ rowData, value }) => data.set(rowData, String(value ?? '').replace(/[\n\r]+/g, ' ').trim()),
      deleteValue: ({ rowData }) => data.set(rowData, ''),
      isCellEmpty: ({ rowData }) => !data.get(rowData),
    },
    title,
    { minWidth: 150, ...o },
  );
}

/**
 * Cột chọn tìm trên máy chủ (nhân viên: danh sách quá lớn để nạp hết vào ô như sheetSelect): Enter hoặc đúp chuột để mở, gõ mã hoặc
 * tên để tìm. Dán từ Excel ghi chữ dán vào dòng (`paste`), màn tự tra theo chữ đó.
 */
export function sheetSearchSelect<T>(title: string, data: SearchSelectData<T>, o: CellOpts<T> = {}): SheetColumn<T> {
  return decorate<T>(
    {
      component: SearchSelectCell as SheetColumn<T>['component'],
      columnData: { ...data, title },
      // Danh sách nằm ngoài lưới (portal): lưới không được tự xử lý phím hay bỏ chọn ô khi bấm vào danh sách
      disableKeys: true,
      keepFocus: true,
      copyValue: ({ rowData }) => data.text(rowData),
      pasteValue: ({ rowData, value }) => data.paste(rowData, String(value ?? '').replace(/[\n\r]+/g, ' ').trim()),
      deleteValue: ({ rowData }) => data.set(rowData, null),
      isCellEmpty: ({ rowData }) => !data.text(rowData),
    },
    title,
    { minWidth: 150, ...o },
  );
}

const MENU_LABEL: Record<string, string> = {
  INSERT_ROW_BELLOW: 'Chèn dòng bên dưới',
  DUPLICATE_ROW: 'Nhân bản dòng',
  DELETE_ROW: 'Xóa dòng',
  COPY: 'Sao chép (Ctrl+C)',
  CUT: 'Cắt (Ctrl+X)',
  PASTE: 'Dán (Ctrl+V)',
};
const ContextMenuBase = createContextMenuComponent((item: ContextMenuItem) => {
  if (item.type === 'DELETE_ROWS') return <>Xóa dòng {item.fromRow + 1} đến {item.toRow + 1}</>;
  if (item.type === 'DUPLICATE_ROWS') return <>Nhân bản dòng {item.fromRow + 1} đến {item.toRow + 1}</>;
  return <>{MENU_LABEL[item.type] ?? item.type}</>;
});
const AddRowsBase = createAddRowsComponent({ button: 'Thêm', unit: 'dòng' });
// Kiểu FC của React 19 trả ReactNode, lưới đòi ReactElement: bọc lại.
// Menu chuột phải định vị "fixed" theo con trỏ: đưa ra document.body, vì khung Modal có transform làm lệch vị trí "fixed"
const ContextMenu = (p: ContextMenuComponentProps) =>
  createPortal(
    <div className="sheet-menu-host">
      <ContextMenuBase {...p} />
    </div>,
    document.body,
  );
const AddRows = (p: AddRowsComponentProps) => <AddRowsBase {...p} />;
const GUTTER_W = 44;
const ROW_H = 32;
const GUTTER = { basis: GUTTER_W, grow: 0, shrink: 0 };
const HEAD = 34;
/** Tiêu đề hai tầng: tầng nhóm đủ hai dòng chữ, tầng dưới một dòng (KH, TH) */
const HEAD2_TOP = 36;
const HEAD2_BOTTOM = 26;
const HEAD2 = HEAD2_TOP + HEAD2_BOTTOM;
/** Cột nút xóa dòng dính bên phải */
const DELETE_W = 40;

// ---------- Độ rộng cột (task 5.86.2) ----------

/** Chưa kéo cột nào: cột rộng ra cho vừa chữ dài nhất tới chừng này (chữ dài hơn cắt kèm "…") */
const FIT_MAX = 360;
/** Lề hai bên chữ trong ô (.sheet-text 8px) và viền */
const CELL_PAD = 20;
/** Lề hai bên chữ tiêu đề (.sheet-head2-cell 6px), viền và tay kéo độ rộng */
const HEAD_PAD = 20;
/** Nút lọc trên tiêu đề */
const FILTER_W = 22;
/** Đo tối đa chừng này dòng đầu: đo hết lưới rất lớn làm chậm mỗi lần sửa */
const FIT_ROWS = 3000;

interface Fonts {
  cell: string;
  head: string;
}
/** Phông chữ của ô (13px) và tiêu đề (12px đậm) theo cỡ chữ người xem chọn (--app-text-scale) */
function readFonts(): Fonts {
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-text-scale')) || 1;
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  return { cell: `400 ${13 * scale}px ${family}`, head: `700 ${12 * scale}px ${family}` };
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
let measureFont = '';
const measured = new Map<string, number>();
/** Bề rộng chữ đo bằng canvas, nhớ theo phông và chữ (mã, ngày, số lặp lại nhiều); không có canvas thì ước theo số ký tự */
function textWidth(text: string, font: string): number {
  if (!text) return 0;
  const k = `${font}|${text}`;
  let w = measured.get(k);
  if (w !== undefined) return w;
  if (measureCtx === undefined) {
    try {
      measureCtx = document.createElement('canvas').getContext('2d');
    } catch {
      measureCtx = null;
    }
  }
  if (measureCtx) {
    if (measureFont !== font) {
      measureCtx.font = font;
      measureFont = font;
    }
    w = measureCtx.measureText(text).width;
  } else {
    w = text.length * 7;
  }
  if (measured.size > 20000) measured.clear();
  measured.set(k, w);
  return w;
}

/** Chữ của ô để đo: chữ hiện nếu là chữ, không thì chữ chép ra */
function plainText<T>(c: SheetColumn<T>, row: T, rowIndex: number): string {
  const shown = c.show?.(row);
  if (typeof shown === 'string' || typeof shown === 'number') return String(shown);
  const v = c.copyValue?.({ rowData: row, rowIndex });
  return v == null ? '' : String(v);
}

/** Tiêu đề không kèm dấu * của cột bắt buộc: tên đọc của nút lọc, tay kéo, dòng "Lọc theo cột" */
const plainTitle = (title: string) => title.replace(/ \*$/, '');

/** Cột có nút lọc tại máy khi lưới bật `filterable`: cột không có nút lọc của màn, không đánh dấu `filter: false` */
const hasLocalFilter = <T,>(c: SheetColumn<T>) => !c.headFilter && c.filter !== false;

/**
 * Bề rộng vừa chữ của từng cột: tiêu đề (cộng nút lọc) và chữ dài nhất của các ô. `strict` (chưa kéo cột): không hẹp hơn bề rộng định
 * sẵn của màn (`minWidth`, chỗ để gõ, để mở danh sách), không rộng hơn `maxWidth` hay FIT_MAX. Không `strict` (bấm đúp tay kéo): đúng
 * vừa nội dung trong giới hạn kéo. `freezable`: số cột đầu có nút mở popup cố định cột dù không lọc được (task 5.187)
 */
export function fitWidths<T>(columns: SheetColumn<T>[], rows: T[], fonts: Fonts, filterable: boolean, strict = true, freezable = 0): number[] {
  const n = Math.min(rows.length, FIT_ROWS);
  return columns.map((c, i) => {
    const floor = strict ? (c.minWidth ?? 90) : MIN_W;
    const cap = strict ? Math.max(floor, c.maxWidth ?? FIT_MAX) : MAX_W;
    const title = typeof c.title === 'string' ? c.title : '';
    // Ô tiêu đề cao hết một tầng xuống được hai dòng: đủ chỗ cho từ dài nhất và nửa tiêu đề; ô tầng dưới của nhóm chỉ một dòng
    const whole = textWidth(title, fonts.head);
    const head = c.group ? whole : Math.max(whole / 2 + 8, ...title.split(/\s+/).map((w) => textWidth(w, fonts.head)));
    let w = head + HEAD_PAD + (c.headFilter || (filterable && hasLocalFilter(c)) || i < freezable ? FILTER_W : 0);
    for (let r = 0; r < n && w < cap; r++) w = Math.max(w, textWidth(plainText(c, rows[r], r), fonts.cell) + CELL_PAD + (c.fitExtra ?? 0));
    return Math.ceil(Math.min(cap, Math.max(floor, w)));
  });
}

/**
 * Chưa kéo cột nào: phần khung còn trống chia cho các cột theo `grow` như cột co giãn của thư viện, lưới kín bề ngang. `grow` 0 (cột
 * đứng yên, cột có `maxWidth`) thì không giãn
 */
export function spreadWidths(fit: number[], grow: number[], room: number): number[] {
  const extra = Math.floor(room) - fit.reduce((s, w) => s + w, 0);
  const total = grow.reduce((s, g) => s + g, 0);
  if (extra <= 0 || total <= 0) return fit;
  let left = extra;
  let last = -1;
  const out = fit.map((w, i) => {
    if (grow[i] <= 0) return w;
    const add = Math.floor((extra * grow[i]) / total);
    left -= add;
    last = i;
    return w + add;
  });
  out[last] += left;
  return out;
}

/** Khóa của cột để lưu độ rộng, giữ bộ lọc: trường của cột (`keyColumn`), không có thì nhóm và tiêu đề; trùng thì thêm số thứ tự */
export function columnIds<T>(columns: SheetColumn<T>[]): string[] {
  const seen = new Set<string>();
  return columns.map((c, i) => {
    const title = typeof c.title === 'string' ? c.title : '';
    let id = (c.id ?? (c.group ? `${c.groupKey ?? c.group}/${title}` : title)) || `#${i}`;
    if (seen.has(id)) id = `${id}#${i}`;
    seen.add(id);
    return id;
  });
}

/**
 * Giá trị để lọc tại máy của một ô, như lọc của lưới xem: `filterValue` của cột, không có thì giá trị của trường (cột `keyColumn`:
 * số giữ nguyên, ngày YYYY-MM-DD), không có thì chữ chép ra; chữ bỏ khoảng trắng hai đầu, chỉ khoảng trắng là ô trống; đúng sai thành
 * "Có", "Không"
 */
export function sheetFilterValue<T>(c: SheetColumn<T>, row: T): FilterValue {
  let v: unknown;
  if (c.filterValue) v = c.filterValue(row);
  else if (c.id && row && typeof row === 'object' && c.id in row) v = (row as Record<string, unknown>)[c.id];
  else v = c.copyValue?.({ rowData: row, rowIndex: 0 });
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  const s = String(v).trim();
  return s || null;
}

/** Phông chữ nạp xong sau lần đo đầu (Inter tải muộn): bỏ số đo cũ để đo lại */
function useFontGeneration() {
  const [gen, setGen] = useState(0);
  useEffect(() => {
    const fonts = document.fonts as FontFaceSet | undefined;
    if (!fonts?.addEventListener) return;
    const done = () => {
      measured.clear();
      setGen((g) => g + 1);
    };
    fonts.addEventListener('loadingdone', done);
    return () => fonts.removeEventListener('loadingdone', done);
  }, []);
  return gen;
}

const plainLabel = (v: Exclude<FilterValue, null>) => String(v);
const NO_FILTERS: ColumnFilters = {};
const NO_WIDTHS: number[] = [];

/**
 * Ghép bản sửa của các dòng đang hiện (lưới đang lọc) vào toàn bộ dòng: dòng sửa thay đúng chỗ, dòng xóa bỏ đi, dòng đang ẩn giữ
 * nguyên. Dòng mới (đang lọc thì lưới khóa thêm dòng, chỉ phòng khi có) đứng sau dòng hiện ngay trước nó
 */
export function mergeShown<T>(full: T[], shown: T[], next: T[], key: (row: T) => string | number): T[] {
  const known = new Set(full.map(key));
  const visible = new Set(shown.map(key));
  const edited = new Map<string | number, T>();
  const added = new Map<string | number | null, T[]>();
  let prev: string | number | null = null;
  for (const r of next) {
    const k = key(r);
    if (known.has(k)) {
      edited.set(k, r);
      prev = k;
    } else {
      added.set(prev, [...(added.get(prev) ?? []), r]);
    }
  }
  const out: T[] = [];
  let head = false;
  for (const r of full) {
    const k = key(r);
    if (!visible.has(k)) {
      out.push(r);
      continue;
    }
    if (!head) {
      head = true;
      out.push(...(added.get(null) ?? []));
    }
    const e = edited.get(k);
    if (e !== undefined) out.push(e);
    out.push(...(added.get(k) ?? []));
  }
  if (!head) out.push(...(added.get(null) ?? []));
  return out;
}

interface HeadCell {
  key: string;
  label: string;
  left: number;
  width: number;
  row: 'full' | 'top' | 'bottom';
  /** Chỉ số cột (ô cao hết hai tầng, ô tầng dưới); ô tên nhóm không có */
  col?: number;
  /** Tên đọc của cột, kèm tên nhóm ("Bước: KH") */
  name?: string;
  filter?: HeadFilter;
  /** Lựa chọn cố định của cột (task 5.187): ô tích trong popup lọc, cột không lọc được thì nút mở popup chỉ có ô này */
  freeze?: ColumnFreeze | null;
  /** Class tiêu đề của cột (`headerClassName`, ví dụ màu theo nghĩa số liệu) */
  className?: string;
}

/** Vị trí các ô tiêu đề theo bề rộng cột (cột không thuộc nhóm thì cao hết hai tầng) */
function headLayout(cols: { title: string; group?: string; groupKey?: string; width: number; filter?: HeadFilter; freeze?: ColumnFreeze | null; className?: string }[]) {
  const cells: HeadCell[] = [];
  let x = 0;
  for (let i = 0; i < cols.length; ) {
    const c = cols[i];
    if (!c.group) {
      cells.push({ key: `c${i}`, label: c.title, left: x, width: c.width, row: 'full', col: i, name: plainTitle(c.title), filter: c.filter, freeze: c.freeze, className: c.className });
      x += c.width;
      i++;
      continue;
    }
    let j = i;
    let w = 0;
    const key = c.groupKey ?? c.group;
    for (; j < cols.length && cols[j].group && (cols[j].groupKey ?? cols[j].group) === key; j++) {
      const s = cols[j];
      cells.push({ key: `s${j}`, label: s.title, left: x + w, width: s.width, row: 'bottom', col: j, name: `${c.group}: ${plainTitle(s.title)}`, filter: s.filter, className: s.className });
      w += s.width;
    }
    cells.push({ key: `g${i}`, label: c.group, left: x, width: w, row: 'top' });
    x += w;
    i = j;
  }
  return { cells, total: x };
}

/**
 * Chỗ đặt nút lọc trên tiêu đề. Thư viện nghe phím trên cả trang khi còn ô đang chọn: mở popup lọc thì bỏ ô đang chọn,
 * để chữ gõ trong ô tìm của popup không sửa ô của lưới. Nút nhận focus (Tab) thì cuộn lưới cho cột của nút hiện ra.
 */
function HeadFilterSlot({ children, release, reveal }: { children: ReactNode; release: () => void; reveal: () => void }) {
  return (
    <span
      className="sheet-filter"
      onMouseDown={release}
      onFocus={() => {
        release();
        reveal();
      }}
    >
      {children}
    </span>
  );
}

interface Resize {
  /** Đã kéo cột (độ rộng cố định, có nút đặt lại) */
  manual: boolean;
  onResize: (col: number, width: number) => void;
  onFit: (col: number) => void;
  onReset: () => void;
}

/**
 * Lớp tiêu đề phủ lên tiêu đề của thư viện: tiêu đề hai tầng (thư viện chỉ có một tầng), nút lọc theo cột, tay kéo độ rộng cột (thư
 * viện không có). Không nhận chuột (bấm vào vẫn là bấm vào tiêu đề bên dưới, chọn cả cột), trừ ô tên nhóm (rê chuột xem đủ tên bước
 * dài), nút lọc, tay kéo. Chữ của lớp phủ ẩn với trình đọc màn hình: tiêu đề bên dưới đã ghép tên nhóm ("Bước: KH"). Lớp nằm trước
 * lưới trong DOM: Tab tới nút lọc, tay kéo trước các ô, đúng thứ tự nhìn. Cột đứng yên (`frozenCount`) vẽ ngoài phần cuộn theo lưới.
 * Trong lúc kéo chỉ có vạch dẫn kèm số px chạy theo chuột, cả lưới nhận độ rộng mới khi thả chuột như Excel (vẽ lại lưới theo từng nhích
 * chuột thì chậm ở lưới nhiều cột)
 */
function SheetHeader({
  layout,
  height,
  host,
  release,
  frozenCount,
  frozenWidth,
  activeCol,
  rightWidth,
  resize,
}: {
  layout: ReturnType<typeof headLayout>;
  height: number;
  host: RefObject<HTMLDivElement | null>;
  release: () => void;
  frozenCount: number;
  frozenWidth: number;
  activeCol: number | null;
  /** Cột nút xóa dính bên phải: lớp tiêu đề không vẽ đè lên tiêu đề của cột đó khi cuộn ngang */
  rightWidth: number;
  resize: Resize;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const drag = useRef<{ col: number; startX: number; startW: number; edge: number; w: number } | null>(null);
  const [dragging, setDragging] = useState<{ col: number; w: number; edge: number } | null>(null);
  useEffect(() => {
    const grid = host.current?.querySelector<HTMLDivElement>('.dsg-container');
    if (!grid) return;
    const sync = () => {
      if (track.current) track.current.style.transform = `translateX(${-grid.scrollLeft}px)`;
    };
    const measure = () => setWidth(grid.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    measure();
    sync();
    grid.addEventListener('scroll', sync, { passive: true });
    return () => {
      ro.disconnect();
      grid.removeEventListener('scroll', sync);
    };
  }, [host]);
  const box = () => host.current?.querySelector<HTMLDivElement>('.dsg-container');
  /** Cuộn chính lưới cho đoạn [left, left + width) của tiêu đề hiện ra ngoài khung cột đứng yên; lớp tiêu đề chạy theo qua sự kiện cuộn */
  const reveal = (cell: HeadCell) => {
    const grid = box();
    if (!grid || (cell.col != null && cell.col < frozenCount)) return;
    const view = grid.clientWidth - GUTTER_W - frozenWidth - rightWidth;
    if (cell.left - frozenWidth < grid.scrollLeft) grid.scrollLeft = cell.left - frozenWidth;
    else if (cell.left + cell.width - frozenWidth > grid.scrollLeft + view) grid.scrollLeft = cell.left + cell.width - frozenWidth - view;
  };
  const start = (e: PointerEvent<HTMLSpanElement>, cell: HeadCell) => {
    if (e.button !== 0 || cell.col == null) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    release();
    const scroll = cell.col < frozenCount ? 0 : (box()?.scrollLeft ?? 0);
    const d = { col: cell.col, startX: e.clientX, startW: cell.width, edge: GUTTER_W + cell.left - scroll, w: cell.width };
    drag.current = d;
    setDragging({ col: d.col, w: d.w, edge: d.edge });
  };
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    const w = clampW(d.startW + e.clientX - d.startX);
    if (w === d.w) return;
    d.w = w;
    setDragging({ col: d.col, w, edge: d.edge });
  };
  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(null);
    if (d.w !== d.startW) resize.onResize(d.col, d.w);
  };
  const keyResize = (e: KeyboardEvent<HTMLSpanElement>, cell: HeadCell) => {
    if (cell.col == null) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 50 : 10;
      resize.onResize(cell.col, clampW(cell.width + (e.key === 'ArrowRight' ? step : -step)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      resize.onFit(cell.col);
    }
  };
  const fixed = (c: HeadCell) => c.col != null && c.col < frozenCount;
  const cellView = (c: HeadCell) => (
    <div
      key={c.key}
      className={c.className ? `sheet-head2-cell ${c.className}` : 'sheet-head2-cell'}
      data-row={c.row}
      data-col={c.col}
      data-filter={c.filter || c.freeze ? true : undefined}
      data-filtered={c.filter?.active || undefined}
      data-active={(c.col != null && c.col === activeCol) || undefined}
      style={{ left: c.left, width: c.width, ...(c.row === 'top' ? { top: 0, height: HEAD2_TOP } : c.row === 'bottom' ? { top: HEAD2_TOP, height: HEAD2_BOTTOM } : {}) }}
      title={c.row === 'top' ? c.label : undefined}
    >
      <span aria-hidden>{c.label}</span>
      {(c.filter || c.freeze) && (
        // Lựa chọn cố định qua context: nút lọc do màn dựng (`headFilter`) cũng có ô cố định trong popup (task 5.187)
        <ColumnFreezeContext.Provider value={c.freeze ?? null}>
          <HeadFilterSlot release={release} reveal={() => reveal(c)}>
            {c.filter ? c.filter.node : <ColumnFreezeButton title={c.name ?? c.label} />}
          </HeadFilterSlot>
        </ColumnFreezeContext.Provider>
      )}
      {c.col != null && (
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`Độ rộng cột ${c.name ?? c.label}`}
          aria-valuemin={MIN_W}
          aria-valuemax={MAX_W}
          aria-valuenow={c.width}
          aria-valuetext={resize.manual ? `${c.width} px` : 'Tự co theo nội dung'}
          title="Kéo để đổi độ rộng cột, bấm đúp để vừa nội dung"
          tabIndex={0}
          className="sheet-resize"
          onPointerDown={(e) => start(e, c)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          // Mất bắt chuột giữa chừng (tay kéo vẽ lại ở khung khác khi bật, tắt ghim cột): thôi kéo, không để vạch dẫn kẹt lại
          onLostPointerCapture={end}
          onDoubleClick={() => resize.onFit(c.col!)}
          onKeyDown={(e) => keyResize(e, c)}
          onFocus={() => {
            release();
            reveal(c);
          }}
        />
      )}
    </div>
  );
  return (
    <>
      <div className="sheet-head2" style={{ height, width: width || undefined }}>
        <div className="sheet-head2-cell" data-row="full" style={{ left: 0, width: GUTTER_W }}>
          {resize.manual ? (
            <Tooltip label="Đặt lại độ rộng cột" openDelay={300}>
              <ActionIcon className="sheet-width-reset" variant="subtle" color="gray" size={22} aria-label="Đặt lại độ rộng cột" onMouseDown={release} onClick={resize.onReset}>
                <IconArrowAutofitWidth size={14} />
              </ActionIcon>
            </Tooltip>
          ) : (
            <span aria-hidden>STT</span>
          )}
        </div>
        <div className="sheet-head2-clip" style={{ left: GUTTER_W + frozenWidth, right: rightWidth }}>
          <div ref={track} className="sheet-head2-track" style={{ left: -frozenWidth, width: layout.total }}>
            {layout.cells.filter((c) => !fixed(c)).map(cellView)}
          </div>
        </div>
        {frozenCount > 0 && (
          <div className="sheet-head2-fixed" style={{ left: GUTTER_W, width: frozenWidth }}>
            {layout.cells.filter(fixed).map(cellView)}
          </div>
        )}
      </div>
      {dragging && (
        <div className="sheet-resize-guide" style={{ left: dragging.edge + dragging.w - 1 }} aria-hidden>
          <span>{dragging.w} px</span>
        </div>
      )}
    </>
  );
}

/**
 * Ô chọn gần nhất sau một lần đổi dữ liệu. Xóa dòng thì thư viện giữ nguyên chỉ số ô đang chọn mà không báo đổi ô: dòng đã nhớ
 * không còn thì nhớ dòng đang nằm ở chỉ số đó (đúng dòng người dùng thấy đang chọn), không có thì bỏ.
 */
export function keepAnchor<T>(last: { key: string | number; col: number } | null, next: T[], key: (row: T) => string | number, activeIndex: number | null) {
  if (!last || next.some((r) => key(r) === last.key)) return last;
  const row = activeIndex === null ? undefined : next[activeIndex];
  return row === undefined ? null : { key: key(row), col: last.col };
}

/** Hai dòng cùng giá trị ở mọi trường (so từng trường, không so sâu): ô nhập dựng lại dòng mới với đúng giá trị cũ */
function sameRow<T>(a: T, b: T): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a) as (keyof T)[];
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is(a[k], b[k]));
}

/** Các dòng bị bỏ đi trong lần đổi dữ liệu mà không được phép xóa (đang may, ngoài phạm vi sửa…) */
export function blockedDeletes<T>(before: T[], after: T[], key: (row: T) => string | number, canDelete: (row: T) => boolean): T[] {
  const kept = new Set(after.map(key));
  return before.filter((r) => !kept.has(key(r)) && !canDelete(r));
}

/**
 * Có createRow thì thêm, chèn, nhân bản, xóa dòng được và dán quá cuối lưới tự thêm dòng; không có thì số dòng cố định.
 * Thêm dòng được thì bắt buộc có duplicateRow trả bản sao mang khóa dòng mới (trùng rowKey làm hỏng việc chặn xóa dòng).
 */
type RowOps<T> = { createRow: () => T; duplicateRow: (row: T) => T } | { createRow?: undefined; duplicateRow?: undefined };

type SheetGridProps<T> = RowOps<T> & {
  /** Tên lưới cho trình đọc màn hình, khóa lưu độ rộng cột */
  label: string;
  value: T[];
  onChange: (rows: T[]) => void;
  columns: SheetColumn<T>[];
  rowKey: (row: T) => string | number;
  /**
   * Lưới không thêm dòng (không có createRow) nhưng có nút xóa từng dòng: màn tự bỏ dòng. Dùng khi dòng chỉ thêm bằng nút
   * riêng của màn (chọn từ danh mục, nhập file), không gõ tay
   */
  onDeleteRow?: (row: T) => void;
  /** Dòng không được xóa (đang may, ngoài phạm vi sửa): nút xóa mờ, xóa bằng menu chuột phải bị chặn */
  canDeleteRow?: (row: T) => boolean;
  /** Lý do dòng không xóa được (nút xóa, thông báo) thay cho câu mặc định */
  deleteReason?: (row: T) => string;
  /** Chữ của nút xóa dòng thay cho "Xóa dòng" (TMS: "Gỡ khỏi chuyến") */
  deleteLabel?: string;
  /**
   * Nút "Thêm N dòng" chèn dòng của createRow ngay dưới dòng vừa chọn (không thêm ở cuối lưới), rồi chọn ô nhập được đầu tiên
   * của dòng mới. Chưa chọn dòng nào thì nhắc chọn trước. Dùng khi dòng mới phải đứng cạnh dòng gốc (màn chép thông tin của
   * dòng ngay trên trong onChange)
   */
  addAtActive?: boolean;
  /** Hiện khi không có dòng nào và không thêm dòng được */
  empty?: ReactNode;
  /** STT bắt đầu từ (trang - 1) * cỡ trang + 1 */
  indexOffset?: number;
  /** Nhãn ô số thứ tự của một dòng thay cho số (ví dụ "-" ở dòng Tổng ghim đầu lưới); undefined thì hiện số như thường */
  rowLabel?: (row: T, index: number) => ReactNode | undefined;
  /**
   * Dòng của ô vừa chọn (để nút trên màn làm việc với dòng đó). Bấm ra ngoài lưới (vào chính nút đó) thì thư viện bỏ ô
   * đang chọn, nhưng dòng vẫn được giữ: không báo null.
   */
  onActiveRowChange?: (row: T) => void;
  /** Dòng đang chọn của màn: số thứ tự có vạch nổi bật, cả khi ô đang chọn đã mất */
  selectedKey?: string | number | null;
  /** Bấm đúp vào ô chỉ xem hoặc số thứ tự của một dòng (ô nhập được thì bấm đúp là sửa ô) */
  onRowOpen?: (row: T) => void;
  /** Câu hướng dẫn dưới lưới thay cho câu mặc định */
  hint?: ReactNode;
  /** Nội dung ngay dưới lưới, trên câu hướng dẫn (task 5.219: ô tổng dưới cột cuối của popup phiếu gia công) */
  footer?: ReactNode;
  /**
   * Số cột đầu (sau STT) đứng yên khi cuộn ngang, như Freeze Panes của Excel. Chỉ ghim các cột đầu không thuộc nhóm; khung hẹp hơn
   * các cột đó cộng 320px (điện thoại) thì không ghim. Từ task 5.187 là mặc định của màn: người xem chọn lại ở popup trên tiêu đề cột,
   * lưu trên trình duyệt theo `widthKey` (không có thì `label`)
   */
  frozen?: number;
  /**
   * Lọc theo cột tại máy (task 5.86.2, quyết định 11.7 PROPOSED): mọi cột có nút lọc trên tiêu đề trừ cột có nút lọc của màn
   * (`headFilter`) và cột `filter: false`. Đang lọc thì lưới chỉ có các dòng khớp (dán, kéo điền, xóa không chạm dòng ẩn), dòng vừa
   * sửa vẫn hiện tới khi đổi bộ lọc, không thêm dòng, không dán quá cuối được
   */
  filterable?: boolean;
  /**
   * TMS: lưới cao vừa số dòng (tối đa `fitRows` dòng rồi cuộn trong lưới) thay vì lấp đầy khung chứa. Dùng khi lưới nằm giữa trang cùng
   * các phần khác (đầu phiếu, lưới chi phí): lưới ít dòng không để khoảng trống lớn, tổng cộng nằm ngay dưới dòng cuối. Không cần khung cao cố định
   */
  fitRows?: number;
  /** Khóa lưu độ rộng cột thay cho `label` khi tên lưới đổi theo chứng từ (ví dụ "Chi tiết lệnh cấp 123") */
  widthKey?: string;
  /** Lưới `filterable`: dòng luôn hiện khi lọc và không góp giá trị vào popup lọc (dòng Tổng ghim đầu lưới) */
  pinnedRow?: (row: T) => boolean;
  /**
   * Lưới `filterable`: tập khóa dòng đang hiện mỗi khi bộ lọc hay tập dòng đổi (null: không lọc). Màn có nút làm việc với dòng đang
   * chọn bỏ chọn khi dòng không còn hiện (review 5.86 M5)
   */
  onShownChange?: (keys: ReadonlySet<string | number> | null) => void;
};

const cellText = <T,>(c: SheetColumn<T>, rowData: T, rowIndex: number): ReactNode => (c.show ? c.show(rowData) : String(c.copyValue?.({ rowData, rowIndex }) ?? ''));

/**
 * Khung cột đứng yên của một dòng (hoặc của tiêu đề): bản vẽ lại các cột đầu, nằm trong ô STT (thư viện chỉ giữ ô STT đứng yên và
 * bỏ khỏi trang các cột đã cuộn khuất). Chỉ hiện khi lưới đã cuộn ngang (CSS theo `data-scrolled`); lúc chưa cuộn các ô thật nằm
 * đúng chỗ đó. Bấm vào một ô của khung: chọn ô thật tương ứng (lưới cuộn về đầu), không để thư viện chọn ô bị khung che bên dưới.
 * Khung của tiêu đề nằm dưới lớp tiêu đề phủ: chỉ để nhận bấm (chọn cả cột)
 */
function FrozenCells<T>({ cols, widths, rowData, rowIndex, onPick }: { cols: SheetColumn<T>[]; widths: number[]; rowData?: T; rowIndex?: number; onPick: (col: number, row: number | null, extend: boolean) => void }) {
  const head = rowData === undefined || rowIndex === undefined;
  return (
    <div
      className="sheet-frozen"
      data-head={head || undefined}
      aria-hidden
      onMouseDown={(e) => {
        const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-frozen-col]');
        if (!cell) return;
        // Mọi nút chuột: thư viện chọn ô theo tọa độ nên sẽ chọn ô bị khung che (review 5.69 lượt 2 N3); chuột phải, chuột giữa thì thôi
        e.stopPropagation();
        e.preventDefault();
        if (e.button === 0 && !e.ctrlKey) onPick(Number(cell.dataset.frozenCol), head ? null : rowIndex, e.shiftKey);
      }}
    >
      {cols.map((c, i) => {
        const disabled = head ? false : typeof c.disabled === 'function' ? c.disabled({ rowData, rowIndex }) : !!c.disabled;
        const extra = head ? c.headerClassName : typeof c.cellClassName === 'function' ? c.cellClassName({ rowData, rowIndex }) : c.cellClassName;
        return (
          <div key={i} data-frozen-col={i} className={['sheet-frozen-cell', disabled && 'sheet-frozen-disabled', !head && c.align === 'right' && 'sheet-right', extra].filter(Boolean).join(' ')} style={{ width: widths[i] }}>
            <span className="sheet-text">{head ? c.title : cellText(c, rowData, rowIndex)}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Thanh cuộn ngang riêng, đồng bộ với lưới. Thanh cuộn ngang gốc của lưới bị ẩn: khi lưới ít dòng (cao theo nội dung),
 * thanh cuộn gốc làm phép đo chiều cao của thư viện lệch một nhịp và lưới co giãn liên tục.
 */
function useHorizontalScroll(active: boolean) {
  const fillRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scroll: 0, client: 0 });
  useEffect(() => {
    const grid = fillRef.current?.querySelector<HTMLDivElement>('.dsg-container');
    const bar = barRef.current;
    if (!active || !grid || !bar) return;
    const measure = () => setSize((s) => (s.scroll === grid.scrollWidth && s.client === grid.clientWidth ? s : { scroll: grid.scrollWidth, client: grid.clientWidth }));
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    if (grid.firstElementChild) ro.observe(grid.firstElementChild);
    const fromGrid = () => {
      if (bar.scrollLeft !== grid.scrollLeft) bar.scrollLeft = grid.scrollLeft;
    };
    const fromBar = () => {
      if (grid.scrollLeft !== bar.scrollLeft) grid.scrollLeft = bar.scrollLeft;
    };
    grid.addEventListener('scroll', fromGrid);
    bar.addEventListener('scroll', fromBar);
    measure();
    return () => {
      ro.disconnect();
      grid.removeEventListener('scroll', fromGrid);
      bar.removeEventListener('scroll', fromBar);
    };
  }, [active]);
  return { fillRef, barRef, overflow: size.scroll > size.client + 1, scrollWidth: size.scroll, client: size.client };
}

/** Lưới nhập liệu kiểu bảng tính, lấp đầy khung chứa (khung cha là flex cột có chiều cao) */
export function SheetGrid<T>({
  label,
  value,
  onChange,
  columns,
  rowKey,
  createRow,
  duplicateRow,
  onDeleteRow,
  canDeleteRow,
  deleteReason,
  deleteLabel,
  addAtActive,
  empty,
  indexOffset = 0,
  rowLabel,
  onActiveRowChange,
  selectedKey,
  onRowOpen,
  hint,
  footer,
  frozen = 0,
  filterable = false,
  widthKey,
  pinnedRow,
  onShownChange,
  fitRows,
}: SheetGridProps<T>) {
  const { ref, height, width } = useElementSize();
  const fixedRows = !createRow;
  const deletable = !fixedRows || !!onDeleteRow;
  const showEmpty = fixedRows && value.length === 0 && !!empty;
  const drawn = height > 0 && !showEmpty;
  const scroll = useHorizontalScroll(drawn);
  const scrollRef = scroll.fillRef;
  // Khóa dòng, dữ liệu đọc qua ref: tập dòng đang hiện, bề rộng vừa chữ chỉ tính lại khi bộ lọc hay tập dòng đổi, không theo từng phím gõ
  const keyOf = useRef(rowKey);
  keyOf.current = rowKey;
  const valueRef = useRef(value);
  valueRef.current = value;
  const pinnedRef = useRef(pinnedRow);
  pinnedRef.current = pinnedRow;
  // Tập dòng theo khóa: đổi khi thêm, bỏ dòng hay tải dữ liệu khác; không đổi khi sửa ô
  const keySig = value.map((r) => String(rowKey(r))).join('\u0001');

  // Lọc tại máy (lưới `filterable`): bộ lọc giữ trong lưới; cột không còn thì bỏ bộ lọc của cột đó
  const ids = useMemo(() => columnIds(columns), [columns]);
  const byId = useMemo(() => new Map(columns.map((c, i) => [ids[i], c])), [columns, ids]);
  const [rawFilters, setRawFilters] = useState<ColumnFilters>(NO_FILTERS);
  const filters = useMemo(() => {
    if (!filterable) return NO_FILTERS;
    const live = Object.entries(rawFilters).filter(([id]) => {
      const c = byId.get(id);
      return !!c && hasLocalFilter(c);
    });
    return live.length === Object.keys(rawFilters).length ? rawFilters : Object.fromEntries(live);
  }, [filterable, rawFilters, byId]);
  const filtered = Object.keys(filters).length > 0;
  const valueOf = useCallback((row: T, field: string) => {
    const c = byId.get(field);
    return c ? sheetFilterValue(c, row) : null;
  }, [byId]);
  // Như Excel: tập dòng đang hiện chốt lúc áp bộ lọc. Sửa ô, của người dùng hay màn tính lại các dòng khác, không làm dòng hiện ra, ẩn
  // đi: thư viện giữ ô đang sửa theo chỉ số, dòng phía trên ẩn đi thì phím gõ ghi vào dòng khác (review 5.86 M2). Tập dòng đổi: màn thêm
  // dòng (nút Thêm của màn) thì dòng mới hiện, dòng đang hiện giữ nguyên; tải dữ liệu khác hẳn (đổi ngày, không còn dòng cũ nào) thì lọc lại
  const snapshot = useRef<{ filters: ColumnFilters; all: Set<string | number>; visible: Set<string | number> } | null>(null);
  const visibleKeys = useMemo(
    () => {
      if (!filtered) {
        snapshot.current = null;
        return null;
      }
      const rows = valueRef.current;
      const key = keyOf.current;
      const pinned = pinnedRef.current;
      const prev = snapshot.current;
      const keep = !!prev && prev.filters === filters && rows.some((r) => prev.all.has(key(r)));
      const visible = new Set(
        rows.filter((r) => pinned?.(r) || (keep && (prev.visible.has(key(r)) || !prev.all.has(key(r)))) || passesColumnFilters(r, filters, valueOf)).map(key),
      );
      snapshot.current = { filters, all: new Set(rows.map(key)), visible };
      return visible;
    },
    // keySig: thêm, bỏ dòng, tải dữ liệu khác
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, filters, valueOf, keySig],
  );
  const shown = useMemo(() => (visibleKeys ? value.filter((r) => visibleKeys.has(keyOf.current(r))) : value), [visibleKeys, value]);
  const shownChange = useRef(onShownChange);
  shownChange.current = onShownChange;
  useEffect(() => {
    shownChange.current?.(visibleKeys);
  }, [visibleKeys]);
  // STT khi đang lọc là số dòng gốc như Excel: màn báo lỗi theo "Dòng N" của đủ dòng
  const fullIndex = useMemo(() => (visibleKeys ? new Map(value.map((r, i) => [keyOf.current(r), i])) : null), [visibleKeys, value]);
  const changeFilter = useCallback((id: string, f: ColumnFilter | null) => {
    setRawFilters((prev) => {
      const next = { ...prev };
      if (f) next[id] = f;
      else delete next[id];
      return next;
    });
  }, []);
  const clearFilters = useCallback(() => setRawFilters(NO_FILTERS), []);
  // Hàm đổi bộ lọc của từng cột ổn định qua các lần vẽ (nút lọc memo)
  const filterChange = useRef(new Map<string, (f: ColumnFilter | null) => void>());
  const onFilterChange = useCallback(
    (id: string) => {
      let fn = filterChange.current.get(id);
      if (!fn) {
        fn = (f) => changeFilter(id, f);
        filterChange.current.set(id, fn);
      }
      return fn;
    },
    [changeFilter],
  );
  // Đọc dữ liệu, bộ lọc lúc mở popup qua ref: hàm giữ tham chiếu, nút lọc (memo) không vẽ lại theo từng phím gõ
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const loadValues = useMemo<LoadValues | undefined>(
    () =>
      filterable
        ? (field, search) => {
            const pinned = pinnedRef.current;
            const rows = pinned ? valueRef.current.filter((r) => !pinned(r)) : valueRef.current;
            return localValuesLoader(rows, filtersRef.current, valueOf, (id, v) => (byId.get(id)?.filterLabel ?? plainLabel)(v))(field, search);
          }
        : undefined,
    [filterable, valueOf, byId],
  );
  const headFilters = useMemo(
    () =>
      columns.map((c, i): HeadFilter | undefined => {
        if (c.headFilter) return c.headFilter;
        if (!loadValues || !hasLocalFilter(c)) return undefined;
        const id = ids[i];
        const title = plainTitle(typeof c.title === 'string' ? c.title : id);
        return {
          active: !!filters[id],
          node: (
            <ColumnFilterButton
              title={c.group ? `${c.group}: ${title}` : title}
              field={id}
              current={filters[id]}
              others={Object.fromEntries(Object.entries(filters).filter(([k]) => k !== id))}
              load={loadValues}
              label={c.filterLabel ?? plainLabel}
              onChange={onFilterChange(id)}
            />
          ),
        };
      }),
    [columns, ids, filters, loadValues, onFilterChange],
  );
  const filterNames = Object.keys(filters).map((id) => {
    const c = byId.get(id);
    const title = typeof c?.title === 'string' ? plainTitle(c.title) : id;
    return c?.group ? `${c.group}: ${title}` : title;
  });

  // Độ rộng cột (quyết định 11.5): chưa kéo thì vừa chữ, phần khung còn trống chia theo `grow`; kéo rồi thì mọi cột giữ độ rộng đã
  // kéo, lưu theo người xem. Lưới luôn nhận bề rộng đúng từng cột (lớp tiêu đề, khung cột đứng yên tính vị trí theo đó)
  const storageKey = `tms.sheet.widths:${widthKey ?? label}`;
  const [stored, setStored] = useState<Widths>(() => readWidths(storageKey));
  const manual = ids.some((id) => stored[id] != null);
  // Đo lại khi cột, tập dòng đổi hay phông chữ nạp xong; không đo theo từng phím gõ: cột không giãn, co dưới tay người gõ, lưới lớn không
  // khựng (review 5.86 M4). Chữ dài hơn gõ sau đó thì bấm đúp tay kéo để vừa nội dung
  const fontGen = useFontGeneration();
  // Cột cố định người xem chọn ở popup tiêu đề (task 5.187); chưa chọn thì theo `frozen` của màn. Các cột đầu không thuộc nhóm đều có
  // nút trên tiêu đề (cột không lọc được: nút mở popup chỉ có ô cố định), bề rộng vừa chữ chừa chỗ cho nút
  const freezable = useMemo(() => leadingUngrouped(columns), [columns]);
  const freeze = useColumnFreeze(`tms.sheet.frozen:${widthKey ?? label}`, ids, freezable, frozen);
  const fit = useMemo(
    () => fitWidths(columns, valueRef.current, readFonts(), filterable, true, freezable),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, keySig, filterable, fontGen, freezable],
  );
  let frozenCount = 0;
  while (frozenCount < Math.min(freeze.count, columns.length) && !columns[frozenCount].group) frozenCount++;
  const chosenFrozen = frozenCount;
  // Cột người xem cố định thêm (quá mặc định của màn) mà khung không đủ chỗ: chỉ ghim tới cột còn vừa, như lưới xem (review 5.187 M2);
  // mặc định của màn không vừa thì vẫn không ghim (dưới). Cột đứng yên không giãn: bề rộng là bề rộng vừa chữ hoặc đã kéo
  const leadWidth = (n: number) => ids.slice(0, n).reduce((s, id, i) => s + (manual ? (stored[id] ?? fit[i]) : fit[i]), 0);
  while (frozenCount > frozen && width > 0 && GUTTER_W + leadWidth(frozenCount) + FROZEN_MIN_REST > width) frozenCount--;
  const room = (scroll.client || width) - GUTTER_W - (deletable ? DELETE_W : 0);
  const widthSig = (
    manual ? ids.map((id, i) => stored[id] ?? fit[i]) : spreadWidths(fit, columns.map((c, i) => (i < frozenCount || c.maxWidth != null ? 0 : (c.grow ?? 1))), room)
  ).join(',');
  // Chỉ đổi tham chiếu khi độ rộng đổi thật: cột của lưới dựng lại thì thư viện xử lý lại cả lưới
  const widths = useMemo(() => (widthSig ? widthSig.split(',').map(Number) : NO_WIDTHS), [widthSig]);

  // Hàm do trang truyền vào thường viết tại chỗ: đọc qua ref để các prop đưa vào lưới giữ nguyên, ô không vẽ lại cả lưới
  const latest = useRef({ value, shown, filtered, fullIndex, onChange, columns, rowKey, createRow, duplicateRow, onDeleteRow, canDeleteRow, deleteReason, deleteLabel, onActiveRowChange, onRowOpen, rowLabel, ids, widths, filterable, freezable });
  latest.current = { value, shown, filtered, fullIndex, onChange, columns, rowKey, createRow, duplicateRow, onDeleteRow, canDeleteRow, deleteReason, deleteLabel, onActiveRowChange, onRowOpen, rowLabel, ids, widths, filterable, freezable };
  const saveWidths = useCallback(
    (next: Widths) => {
      setStored(next);
      writeWidths(storageKey, next);
    },
    [storageKey],
  );
  // Lần kéo đầu: mọi cột giữ độ rộng đang thấy (như lưới xem), chỉ cột vừa kéo đổi
  const onResize = useCallback(
    (col: number, w: number) => {
      const { ids: keys, widths: now } = latest.current;
      saveWidths({ ...Object.fromEntries(keys.map((id, i) => [id, now[i]])), [keys[col]]: clampW(w) });
    },
    [saveWidths],
  );
  const onFit = useCallback(
    (col: number) => {
      const { columns: cols, value: rows, filterable: f, freezable: n } = latest.current;
      onResize(col, fitWidths([cols[col]], rows, readFonts(), f, false, col < n ? 1 : 0)[0]);
    },
    [onResize],
  );
  const onReset = useCallback(() => saveWidths({}), [saveWidths]);
  const resize = useMemo(() => ({ manual, onResize, onFit, onReset }), [manual, onResize, onFit, onReset]);

  const activeRow = useRef<number | null>(null);
  const [activeCol, setActiveCol] = useState<number | null>(null);
  // Ô chọn gần nhất: bấm nút Thêm (ngoài các ô) thì thư viện bỏ ô đang chọn, nút vẫn cần biết chèn dưới dòng nào
  const lastCell = useRef<{ key: string | number; col: number } | null>(null);
  // Chỉ dời dòng neo khi dữ liệu đã đổi thật: màn có thể từ chối lần đổi (xóa làm mất màu cỡ), khi đó dòng neo giữ nguyên.
  // Effect của lưới con chạy trước nên ô vừa báo đổi (handleActive) đã ghi neo hợp lệ
  useEffect(() => {
    lastCell.current = keepAnchor(lastCell.current, shown, latest.current.rowKey, activeRow.current);
  }, [shown]);
  const grid = useRef<DataSheetGridRef>(null);
  // Ô đang gõ dở chưa ghi vào dòng (ô ngày chỉ ghi khi Enter, Tab hoặc rời ô): vẫn tính là chưa lưu, để tải lại trang, đóng
  // tab hay rời màn bằng phím tắt cũng được hỏi lại. Hết khi ô ghi vào dòng, chuyển ô hoặc Esc
  const [typing, setTyping] = useState(false);
  useLeaveGuard(typing);

  const grouped = columns.some((c) => c.group);
  const frozenWidth = widths.slice(0, frozenCount).reduce((s, w) => s + w, 0);
  const freezeOn = frozenCount > 0 && width >= GUTTER_W + frozenWidth + FROZEN_MIN_REST;
  /** Bỏ ô và vùng đang chọn (mở popup lọc, mở chi tiết dòng): phím gõ sau đó không tới lưới */
  const release = useCallback(() => {
    grid.current?.setSelection(null);
    grid.current?.setActiveCell(null);
  }, []);
  // Mọi cột đúng bề rộng đã tính; tiêu đề bên dưới lớp phủ ghép tên nhóm cho trình đọc màn hình
  const gridColumns = useMemo(
    () =>
      columns.map(({ group, groupKey: _key, headFilter: _filter, show: _show, align: _align, filterValue: _fv, filterLabel: _fl, filter: _f, fitExtra: _fe, ...c }, i) => {
        const w = widths[i];
        return { ...c, title: group && typeof c.title === 'string' ? `${group}: ${c.title}` : c.title, basis: w, grow: 0, shrink: 0, minWidth: w, maxWidth: w };
      }),
    [columns, widths],
  );
  // Ô tích ở popup: cột đã tích mà khung hẹp chưa ghim được thì nhắc. Ô tiêu đề của cột vừa đổi chuyển sang khung khác (gỡ, gắn lại) nên
  // popup không trả focus về nút được: trả focus cho nút của cột đó ở chỗ mới, người dùng bàn phím đi tiếp từ đó (review 5.187 M1)
  const applied = freezeOn ? frozenCount : 0;
  const headFreeze = useMemo(
    () =>
      withNarrowNotes(freeze.options, chosenFrozen, applied).map(
        (o, i): ColumnFreeze | null =>
          o && {
            ...o,
            onChange: (on: boolean) => {
              o.onChange(on);
              requestAnimationFrame(() => scrollRef.current?.querySelector<HTMLElement>(`.sheet-head2-cell[data-col="${i}"] .grid-filter-btn`)?.focus());
            },
          },
      ),
    [freeze.options, chosenFrozen, applied, scrollRef],
  );
  const layout = useMemo(
    () =>
      headLayout(
        columns.map((c, i) => ({
          title: typeof c.title === 'string' ? c.title : '',
          group: c.group,
          groupKey: c.groupKey,
          width: widths[i],
          filter: headFilters[i],
          freeze: headFreeze[i],
          className: typeof c.headerClassName === 'string' ? c.headerClassName : undefined,
        })),
      ),
    [columns, widths, headFilters, headFreeze],
  );
  // Lưới đọc lại cột số thứ tự mỗi khi tham chiếu đổi (vẽ lại cả lưới): nhãn riêng của dòng đọc qua ref để cột giữ nguyên
  const labelled = !!rowLabel;
  const freezeRef = useRef({ n: 0, w: 0, widths: NO_WIDTHS });
  const frozenWidths = useMemo(() => (freezeOn ? widths.slice(0, frozenCount) : NO_WIDTHS), [freezeOn, widths, frozenCount]);
  freezeRef.current = freezeOn ? { n: frozenCount, w: frozenWidth, widths: frozenWidths } : { n: 0, w: 0, widths: NO_WIDTHS };
  /**
   * Giữ ô (hoặc mép trái vùng chọn) ra khỏi khung cột đứng yên. Thư viện chỉ coi ô STT là phần đứng yên nên cuộn ô vừa tới sát mép ô
   * STT, nằm khuất dưới khung, gõ vào ô không thấy (review 5.69 lượt 2 N1): cuộn thêm cho ô ra khỏi khung. Ô thuộc cột đứng yên: lưới
   * về đầu, ô thật hiện đúng chỗ của khung. Chạy sau khi thư viện đã cuộn tới ô
   */
  const keepClear = useCallback(
    (col: number, selector: string) => {
      const { n, w } = freezeRef.current;
      if (!n) return;
      requestAnimationFrame(() => {
        const box = scrollRef.current?.querySelector<HTMLDivElement>('.dsg-container');
        if (!box) return;
        if (col < n) {
          box.scrollLeft = 0;
          return;
        }
        // Vị trí đích thư viện gán cho khung ô chọn (tính từ đầu lưới): khung trượt tới đó trong 0,1 giây nên không đo vị trí đang hiện
        const left = parseFloat(box.querySelector<HTMLElement>(selector)?.style.left ?? '');
        if (Number.isNaN(left)) return;
        const covered = GUTTER_W + w - (left - box.scrollLeft);
        if (covered > 0) box.scrollLeft = Math.max(0, box.scrollLeft - covered);
      });
    },
    [scrollRef],
  );
  const pickFrozen = useCallback(
    (col: number, row: number | null, extend: boolean) => {
      const g = grid.current;
      const box = scrollRef.current?.querySelector<HTMLDivElement>('.dsg-container');
      const last = latest.current.shown.length - 1;
      if (!g || last < 0) return;
      const top = box?.scrollTop;
      if (row == null) g.setSelection({ min: { col, row: 0 }, max: { col, row: last } });
      else if (extend && g.activeCell) g.setSelection({ min: { col: g.activeCell.col, row: g.activeCell.row }, max: { col, row } });
      else g.setActiveCell({ col, row });
      // Về đầu để ô thật hiện ra; chọn cả cột thì thư viện cuộn lên dòng đầu, giữ chỗ đang xem như khi bấm tiêu đề của thư viện
      requestAnimationFrame(() => {
        if (!box) return;
        box.scrollLeft = 0;
        if (row == null && top != null) box.scrollTop = top;
      });
    },
    [scrollRef],
  );
  const frozenCols = useMemo(() => (freezeOn ? columns.slice(0, frozenCount) : null), [freezeOn, columns, frozenCount]);
  /** Nhãn ô STT: nhãn riêng của màn, không thì số dòng (đang lọc: số dòng gốc) */
  const rowNo = useCallback(
    (rowData: T, rowIndex: number) => {
      const { rowLabel: label, fullIndex: full, rowKey: key } = latest.current;
      return label?.(rowData, rowIndex) ?? indexOffset + (full?.get(key(rowData)) ?? rowIndex) + 1;
    },
    [indexOffset],
  );
  const gutter = useMemo(() => {
    if (frozenCols)
      return {
        ...GUTTER,
        title: (
          <>
            <div className="dsg-corner-indicator" />
            <FrozenCells cols={frozenCols} widths={frozenWidths} onPick={pickFrozen} />
          </>
        ),
        // Cột của khung đọc qua ref như nhãn STT: ô vẽ lại theo dữ liệu mới nhất
        component: ({ rowData, rowIndex }: CellProps<T, unknown>) => (
          <>
            <span className="sheet-text">{rowNo(rowData, rowIndex)}</span>
            <FrozenCells cols={latest.current.columns.slice(0, freezeRef.current.n)} widths={freezeRef.current.widths} rowData={rowData} rowIndex={rowIndex} onPick={pickFrozen} />
          </>
        ),
      };
    return indexOffset || labelled || filtered ? { ...GUTTER, component: ({ rowData, rowIndex }: CellProps<T, unknown>) => <span className="sheet-text">{rowNo(rowData, rowIndex)}</span> } : GUTTER;
  }, [indexOffset, labelled, filtered, frozenCols, frozenWidths, pickFrozen, rowNo]);
  // Lưới bản động gọi lại hàm này với cùng ô mỗi khi cột đổi (dữ liệu của cột tải về sau): chỉ xử lý khi ô thật sự đổi, không thì
  // cờ đang gõ dở bị tắt và chặn rời màn mất tác dụng
  const reported = useRef<{ row: number; col: number } | null>(null);
  const handleActive = useCallback(({ cell }: { cell: { row: number; col: number } | null }) => {
    const prev = reported.current;
    if (prev === cell || (prev && cell && prev.row === cell.row && prev.col === cell.col)) return;
    reported.current = cell ? { row: cell.row, col: cell.col } : null;
    activeRow.current = cell?.row ?? null;
    // Tiêu đề của cột đang chọn đổi màu như tiêu đề của thư viện (nằm dưới lớp tiêu đề phủ)
    setActiveCol(cell?.col ?? null);
    if (cell) keepClear(cell.col, '.dsg-active-cell');
    setTyping(false);
    const { onActiveRowChange: emit, shown: rows, rowKey: key } = latest.current;
    const row = cell ? rows[cell.row] : undefined;
    if (row === undefined || !cell) return;
    lastCell.current = { key: key(row), col: cell.col };
    emit?.(row);
  }, [keepClear]);
  // Mở rộng vùng chọn sang trái (Shift + mũi tên, Shift + Tab): mép trái vùng chọn cũng không được khuất dưới khung cột đứng yên
  const handleSelection = useCallback(
    ({ selection }: { selection: { min: { col: number } } | null }) => {
      if (selection) keepClear(selection.min.col, '.dsg-selection-rect');
    },
    [keepClear],
  );
  const rowClassName = useMemo(
    () => (selectedKey == null ? undefined : ({ rowData }: { rowData: T }) => (latest.current.rowKey(rowData) === selectedKey ? 'sheet-row-selected' : undefined)),
    [selectedKey],
  );
  // Ô nhập được thì bấm đúp là sửa ô; ô chỉ xem (thư viện gắn dsg-cell-disabled) và cột số thứ tự thì mở dòng
  const openRow = (e: MouseEvent<HTMLDivElement>) => {
    const { onRowOpen: open, shown: rows } = latest.current;
    const target = e.target as HTMLElement;
    if (!open || activeRow.current == null || target.closest('.dsg-row-header')) return;
    if (!target.closest('.dsg-cell-disabled, .dsg-cell-gutter')) return;
    const row = rows[activeRow.current];
    if (!row) return;
    // Thư viện nghe phím, chép, dán trên cả trang khi còn ô đang chọn: bỏ ô đang chọn để phím trong popup vừa mở không
    // di chuyển hay xóa ô của lưới bên dưới
    release();
    open(row);
  };
  // Khung cột đứng yên chỉ hiện khi đã cuộn ngang: đặt thẳng thuộc tính lên khung, không vẽ lại lưới mỗi lần cuộn
  useEffect(() => {
    const fill = scrollRef.current;
    const box = fill?.querySelector<HTMLDivElement>('.dsg-container');
    if (!freezeOn || !drawn || !fill || !box) return;
    const mark = () => fill.toggleAttribute('data-scrolled', box.scrollLeft > 0);
    mark();
    box.addEventListener('scroll', mark, { passive: true });
    return () => {
      box.removeEventListener('scroll', mark);
      fill.removeAttribute('data-scrolled');
    };
  }, [freezeOn, drawn, scrollRef]);

  // Đang lọc: lưới chỉ có các dòng đang hiện, bản sửa ghép lại vào toàn bộ dòng (dòng ẩn giữ nguyên)
  const handleChange = useCallback((next: T[]) => {
    setTyping(false);
    const { value: all, shown: before, filtered: on, onChange: emit, rowKey: key, canDeleteRow: canDelete, deleteReason: reason } = latest.current;
    // Ô nhập trả lại đúng giá trị cũ (rời ô không sửa gì; React StrictMode chạy hiệu ứng của ô hai lần lúc dựng lưới): không báo đổi, phiếu
    // vừa mở không bị coi là "có thay đổi chưa lưu"
    if (next.length === before.length && next.every((r, i) => sameRow(r, before[i]))) return;
    const blocked = canDelete ? blockedDeletes(before, next, key, canDelete) : [];
    if (blocked.length) {
      toastWarn(reason ? reason(blocked[0]) : `${blocked.length} dòng không xóa được.`, 'Chưa xóa được');
      return;
    }
    emit(on ? mergeShown(all, before, next, key) : next);
  }, []);

  // Cột nút xóa dính bên phải. Lưới số dòng cố định (thư viện khóa xóa dòng) thì nút gọi hàm xóa của màn; đang lọc (thư viện cũng khóa
  // xóa dòng) thì bỏ dòng khỏi các dòng đang hiện
  const stickyRight = useMemo(
    () =>
      !deletable
        ? undefined
        : {
            basis: DELETE_W,
            grow: 0,
            shrink: 0,
            component: ({ rowData, deleteRow }: CellProps<T, unknown>) => {
              const allowed = latest.current.canDeleteRow?.(rowData) ?? true;
              const label = allowed ? (latest.current.deleteLabel ?? 'Xóa dòng') : (latest.current.deleteReason?.(rowData) ?? 'Dòng này không xóa được');
              const remove = fixedRows
                ? () => latest.current.onDeleteRow?.(rowData)
                : () => {
                    const { filtered: on, shown: rows, rowKey: key } = latest.current;
                    if (on) handleChange(rows.filter((r) => key(r) !== key(rowData)));
                    else deleteRow();
                  };
              // data-disabled thay cho disabled: nút vẫn nhận rê chuột, chạm và Tab để hiện lý do
              return (
                <Tooltip label={label} openDelay={300} multiline maw={260}>
                  <ActionIcon variant="subtle" color="red" size="md" m="auto" aria-label={label} data-disabled={!allowed || undefined} aria-disabled={!allowed || undefined} onClick={allowed ? remove : undefined}>
                    <IconTrash size={15} />
                  </ActionIcon>
                </Tooltip>
              );
            },
          },
    [deletable, fixedRows, handleChange],
  );
  const gridRowKey = useCallback(({ rowData }: { rowData: T }) => String(latest.current.rowKey(rowData)), []);
  const gridDuplicate = useCallback(({ rowData }: { rowData: T }) => latest.current.duplicateRow?.(rowData) ?? { ...rowData }, []);
  const gridCreate = useCallback(() => latest.current.createRow!(), []);
  // Hàm chèn đọc dữ liệu mới nhất qua ref để addRowsComponent giữ nguyên tham chiếu: tham chiếu mới thì thư viện dựng lại nút Thêm
  // (mất số dòng đang gõ)
  const addRows = useMemo(() => {
    if (!addAtActive) return AddRows;
    const insert = (count: number) => {
      const { value: rows, columns: cols, rowKey: key, createRow: create, onChange: emit } = latest.current;
      const at = lastCell.current ? rows.findIndex((r) => key(r) === lastCell.current?.key) : -1;
      if (at < 0 || !create) {
        toastWarn('Chọn một ô của dòng cần thêm rồi bấm Thêm: dòng mới chép thông tin của dòng đó và nằm ngay dưới.', 'Chưa chọn dòng');
        return;
      }
      const added = Array.from({ length: Math.max(1, count) }, () => create());
      emit([...rows.slice(0, at + 1), ...added, ...rows.slice(at + 1)]);
      // Chọn ô nhập được đầu tiên của dòng mới (ô chỉ đọc như màu, cỡ chép từ dòng gốc thì bỏ qua)
      const open = cols.findIndex((c) => !(typeof c.disabled === 'function' ? c.disabled({ rowData: added[0], rowIndex: at + 1 }) : c.disabled));
      const col = open >= 0 ? open : (lastCell.current?.col ?? 0);
      // Chọn ô ở dòng mới sau khi lưới nhận dữ liệu mới
      requestAnimationFrame(() => grid.current?.setActiveCell({ col, row: at + 1 }));
    };
    return (p: AddRowsComponentProps) => <AddRowsBase {...p} addRows={(n) => insert(n ?? 1)} />;
  }, [addAtActive]);

  // Enter trong ô của lưới không được gửi form chứa lưới (popup Thêm PO): ô "Thêm N dòng", Shift+Enter khi đang sửa ô
  const stopFormSubmit = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
  };
  // Gõ trong ô chữ, số, ngày của lưới. Không tính chữ tìm của ô chọn (chuyền, trạng thái: chọn xong mới ghi, chữ tìm không
  // phải dữ liệu) và ô tìm của popup lọc (nằm ngoài lưới trong DOM dù cùng cây React)
  const markTyping = (e: FormEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement && e.target.matches('.dsg-container input.dsg-input')) setTyping(true);
  };
  const locked = fixedRows || filtered;
  // fitRows: chiều cao khung lưới = tiêu đề + số dòng (nhiều nhất fitRows; lưới không thêm dòng được thì ít nhất 1) + dòng "Thêm dòng" + thanh cuộn ngang + viền
  const fitHeight =
    fitRows && !showEmpty
      ? (grouped ? HEAD2 : HEAD) + Math.max(locked ? 1 : 0, Math.min(shown.length, fitRows)) * ROW_H + (locked ? 0 : 46) + (scroll.overflow ? 12 : 0) + 2
      : undefined;

  return (
    <div
      className="sheet-wrap"
      // Chiều cao dòng cho CSS (ô gộp dời chữ lên nửa dòng)
      style={{ '--sheet-row-h': `${ROW_H}px` } as CSSProperties}
      role="region"
      aria-label={label}
      onKeyDown={stopFormSubmit}
      onKeyDownCapture={(e) => e.key === 'Escape' && setTyping(false)}
      onInputCapture={markTyping}
      onDoubleClick={onRowOpen ? openRow : undefined}
    >
      <div ref={ref} className="sheet-body" style={fitHeight ? { flex: 'none', height: fitHeight } : undefined}>
        {showEmpty ? (
          <div className="grid-empty">{empty}</div>
        ) : (
          height > 0 && (
            // Lưới nằm tuyệt đối trong khung: chiều cao lưới không đẩy ngược chiều cao khung (vòng lặp đo kích thước)
            <div ref={scroll.fillRef} className="sheet-fill">
              <SheetHeader
                layout={layout}
                height={grouped ? HEAD2 : HEAD}
                host={scroll.fillRef}
                release={release}
                frozenCount={freezeOn ? frozenCount : 0}
                frozenWidth={freezeOn ? frozenWidth : 0}
                activeCol={activeCol}
                rightWidth={deletable ? DELETE_W : 0}
                resize={resize}
              />
              {/* Bản động: đọc lại columns, rowClassName, gutterColumn… khi tham chiếu đổi (bản tĩnh chỉ đọc lần vẽ đầu nên vạch
                  dòng chọn, ô lỗi tính sau không hiện). Cột đổi thì thư viện xử lý lại cột, gắn lại trình nghe phím: giữ tham chiếu ổn định */}
              <DynamicDataSheetGrid<T>
                ref={grid}
                className="sheet-root"
                value={shown}
                onChange={handleChange}
                columns={gridColumns}
                rowKey={gridRowKey}
                height={height - (locked ? 0 : 46) - (scroll.overflow ? 12 : 0)}
                rowHeight={ROW_H}
                headerRowHeight={grouped ? HEAD2 : HEAD}
                gutterColumn={gutter}
                onActiveCellChange={handleActive}
                onSelectionChange={freezeOn ? handleSelection : undefined}
                rowClassName={rowClassName}
                stickyRightColumn={stickyRight}
                lockRows={locked}
                createRow={fixedRows ? undefined : gridCreate}
                duplicateRow={gridDuplicate}
                addRowsComponent={locked ? false : addRows}
                contextMenuComponent={ContextMenu}
              />
              <div ref={scroll.barRef} className="sheet-hscroll" hidden={!scroll.overflow} aria-hidden tabIndex={-1}>
                <div style={{ width: scroll.scrollWidth, height: 1 }} />
              </div>
            </div>
          )
        )}
      </div>
      {filtered && (
        <div className="sheet-filter-note" role="status">
          <Text size="xs">
            Lọc theo cột: {filterNames.join(', ')}. Hiện {shown.length}/{value.length} dòng; đang lọc thì không thêm dòng, không dán quá cuối lưới.
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={clearFilters}>
            Xóa lọc
          </Button>
        </div>
      )}
      {footer}
      <Text size="xs" c="dimmed" className="sheet-hint">
        {hint ?? <>Dán từ Excel: chọn ô đầu rồi Ctrl+V. Kéo ô vuông nhỏ ở góc vùng chọn để điền xuống.{locked ? '' : ' Chuột phải để chèn, nhân bản hoặc xóa dòng.'}</>}
      </Text>
    </div>
  );
}
