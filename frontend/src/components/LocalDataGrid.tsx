import { useEffect, useRef } from 'react';
import { DataGrid, type DataGridProps } from './DataGrid';
import { useLocalGrid } from './localGrid';

type Props<T> = Omit<DataGridProps<T>, 'columnFilters' | 'onColumnFilter' | 'loadValues'> & {
  /**
   * Dòng đang hiện sau lọc theo cột (đúng thứ tự cột STT), báo mỗi khi đổi: màn cần số thứ tự, tổng khớp lưới (thanh trạng thái, task 5.199).
   * Lọc nằm trong lưới nên màn không tự tính được. Tên khác `onShownChange` của `SheetGrid` (báo tập khóa, không thứ tự; review 5.199 M4)
   */
  onShownRows?: (rows: readonly T[]) => void;
};

/**
 * `DataGrid` lọc theo cột tại máy (`useLocalGrid`) cho bảng màn đã có đủ mọi dòng: popup, khung chi tiết, danh mục nhỏ (task 5.86.3,
 * quyết định 11.7 PROPOSED). Danh sách tải theo trang dùng `DataGrid` với lọc ở máy chủ. Lưới gộp ô (`rowSpan`) không dùng: lọc làm vỡ
 * khối ô gộp. Lọc bớt hết dòng thì câu rỗng nói rõ là do bộ lọc theo cột
 */
export function LocalDataGrid<T extends object>({ onShownRows, ...props }: Props<T>) {
  const local = useLocalGrid(props.rows, props.columns);
  const shownChange = useRef(onShownRows);
  shownChange.current = onShownRows;
  // Chỉ báo khi dãy dòng thật sự đổi: màn truyền cột không memo thì mảng sau lọc là mảng mới mỗi lần vẽ, báo mãi sẽ thành vòng lặp setState
  const last = useRef<readonly T[] | null>(null);
  useEffect(() => {
    // Chưa có hàm nhận thì không ghi nhớ: hàm gắn sau vẫn nhận dãy hiện tại (review 5.199 L5)
    if (!shownChange.current) return;
    const prev = last.current;
    if (prev && prev.length === local.rows.length && prev.every((r, i) => r === local.rows[i])) return;
    last.current = local.rows;
    shownChange.current(local.rows);
  }, [local.rows]);
  const empty = local.active && local.rows.length === 0 && props.rows.length > 0 ? 'Không có dòng nào khớp bộ lọc theo cột. Bỏ bớt lọc trên tiêu đề cột.' : props.empty;
  return <DataGrid {...props} columns={local.columns} rows={local.rows} {...local.grid} empty={empty} />;
}
