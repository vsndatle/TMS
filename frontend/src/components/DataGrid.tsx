import { ActionIcon, Button, Checkbox, Loader, Stack, Text, Tooltip } from '@mantine/core';
import { IconArrowAutofitWidth, IconArrowsSort, IconSortAscending, IconSortDescending } from '@tabler/icons-react';
import { Fragment, memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { ColumnFilter, ColumnFilters, FilterValue, LoadValues } from '../lib/columnFilter';
import { clampW, MAX_W, MIN_W, readWidths, writeWidths, type Widths } from '../lib/columnWidths';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../lib/format';
import { ColumnFreezeContext, FROZEN_MIN_REST, leadingUngrouped, useColumnFreeze, withNarrowNotes } from '../lib/frozenColumns';
import { ColumnFilterButton, ColumnFreezeButton } from './ColumnFilter';

export type CellFormat = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'code';

export interface Column<T> {
  key: string;
  title: string;
  width?: number;
  minWidth?: number;
  /** Chữ dài hơn bề rộng này bị cắt kèm dấu "…", rê chuột xem đủ (tên khách hàng, tên sản phẩm). */
  maxWidth?: number;
  align?: 'left' | 'right' | 'center';
  format?: CellFormat;
  /** Tham số sort gửi server (trường JSON); không có thì cột không sắp xếp được. */
  sortKey?: string;
  /** Trường lọc theo giá trị (nút mũi tên trên tiêu đề, quyết định 11.2); máy chủ phải có trường này trong danh sách trắng của màn. */
  filterKey?: string;
  /** Chữ của một giá trị trong popup lọc (tên trạng thái, tên chuyền...); mặc định định dạng theo `format`. */
  filterLabel?: (v: string | number) => string;
  /** Tiêu đề nhóm ở tầng trên: các cột kề nhau cùng nhóm có chung một ô tiêu đề (ví dụ bước chuẩn bị › KH, TH). */
  group?: string;
  render?: (row: T) => ReactNode;
  /**
   * Bảng lọc tại máy (`useLocalGrid`, task 5.86): giá trị của ô để lọc. Mặc định là giá trị của `key`; cột có `render` mà không có
   * hàm này thì không có nút lọc (cột nút thao tác, ảnh)
   */
  filterValue?: (row: T) => FilterValue;
  /** Bảng lọc tại máy: `false` là cột không có nút lọc (cột giá, cột nhạy cảm theo quyết định 11.2) */
  filter?: false;
  /**
   * Gộp ô theo dòng như ô merge của Excel: số dòng ô này phủ (>1), 0 là ô đã gộp vào dòng trên (không vẽ); mặc định 1. Các dòng
   * của khối phải liền nhau theo thứ tự `rows` (lưới không tự sắp xếp); dòng được memo nên số dòng gộp đổi thì `columns` cũng
   * phải đổi (dựng cột trong useMemo phụ thuộc cách gộp).
   */
  rowSpan?: (row: T) => number;
}

export interface DataGridProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  error?: string | null;
  /** Có thì dòng báo lỗi tải kèm nút "Thử lại" */
  onRetry?: () => void;
  empty?: ReactNode;
  /** STT bắt đầu từ (page - 1) * pageSize + 1 */
  indexOffset?: number;
  sort?: string;
  onSort?: (sort: string) => void;
  /** Bộ lọc theo cột đang áp (trên URL); cùng `onColumnFilter` và `loadValues` thì cột có `filterKey` có nút lọc. */
  columnFilters?: ColumnFilters;
  onColumnFilter?: (field: string, filter: ColumnFilter | null) => void;
  /** Lấy giá trị của một cột từ DB cho popup lọc */
  loadValues?: LoadValues;
  selectedKey?: string | number | null;
  /** `mods`: phím Shift, Ctrl, Cmd lúc bấm (task 5.142: màn chọn nhiều dòng bằng Shift, Ctrl); màn không cần thì bỏ qua */
  onRowClick?: (row: T, mods: RowClickMods) => void;
  onRowDoubleClick?: (row: T) => void;
  /** Cột chọn nhiều dòng (ô "Chọn" trong mô tả giao diện); Shift + bấm ô chọn: chọn (bỏ chọn) cả dải từ ô bấm trước (task 5.142) */
  checked?: (string | number)[];
  onCheck?: (keys: (string | number)[]) => void;
  /**
   * Chọn dòng kiểu danh sách chọn (popup Lấy dữ liệu): bấm vào dòng là tích hoặc bỏ tích, giữ chuột kéo qua nhiều dòng để tích cả dải,
   * Shift + bấm tích cả dải từ dòng bấm trước. Cần `checked`, `onCheck`. Lưới có cột chọn thì Ctrl+A (khi đang ở trong lưới) tích mọi
   * dòng đang hiện, kể cả khi không bật chế độ này
   */
  pickRows?: boolean;
  /** Tên đọc của ô tích một dòng (mặc định "Chọn dòng N") và của ô chọn tất cả (mặc định "Chọn tất cả") */
  checkLabel?: (row: T) => string;
  checkAllLabel?: string;
  /**
   * STT của dòng thay cho thứ tự đang hiện, ví dụ số dòng trong cả bảng khi màn đang lọc (task 5.86.6); null: ô STT trống (dòng con của dạng
   * cây, task 5.213)
   */
  indexOf?: (row: T, i: number) => number | null;
  footer?: ReactNode;
  /** Lưới kéo dài hết chiều cao còn lại của trang (mô tả giao diện: lưới full đến chân trang) */
  fill?: boolean;
  dense?: boolean;
  label: string;
  /** Khóa lưu độ rộng cột người dùng đã kéo (trên trình duyệt này); mặc định theo `label`. */
  widthKey?: string;
  /**
   * Số cột dữ liệu đầu (cùng cột STT, cột chọn) đứng yên khi cuộn ngang, như Freeze Panes của Excel (task 5.86). Từ task 5.187 là mặc
   * định của màn: người xem chọn lại ở popup trên tiêu đề cột ("Cố định cột này và các cột bên trái"), lưu trên trình duyệt theo
   * `widthKey` (không có thì `label`)
   */
  frozen?: number;
  /**
   * Dòng tiêu đề nhóm trải hết bề ngang, vẽ trước dòng `row` khi hàm trả nội dung (`prev`: dòng đang hiện liền trên). Tính theo dòng
   * đang hiện nên lọc bớt dòng thì tiêu đề nhóm vẫn đứng trước dòng đầu tiên còn lại của nhóm (task 5.86)
   */
  groupRow?: (row: T, prev: T | undefined) => ReactNode;
  /** Dòng phụ trải hết bề ngang ngay dưới dòng `row` (dòng lỗi, ghi chú) khi hàm trả nội dung (task 5.86) */
  detailRow?: (row: T) => ReactNode;
  /**
   * Dòng tổng nằm trong phần tiêu đề, ngay dưới tiêu đề cột: ô theo khóa cột, dính khi cuộn dọc, ô của cột ghim đứng yên khi cuộn ngang
   * (task 5.95). Không có thì không vẽ
   */
  summary?: Partial<Record<string, ReactNode>>;
  /**
   * Dòng không vẽ (nhóm đang thu gọn, task 5.95) nhưng vẫn tính cho `groupRow`, STT: tiêu đề nhóm vẫn đứng ở chỗ dòng đầu của nhóm. Dòng
   * nhận Tab chọn trong các dòng còn vẽ. Không dùng cùng cột `rowSpan` (ẩn dòng đầu của khối thì mất ô gộp); ô "Chọn tất cả" vẫn tính cả
   * dòng không vẽ (review 5.95 L1)
   */
  hiddenRow?: (row: T) => boolean;
}

/** Gắn chữ hiển thị cho giá trị trong popup lọc khi chữ đó lấy từ dữ liệu tải sau (tên chi nhánh, tên chuyền theo mã). */
export function withFilterLabels<T>(columns: Column<T>[], labels: Record<string, (v: string | number) => string>): Column<T>[] {
  return columns.map((c) => (labels[c.key] ? { ...c, filterLabel: labels[c.key] } : c));
}

const cell = (row: object, key: string) => (row as Record<string, unknown>)[key];

function formatValue(value: unknown, format: CellFormat | undefined): ReactNode {
  if (value == null || value === '') return <span className="cell-empty">–</span>;
  switch (format) {
    case 'number':
      return fmtNum(value as number);
    case 'money':
      return fmtMoney(value as number);
    case 'date':
      return fmtDate(value as string);
    case 'datetime':
      return fmtDateTime(value as string);
    case 'code':
      return <span className="cell-code">{String(value)}</span>;
    default:
      return String(value);
  }
}

/** Chữ thuần của ô (để rê chuột xem đủ khi cột bị kéo hẹp); ô bị che, ô trống thì không có. */
function plainText(value: unknown, format: CellFormat | undefined): string | undefined {
  if (value == null || value === '' || typeof value === 'object') return undefined;
  if (format === 'number') return fmtNum(value);
  if (format === 'money') return fmtMoney(typeof value === 'number' ? value : Number(value));
  if (format === 'date') return fmtDate(String(value));
  if (format === 'datetime') return fmtDateTime(String(value));
  return String(value);
}

/** Chữ của một giá trị trong popup lọc: cột ngày giờ lọc theo ngày. Một hàm cho mỗi kiểu (nút lọc memo so theo hàm). */
const filterLabels = new Map<CellFormat | undefined, (v: Exclude<FilterValue, null>) => string>();
export function defaultFilterLabel(format: CellFormat | undefined) {
  let label = filterLabels.get(format);
  if (!label) {
    label = (v) => (format === 'date' || format === 'datetime' ? fmtDate(String(v)) : format === 'number' || format === 'money' ? fmtNum(v) : String(v));
    filterLabels.set(format, label);
  }
  return label;
}

const alignOf = (c: { align?: 'left' | 'right' | 'center'; format?: CellFormat }) => c.align ?? (c.format === 'number' || c.format === 'money' ? 'right' : 'left');

/**
 * Mũi tên lên/xuống chuyển sang dòng dữ liệu kề (dòng dữ liệu nào cũng có tabindex 0 hoặc -1; dòng báo lỗi, báo rỗng, dòng nhóm, dòng
 * phụ thì không, nên bỏ qua)
 */
function moveFocus(e: KeyboardEvent<HTMLTableRowElement>, dir: 1 | -1) {
  e.preventDefault();
  let next = (dir === 1 ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling) as HTMLElement | null;
  while (next && !next.hasAttribute('tabindex')) next = (dir === 1 ? next.nextElementSibling : next.previousElementSibling) as HTMLElement | null;
  next?.focus();
}

/** Ô gõ chữ: Ctrl+A ở đây là chọn hết chữ, không phải chọn mọi dòng */
export const isTextTarget = (target: EventTarget) => target instanceof Element && !!target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]');

/** Bấm đúp trên ô nhập, nút trong ô (bảng có ô nhập, task 5.86) là thao tác của ô đó, không mở dòng (phím đã chỉ tính khi dòng nhận focus) */
const fromControl = (target: EventTarget) =>
  target instanceof Element && !!target.closest('input, textarea, select, button, a, label, [role="combobox"], [role="checkbox"], [role="switch"], [contenteditable="true"]');

/** Vị trí đứng yên của cột ghim (`frozen`): khóa cột (`__check`, `__index` hoặc `key`) → khoảng cách tới mép trái */
type StickyLefts = Record<string, number>;
const stickyStyle = (lefts: StickyLefts | null, key: string): CSSProperties | undefined => (lefts && lefts[key] != null ? { position: 'sticky', left: lefts[key] } : undefined);

/** Phím bổ trợ lúc bấm dòng */
export interface RowClickMods {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}
const modsOf = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): RowClickMods => ({ shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey });

/** Thao tác trên dòng, ổn định qua các lần vẽ (đọc hàm mới nhất của trang qua ref) */
interface RowEvents<T> {
  click: (row: T, mods: RowClickMods) => void;
  open: (row: T) => void;
  enter: (row: T) => void;
  toggle: (key: string | number, shift: boolean) => void;
  /** Chế độ `pickRows`: nhấn chuột trên dòng (bắt đầu kéo chọn), rê sang dòng khác khi đang giữ chuột */
  pickStart: (key: string | number) => void;
  pickOver: (key: string | number, buttons: number) => void;
}

interface RowProps<T> {
  row: T;
  rowKey: string | number;
  /** Số thứ tự hiện ở cột STT */
  index: number | null;
  columns: Column<T>[];
  selected: boolean;
  tabbable: boolean;
  clickable: boolean;
  hasClick: boolean;
  hasOpen: boolean;
  /** Ô chọn của dòng; undefined: lưới không có cột chọn */
  check: boolean | undefined;
  /** Chế độ `pickRows`: bấm, kéo chuột trên dòng để tích */
  pick: boolean;
  checkLabel: string | undefined;
  fixed: boolean;
  /** Cột ghim: vị trí đứng yên theo khóa cột; null: không ghim */
  lefts: StickyLefts | null;
  /** Khóa cột ghim cuối (vạch ở mép phải); không lấy từ thứ tự khóa của `lefts`: khóa dạng số (cỡ "28", ngày "1") bị xếp lên trước */
  lastFrozen: string | undefined;
  events: RowEvents<T>;
}

function GridRowView<T extends object>({ row: r, rowKey: k, index, columns, selected, tabbable, clickable, hasClick, hasOpen, check, pick, checkLabel, fixed, lefts, lastFrozen, events }: RowProps<T>) {
  return (
    <tr
      data-selected={selected || undefined}
      data-checked={check || undefined}
      aria-current={selected ? 'true' : undefined}
      aria-selected={pick ? !!check : undefined}
      data-clickable={clickable || undefined}
      onClick={hasClick ? (e) => events.click(r, modsOf(e)) : undefined}
      // Shift + bấm dòng (chọn nhiều dòng) không bôi đen chữ giữa hai lần bấm. Chế độ chọn: nhấn chuột là bắt đầu kéo chọn, không bôi đen
      // chữ khi kéo; dòng vẫn nhận focus để dùng phím (Ctrl+A, mũi tên, phím cách)
      onMouseDown={
        pick
          ? (e) => {
              if (e.button !== 0 || fromControl(e.target)) return;
              e.preventDefault();
              e.currentTarget.focus({ preventScroll: true });
              if (!e.shiftKey && !e.ctrlKey && !e.metaKey) events.pickStart(k);
            }
          : hasClick
            ? (e) => e.shiftKey && !fromControl(e.target) && e.preventDefault()
            : undefined
      }
      onMouseEnter={pick ? (e) => events.pickOver(k, e.buttons) : undefined}
      onDoubleClick={hasOpen ? (e) => !fromControl(e.target) && events.open(r) : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter') events.enter(r);
              if (e.key === ' ' && hasClick) {
                e.preventDefault();
                events.click(r, modsOf(e));
              }
              if (e.key === 'ArrowDown') moveFocus(e, 1);
              if (e.key === 'ArrowUp') moveFocus(e, -1);
            }
          : undefined
      }
      tabIndex={clickable ? (tabbable ? 0 : -1) : undefined}
    >
      {check !== undefined && (
        // Bấm cả ô (không chỉ ô tích 16px) để chọn: dễ trúng, nhất là trên điện thoại
        <td
          className="grid-check"
          style={stickyStyle(lefts, '__check')}
          data-frozen={lefts?.__check != null || undefined}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) events.toggle(k, e.shiftKey);
          }}
        >
          {/* Ô tích đổi theo sự kiện click (React): đọc Shift từ sự kiện gốc để chọn cả dải */}
          <Checkbox size="sm" aria-label={checkLabel ?? (index === null ? 'Chọn dòng' : `Chọn dòng ${index}`)} checked={check} onChange={(e) => events.toggle(k, !!(e.nativeEvent as MouseEvent).shiftKey)} />
        </td>
      )}
      <td className="grid-index" style={stickyStyle(lefts, '__index')} data-frozen={lefts?.__index != null || undefined} data-frozen-last={lastFrozen === '__index' || undefined}>
        {index}
      </td>
      {columns.map((c) => {
        const span = c.rowSpan?.(r) ?? 1;
        if (span === 0) return null;
        const v = cell(r, c.key);
        const content = c.render ? c.render(r) : formatValue(v, c.format);
        return (
          <td
            key={c.key}
            data-col={c.key}
            rowSpan={span > 1 ? span : undefined}
            data-merged={span > 1 || undefined}
            data-frozen={lefts?.[c.key] != null || undefined}
            data-frozen-last={lastFrozen === c.key || undefined}
            style={{ textAlign: alignOf(c), ...stickyStyle(lefts, c.key) }}
            data-num={c.format === 'number' || c.format === 'money' || undefined}
            // Cột đã kéo hẹp: chữ bị cắt ở mép ô, rê chuột xem đủ
            title={fixed && !c.render ? plainText(v, c.format) : undefined}
          >
            {c.maxWidth && !fixed ? (
              <span className="cell-clip" style={{ maxWidth: c.maxWidth }} title={typeof v === 'string' ? v : undefined}>
                {content}
              </span>
            ) : (
              content
            )}
          </td>
        );
      })}
      {fixed && <td className="grid-filler" aria-hidden />}
    </tr>
  );
}

/**
 * Một dòng của lưới, chỉ vẽ lại khi dữ liệu dòng, trạng thái chọn hay tích, cột hoặc kiểu độ rộng đổi. Trang render lại
 * (gõ lọc, mở popup, cờ đang tải) thì không vẽ lại 100 dòng × mọi cột. Cột phải ổn định (khai báo ở cấp module hoặc
 * `useMemo`); cột có `render` đọc dữ liệu ngoài dòng thì `columns` phải đổi khi dữ liệu đó đổi.
 */
const GridRow = memo(GridRowView) as typeof GridRowView;

// ---------- Độ rộng cột ----------

const INDEX_W = 48;
// Cột STT rộng thêm khi đã kéo cột để chứa nút "Đặt lại độ rộng cột"
const INDEX_W_CUSTOM = 76;
const CHECK_W = 36;

const setRef = <E,>(map: Map<string, E>, key: string, el: E | null) => {
  if (el) map.set(key, el);
  else map.delete(key);
};

/**
 * Lưới dữ liệu dùng chung của các màn danh sách (chép từ MES): tiêu đề dính, cuộn dọc và ngang, chọn dòng, đúp chuột mở chi tiết.
 * Kéo mép phải tiêu đề để đổi độ rộng cột (bấm đúp: vừa nội dung); cột có `filterKey` có nút mũi tên mở popup lọc theo giá trị
 * (`LocalDataGrid`: lọc tại máy). Mũi tên trên tiêu đề cột còn có ô "Cố định cột", như Freeze Panes của Excel.
 */
export function DataGrid<T extends object>(props: DataGridProps<T>) {
  const { columns, rows, rowKey, loading, error, onRetry, empty, indexOffset = 0, sort, onSort, columnFilters, onColumnFilter, loadValues, selectedKey, onRowClick, onRowDoubleClick, checked, onCheck, pickRows, checkLabel, checkAllLabel, indexOf, footer, fill, dense, label, widthKey, frozen = 0, groupRow, detailRow, summary, hiddenRow } = props;
  const visible = columns;
  const pick = !!(pickRows && onCheck && checked);
  const [sortField, sortDir] = (sort ?? '').split(':');
  const allKeys = rows.map(rowKey);
  const checkedSet = useMemo(() => new Set(checked ?? []), [checked]);
  const allChecked = !!checked && allKeys.length > 0 && allKeys.every((k) => checkedSet.has(k));
  const someChecked = !!checked && allKeys.some((k) => checkedSet.has(k));
  const clickable = !!(onRowClick || onRowDoubleClick || pick);
  // Chỉ một dòng nhận Tab (dòng đang chọn, chưa chọn thì dòng đầu); mũi tên lên/xuống chuyển dòng. Lưới 50 dòng không còn là 50 lần Tab.
  // Dòng không vẽ (`hiddenRow`) không nhận được Tab
  const shownKeys = hiddenRow ? rows.filter((r) => !hiddenRow(r)).map(rowKey) : allKeys;
  const tabKey = selectedKey != null && shownKeys.includes(selectedKey) ? selectedKey : shownKeys[0];
  // Hàm do trang truyền vào thường viết tại chỗ: dòng gọi qua ref để prop của dòng giữ nguyên, dòng không đổi không vẽ lại
  const handlers = useRef({ onRowClick, onRowDoubleClick, onCheck, checked, onColumnFilter, shownKeys, pick, rowKey });
  handlers.current = { onRowClick, onRowDoubleClick, onCheck, checked, onColumnFilter, shownKeys, pick, rowKey };
  // Ô chọn bấm gần nhất: Shift + bấm ô khác chọn (bỏ chọn) cả dải giữa hai ô theo thứ tự dòng đang hiện
  const checkAnchor = useRef<string | number | null>(null);
  // Kéo chọn (`pickRows`): dòng nhấn chuột, tích hay bỏ tích (ngược trạng thái dòng đó), các dòng đã tích lúc bắt đầu kéo. Đã rê sang dòng
  // khác thì lần "click" lúc thả chuột không đảo dòng thêm lần nữa
  const pickDrag = useRef<{ anchor: string | number; on: boolean; base: (string | number)[] } | null>(null);
  const pickMoved = useRef(false);
  // Hàm đổi bộ lọc của từng cột, ổn định qua các lần vẽ (nút lọc memo)
  const filterChange = useRef(new Map<string, (f: ColumnFilter | null) => void>());
  const onFilterChange = (field: string) => {
    let fn = filterChange.current.get(field);
    if (!fn) {
      fn = (f) => handlers.current.onColumnFilter?.(field, f);
      filterChange.current.set(field, fn);
    }
    return fn;
  };
  const events = useMemo<RowEvents<T>>(() => {
    const toggle = (k: string | number, shift: boolean) => {
      const { checked: list, onCheck: emit, shownKeys: keys } = handlers.current;
      if (!list || !emit) return;
      const on = !list.includes(k);
      const from = checkAnchor.current == null ? -1 : keys.indexOf(checkAnchor.current);
      const to = keys.indexOf(k);
      checkAnchor.current = k;
      if (!shift || from < 0 || to < 0) return emit(on ? [...list, k] : list.filter((x) => x !== k));
      // Shift: cả dải giữa ô bấm trước và ô này nhận trạng thái mới của ô này (như Gmail)
      const range = new Set(keys.slice(Math.min(from, to), Math.max(from, to) + 1));
      emit(on ? [...new Set([...list, ...range])] : list.filter((x) => !range.has(x)));
    };
    return {
      click: (r, mods) => {
        const h = handlers.current;
        if (!h.pick) return h.onRowClick?.(r, mods);
        // Vừa kéo chọn xong: dải đã tích lúc rê chuột, lần "click" lúc thả chuột không đảo dòng thêm lần nữa
        if (pickMoved.current) {
          pickMoved.current = false;
          return;
        }
        toggle(h.rowKey(r), mods.shiftKey);
      },
      open: (r) => handlers.current.onRowDoubleClick?.(r),
      enter: (r) => {
        const h = handlers.current;
        if (h.onRowDoubleClick) h.onRowDoubleClick(r);
        else h.onRowClick?.(r, { shiftKey: false, ctrlKey: false, metaKey: false });
      },
      toggle,
      pickStart: (k) => {
        const list = handlers.current.checked;
        if (!list) return;
        pickDrag.current = { anchor: k, on: !list.includes(k), base: list };
        pickMoved.current = false;
        document.addEventListener('mouseup', () => (pickDrag.current = null), { once: true });
      },
      pickOver: (k, buttons) => {
        const d = pickDrag.current;
        const { onCheck: emit, shownKeys: keys } = handlers.current;
        if (!d || !emit) return;
        // Đã thả chuột ngoài cửa sổ (không nhận mouseup): thôi kéo
        if (!(buttons & 1)) {
          pickDrag.current = null;
          return;
        }
        const from = keys.indexOf(d.anchor);
        const to = keys.indexOf(k);
        if (from < 0 || to < 0) return;
        pickMoved.current = true;
        checkAnchor.current = k;
        const range = new Set(keys.slice(Math.min(from, to), Math.max(from, to) + 1));
        emit(d.on ? [...new Set([...d.base, ...range])] : d.base.filter((x) => !range.has(x)));
      },
    };
  }, []);
  const grouped = visible.some((c) => c.group);

  // Độ rộng: chưa kéo cột nào thì bảng tự co theo nội dung như cũ; kéo rồi thì mọi cột có độ rộng cố định (table-layout:
  // fixed), cột đệm cuối hút phần thừa để cột vừa kéo đúng bằng chỗ thả chuột
  const storageKey = `tms.grid.widths:${widthKey ?? label}`;
  const [widths, setWidths] = useState<Widths>(() => readWidths(storageKey));
  const fixed = visible.some((c) => widths[c.key] != null);
  const tableRef = useRef<HTMLTableElement>(null);
  const thRefs = useRef(new Map<string, HTMLTableCellElement>());
  const colRefs = useRef(new Map<string, HTMLTableColElement>());
  const drag = useRef<{ key: string; startX: number; startW: number; base: Widths; width: number } | null>(null);
  const colWidth = (c: Column<T>, w: Widths = widths) => w[c.key] ?? c.width ?? Math.max(c.minWidth ?? 0, 120);
  const indexW = fixed ? INDEX_W_CUSTOM : INDEX_W;
  const totalWidth = (w: Widths) => (onCheck ? CHECK_W : 0) + INDEX_W_CUSTOM + visible.reduce((s, c) => s + colWidth(c, w), 0);
  // Độ rộng mới nhất kể cả khi chưa kịp vẽ lại: nhấn giữ phím mũi tên sinh nhiều lần keydown liền nhau
  const latest = useRef(widths);
  latest.current = widths;
  const saveWidths = (next: Widths) => {
    latest.current = next;
    setWidths(next);
    writeWidths(storageKey, next);
  };
  /** Độ rộng đang thấy của mọi cột: lần kéo đầu tiên giữ nguyên các cột khác như đang hiển thị. */
  const current = (): Widths => {
    const w = latest.current;
    if (visible.some((c) => w[c.key] != null)) return { ...w };
    // Làm tròn lên và cộng viền: tiêu đề vừa khít lúc tự co không bị cụt chữ khi chuyển sang độ rộng cố định
    return Object.fromEntries(
      visible.map((c) => {
        const measured = thRefs.current.get(c.key)?.getBoundingClientRect().width;
        return [c.key, clampW(measured ? Math.ceil(measured) + 2 : colWidth(c))];
      }),
    );
  };
  /** Độ rộng vừa nội dung dài nhất của cột (tiêu đề và các ô đang hiện). */
  const fitWidth = (key: string) => {
    const th = thRefs.current.get(key);
    const head = th?.querySelector<HTMLElement>('.grid-head-label');
    const filter = th?.querySelector<HTMLElement>('.grid-filter-btn');
    let w = (head?.scrollWidth ?? 0) + (filter ? filter.offsetWidth + 4 : 0) + 22;
    tableRef.current?.querySelectorAll<HTMLElement>('td[data-col]').forEach((td) => {
      if (td.dataset.col === key) w = Math.max(w, td.scrollWidth + 2);
    });
    return clampW(w);
  };
  const resizeTo = (key: string, width: number) => saveWidths({ ...current(), [key]: clampW(width) });

  const startDrag = (e: PointerEvent<HTMLSpanElement>, key: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const base = current();
    drag.current = { key, startX: e.clientX, startW: base[key], base, width: base[key] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (!fixed) saveWidths(base);
  };
  // Trong lúc kéo chỉ đổi thẳng độ rộng của thẻ <col>, không vẽ lại cả lưới mỗi lần chuột nhích
  const moveDrag = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    d.width = clampW(d.startW + e.clientX - d.startX);
    const col = colRefs.current.get(d.key);
    if (col) col.style.width = `${d.width}px`;
    if (tableRef.current) tableRef.current.style.minWidth = `${totalWidth({ ...d.base, [d.key]: d.width })}px`;
  };
  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    saveWidths({ ...d.base, [d.key]: d.width });
  };
  const resizeKey = (e: KeyboardEvent<HTMLSpanElement>, key: string) => {
    const step = e.shiftKey ? 50 : 10;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const base = current();
      saveWidths({ ...base, [key]: clampW(base[key] + (e.key === 'ArrowRight' ? step : -step)) });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      resizeTo(key, fitWidth(key));
    }
  };

  // Cột ghim (Freeze Panes): đo bề rộng thật của cột chọn, STT và các cột đầu (tự co theo nội dung hoặc đã kéo), đo lại khi các ô
  // tiêu đề đó đổi kích thước. Chỉ đặt state khi vị trí đổi, để dòng (memo) không vẽ lại vô ích
  const checkThRef = useRef<HTMLTableCellElement>(null);
  const indexThRef = useRef<HTMLTableCellElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Người xem chọn cột cố định ở popup tiêu đề (task 5.187); chưa chọn thì theo `frozen` của màn
  const visibleKeys = visible.map((c) => c.key);
  const freeze = useColumnFreeze(`tms.grid.frozen:${widthKey ?? label}`, visibleKeys, leadingUngrouped(visible), frozen);
  // Chỉ các cột đầu không thuộc nhóm: tiêu đề nhóm tầng trên không ghim được cùng
  const frozenKeys: string[] = [];
  for (const c of visible.slice(0, Math.max(0, freeze.count))) {
    if (c.group) break;
    frozenKeys.push(c.key);
  }
  const frozenSig = frozenKeys.join('|');
  const [lefts, setLefts] = useState<StickyLefts | null>(null);
  const hasCheck = !!onCheck;
  useLayoutEffect(() => {
    if (!frozenSig) {
      setLefts(null);
      return;
    }
    const keys = frozenSig.split('|');
    const cells = [...(hasCheck ? [checkThRef.current] : []), indexThRef.current, ...keys.map((k) => thRefs.current.get(k))].filter((el): el is HTMLTableCellElement => !!el);
    const measure = () => {
      const next: StickyLefts = {};
      let x = 0;
      if (hasCheck) {
        next.__check = 0;
        x += checkThRef.current?.getBoundingClientRect().width ?? CHECK_W;
      }
      next.__index = x;
      x += indexThRef.current?.getBoundingClientRect().width ?? INDEX_W;
      // Cột người xem cố định thêm (quá mặc định của màn) chỉ đứng yên khi còn chừa đủ chỗ cuộn, không thì các cột sau không bao giờ
      // xem được (review 5.187 M2). Mặc định của màn giữ như cũ (màn tự chọn số cột cho điện thoại)
      const view = scrollRef.current?.clientWidth ?? 0;
      for (let j = 0; j < keys.length; j++) {
        const w = thRefs.current.get(keys[j])?.getBoundingClientRect().width ?? 0;
        if (j >= frozen && view > 0 && x + w > view - FROZEN_MIN_REST) break;
        next[keys[j]] = x;
        x += w;
      }
      setLefts((prev) => (prev && Object.keys(next).every((k) => prev[k] === next[k]) && Object.keys(prev).length === Object.keys(next).length ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    cells.forEach((el) => ro.observe(el));
    if (scrollRef.current) ro.observe(scrollRef.current);
    return () => ro.disconnect();
  }, [frozenSig, hasCheck, fixed, frozen]);
  const pinned = lefts ? frozenKeys.filter((k) => lefts[k] != null) : [];
  const lastFrozen = lefts ? (pinned[pinned.length - 1] ?? '__index') : undefined;
  // Lựa chọn cố định theo khóa cột cho ô tiêu đề; cột đã tích mà khung hẹp chưa ghim được thì popup nhắc
  const freezeOpts = useMemo(() => withNarrowNotes(freeze.options, frozenKeys.length, pinned.length), [freeze.options, frozenKeys.length, pinned.length]);
  const freezeByKey = useMemo(() => new Map(visible.map((c, i) => [c.key, freezeOpts[i] ?? null])), [visible, freezeOpts]);
  const headSticky = (key: string) => (lefts?.[key] != null ? { left: lefts[key], zIndex: 3 } : undefined);

  // Dòng tổng dính ngay dưới tiêu đề cột: đo chiều cao các tầng tiêu đề (đổi khi cỡ chữ, độ rộng cột làm tiêu đề xuống dòng)
  const headRowRef = useRef<HTMLTableRowElement>(null);
  const subRowRef = useRef<HTMLTableRowElement>(null);
  const [headH, setHeadH] = useState(0);
  const hasSummary = !!summary;
  useLayoutEffect(() => {
    if (!hasSummary) return;
    const heads = [headRowRef.current, subRowRef.current].filter((el): el is HTMLTableRowElement => !!el);
    const measure = () => {
      const h = heads.reduce((s, el) => s + el.getBoundingClientRect().height, 0);
      setHeadH((prev) => (prev === h ? prev : h));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    heads.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [hasSummary, grouped]);

  const colSpan = visible.length + 1 + (onCheck ? 1 : 0) + (fixed ? 1 : 0);
  // Các cột kề nhau cùng nhóm gộp thành một khối ở tầng tiêu đề trên
  const runs: { group?: string; cols: Column<T>[] }[] = [];
  for (const c of visible) {
    const last = runs[runs.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else runs.push({ group: c.group, cols: [c] });
  }
  // Tiêu đề tầng dưới đọc kèm tên nhóm ("Họp đánh giá rủi ro: KH"): trình đọc màn hình không nối tiêu đề hai tầng được
  const headCell = (c: Column<T>, rowSpan?: number, name?: string) => {
    const active = c.sortKey && sortField === c.sortKey;
    const Icon = !active ? IconArrowsSort : sortDir === 'asc' ? IconSortAscending : IconSortDescending;
    const align = c.group && !rowSpan ? 'center' : alignOf(c);
    const filterable = !!(c.filterKey && loadValues && onColumnFilter);
    // Cột không lọc được vẫn có mũi tên mở popup chỉ có ô cố định cột (task 5.187)
    const freezeOpt = freezeByKey.get(c.key) ?? null;
    return (
      <th
        key={c.key}
        ref={(el) => setRef(thRefs.current, c.key, el)}
        rowSpan={rowSpan}
        aria-label={name}
        data-col={c.key}
        data-filtered={(c.filterKey && columnFilters?.[c.filterKey]) ? true : undefined}
        data-frozen={lefts?.[c.key] != null || undefined}
        data-frozen-last={lastFrozen === c.key || undefined}
        style={{ ...(fixed ? null : { width: c.width, minWidth: c.minWidth ?? c.width }), textAlign: align, ...headSticky(c.key) }}
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <div className="grid-head" data-align={align}>
          <span className="grid-head-label">
            {c.sortKey && onSort ? (
              <button type="button" className="grid-sort focus-ring" onClick={() => onSort(`${c.sortKey}:${active && sortDir === 'asc' ? 'desc' : 'asc'}`)}>
                {c.title}
                <Icon size={12} className="grid-sort-icon" data-active={active || undefined} />
              </button>
            ) : (
              c.title
            )}
          </span>
          {(filterable || freezeOpt) && (
            <ColumnFreezeContext.Provider value={freezeOpt}>
              {filterable ? (
                <ColumnFilterButton
                  title={name ?? c.title}
                  field={c.filterKey!}
                  current={columnFilters?.[c.filterKey!]}
                  others={Object.fromEntries(Object.entries(columnFilters ?? {}).filter(([k]) => k !== c.filterKey))}
                  load={loadValues!}
                  label={c.filterLabel ?? defaultFilterLabel(c.format)}
                  onChange={onFilterChange(c.filterKey!)}
                />
              ) : (
                <ColumnFreezeButton title={name ?? c.title} />
              )}
            </ColumnFreezeContext.Provider>
          )}
        </div>
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`Độ rộng cột ${name ?? c.title}`}
          aria-valuemin={MIN_W}
          aria-valuemax={MAX_W}
          aria-valuenow={colWidth(c)}
          aria-valuetext={fixed ? `${colWidth(c)} px` : 'Tự co theo nội dung'}
          title="Kéo để đổi độ rộng cột, bấm đúp để vừa nội dung"
          tabIndex={0}
          className="grid-resize"
          onPointerDown={(e) => startDrag(e, c.key)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={() => resizeTo(c.key, fitWidth(c.key))}
          onKeyDown={(e) => resizeKey(e, c.key)}
        />
      </th>
    );
  };

  return (
    <div
      className="grid-wrap"
      data-fill={fill || undefined}
      data-pick={pick || undefined}
      data-refreshing={(loading && rows.length > 0) || undefined}
      onKeyDown={
        onCheck
          ? (e) => {
              // Ctrl+A trong lưới có cột chọn: tích mọi dòng đang hiện (ô nhập trong lưới, popup lọc vẫn chọn chữ như thường)
              if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'a' || isTextTarget(e.target)) return;
              e.preventDefault();
              e.stopPropagation();
              onCheck([...new Set([...(checked ?? []), ...shownKeys])]);
            }
          : undefined
      }
    >
      <div ref={scrollRef} className="grid-scroll">
        <table
          ref={tableRef}
          className="grid"
          data-dense={dense || undefined}
          data-fixed={fixed || undefined}
          style={fixed ? { tableLayout: 'fixed', minWidth: totalWidth(widths) } : undefined}
          aria-label={label}
          aria-busy={loading || undefined}
        >
          {fixed && (
            <colgroup>
              {onCheck && <col style={{ width: CHECK_W }} />}
              <col style={{ width: indexW }} />
              {visible.map((c) => (
                <col key={c.key} ref={(el) => setRef(colRefs.current, c.key, el)} style={{ width: colWidth(c) }} />
              ))}
              <col />
            </colgroup>
          )}
          <thead>
            <tr ref={headRowRef} className={grouped ? 'grid-head-group' : undefined}>
              {onCheck && (
                <th ref={checkThRef} className="grid-check" rowSpan={grouped ? 2 : undefined} data-frozen={lefts?.__check != null || undefined} style={headSticky('__check')}>
                  <Checkbox
                    size="sm"
                    aria-label={checkAllLabel ?? 'Chọn tất cả'}
                    disabled={allKeys.length === 0}
                    checked={allChecked}
                    indeterminate={!allChecked && someChecked}
                    onChange={() => onCheck(allChecked ? checked!.filter((k) => !allKeys.includes(k)) : [...new Set([...(checked ?? []), ...allKeys])])}
                  />
                </th>
              )}
              <th
                ref={indexThRef}
                className="grid-index"
                rowSpan={grouped ? 2 : undefined}
                data-frozen={lefts?.__index != null || undefined}
                data-frozen-last={lastFrozen === '__index' || undefined}
                style={{ ...(fixed ? { width: indexW } : null), ...headSticky('__index') }}
              >
                {fixed ? (
                  <span className="grid-index-head">
                    STT
                    <Tooltip label="Đặt lại độ rộng cột" openDelay={300}>
                      <ActionIcon variant="subtle" color="gray" size={24} aria-label="Đặt lại độ rộng cột" onClick={() => saveWidths({})}>
                        <IconArrowAutofitWidth size={14} />
                      </ActionIcon>
                    </Tooltip>
                  </span>
                ) : (
                  'STT'
                )}
              </th>
              {grouped
                ? runs.map((run) =>
                    run.group ? (
                      <th
                        key={`g-${run.cols[0].key}`}
                        colSpan={run.cols.length}
                        className="grid-group"
                        title={run.group}
                      >
                        {run.group}
                      </th>
                    ) : (
                      headCell(run.cols[0], 2)
                    ),
                  )
                : visible.map((c) => headCell(c))}
              {fixed && <th className="grid-filler" aria-hidden rowSpan={grouped ? 2 : undefined} />}
            </tr>
            {grouped && (
              <tr ref={subRowRef} className="grid-head-sub">
                {visible.filter((c) => c.group).map((c) => headCell(c, undefined, `${c.group}: ${c.title}`))}
              </tr>
            )}
            {summary && (
              <tr className="grid-summary" style={{ '--grid-summary-top': `${headH}px` } as CSSProperties}>
                {onCheck && <td className="grid-check" data-frozen={lefts?.__check != null || undefined} style={headSticky('__check')} />}
                <td className="grid-index" data-frozen={lefts?.__index != null || undefined} data-frozen-last={lastFrozen === '__index' || undefined} style={headSticky('__index')} />
                {visible.map((c) => (
                  <td
                    key={c.key}
                    data-col={c.key}
                    data-num={c.format === 'number' || c.format === 'money' || undefined}
                    data-frozen={lefts?.[c.key] != null || undefined}
                    data-frozen-last={lastFrozen === c.key || undefined}
                    style={{ textAlign: alignOf(c), ...headSticky(c.key) }}
                  >
                    {summary[c.key]}
                  </td>
                ))}
                {fixed && <td className="grid-filler" aria-hidden />}
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const k = rowKey(r);
              const group = groupRow?.(r, rows[i - 1]);
              const hidden = hiddenRow?.(r) ?? false;
              const detail = hidden ? undefined : detailRow?.(r);
              const row = hidden ? null : (
                <GridRow
                  key={k}
                  row={r}
                  rowKey={k}
                  index={indexOf ? indexOf(r, i) : indexOffset + i + 1}
                  columns={visible}
                  selected={selectedKey === k}
                  tabbable={k === tabKey}
                  clickable={clickable}
                  hasClick={!!onRowClick || pick}
                  hasOpen={!!onRowDoubleClick}
                  check={onCheck ? checkedSet.has(k) : undefined}
                  pick={pick}
                  checkLabel={onCheck ? checkLabel?.(r) : undefined}
                  fixed={fixed}
                  lefts={lefts}
                  lastFrozen={lastFrozen}
                  events={events}
                />
              );
              // Luôn một Fragment cùng khóa: dòng nhóm, dòng phụ hiện ra hay mất đi thì dòng dữ liệu không bị gỡ, dựng lại (ô nhập trong
              // dòng giữ focus, chữ đang gõ; review 5.86 M3)
              return (
                <Fragment key={k}>
                  {group != null && (
                    <tr className="grid-group-row">
                      <td colSpan={colSpan}>
                        <div className="grid-span-cell">{group}</div>
                      </td>
                    </tr>
                  )}
                  {row}
                  {detail != null && (
                    <tr className="grid-detail-row">
                      <td colSpan={colSpan}>
                        <div className="grid-span-cell">{detail}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {error && (
              <tr>
                <td colSpan={colSpan}>
                  <Stack align="center" gap={8} py="lg" role="alert">
                    <Text ta="center" c="red" size="sm">{error}</Text>
                    {onRetry && (
                      <Button size="xs" variant="default" onClick={onRetry} loading={loading}>
                        Thử lại
                      </Button>
                    )}
                  </Stack>
                </td>
              </tr>
            )}
            {!loading && !error && rows.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="grid-empty">{empty ?? 'Chưa có dữ liệu.'}</td>
              </tr>
            )}
          </tbody>
        </table>
        {loading && rows.length === 0 && (
          <div className="grid-loading" role="status" aria-label="Đang tải">
            <Loader size="sm" color="brand" />
          </div>
        )}
      </div>
      {footer}
    </div>
  );
}
