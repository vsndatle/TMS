// Cột cố định người xem tự chọn ở popup trên tiêu đề cột (task 5.187, quyết định 11.8 PROPOSED), dùng chung cho lưới xem (DataGrid)
// và lưới nhập (SheetGrid). Như độ rộng cột (11.5): tiện ích riêng của người xem trên trình duyệt này, không lưu lên máy chủ
import { createContext, useCallback, useMemo, useState } from 'react';

/** Khóa của cột cuối đang cố định; `null`: người xem đã bỏ cố định mọi cột. Chưa chọn lần nào thì theo số cột mặc định của màn */
export interface FrozenChoice {
  to: string | null;
}

/** Lựa chọn cố định của một cột, đưa vào popup trên tiêu đề cột */
export interface ColumnFreeze {
  /** Cột đang cố định (nằm trong các cột đầu đứng yên) */
  frozen: boolean;
  /** Tích: cố định tới hết cột này; bỏ tích: cột này và các cột sau thôi cố định */
  onChange: (on: boolean) => void;
  /** Ô đã tích mà cột chưa đứng yên được (khung hẹp): câu nhắc dưới ô tích */
  note?: string;
}

/**
 * Lựa chọn cố định của cột mà lưới (DataGrid, SheetGrid) đặt quanh nút trên tiêu đề cột. Qua context để cả nút lọc do màn tự dựng
 * (`headFilter` của SheetGrid) cũng có ô cố định; ngoài lưới (bảng dựng tay) không có thì popup không có ô này
 */
export const ColumnFreezeContext = createContext<ColumnFreeze | null>(null);

/**
 * Phần khung còn lại để cuộn tối thiểu khi có cột đứng yên: hẹp hơn thì cột đứng yên che gần hết lưới. Lưới nhập không ghim mặc định
 * của màn khi không đủ chỗ (task 5.69); cột người xem cố định thêm ở cả hai lưới chỉ đứng yên tới cột còn chừa đủ chỗ này
 */
export const FROZEN_MIN_REST = 320;
export const FREEZE_NARROW = 'Khung chưa đủ rộng nên cột này chưa đứng yên: mở rộng cửa sổ hoặc cố định ít cột hơn.';

/** Gắn câu nhắc khung hẹp cho các cột đã tích (thứ tự < `count`) mà lưới chưa ghim được (thứ tự ≥ `applied`) */
export function withNarrowNotes(options: (ColumnFreeze | null)[], count: number, applied: number): (ColumnFreeze | null)[] {
  if (applied >= count) return options;
  return options.map((o, i) => (o && i >= applied && i < count ? { ...o, note: FREEZE_NARROW } : o));
}

/** Lựa chọn đã lưu; đọc lỗi (chế độ riêng tư) hoặc sai dạng thì coi như chưa chọn */
export function readFrozen(key: string): FrozenChoice | undefined {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!data || typeof data !== 'object' || Array.isArray(data) || !('to' in data)) return undefined;
    const to = (data as { to: unknown }).to;
    return typeof to === 'string' || to === null ? { to } : undefined;
  } catch {
    return undefined;
  }
}

export function writeFrozen(key: string, choice: FrozenChoice) {
  try {
    localStorage.setItem(key, JSON.stringify(choice));
  } catch {
    // Không lưu được thì lựa chọn chỉ giữ đến khi rời màn
  }
}

/**
 * Số cột đầu cố định: tới hết cột đã chọn. Cột đó không còn trên lưới (chính sách cột Ẩn, màn đổi cột) thì theo mặc định của màn,
 * không để lưới mất cột cố định vì một lựa chọn cũ
 */
export function frozenCount(choice: FrozenChoice | undefined, keys: readonly string[], fallback: number): number {
  if (!choice) return fallback;
  if (choice.to === null) return 0;
  const i = keys.indexOf(choice.to);
  return i < 0 ? fallback : i + 1;
}

/** Tích ô ở cột thứ `index`: cố định tới hết cột đó. Bỏ tích: cột đó và các cột sau thôi cố định, các cột trước vẫn cố định */
export function toggleFrozen(keys: readonly string[], index: number, on: boolean): FrozenChoice {
  if (on) return { to: keys[index] };
  return { to: index > 0 ? keys[index - 1] : null };
}

/**
 * Số cột cố định của một lưới và lựa chọn cố định của từng cột cho popup tiêu đề. `keys`: khóa các cột theo thứ tự đang hiện;
 * `freezable`: số cột đầu cố định được (trước cột thuộc nhóm đầu tiên: tiêu đề nhóm tầng trên không đứng yên cùng được); cột từ đó về
 * sau không có lựa chọn (`null`). `fallback`: số cột mặc định của màn (prop `frozen`)
 */
export function useColumnFreeze(storageKey: string, keys: readonly string[], freezable: number, fallback: number) {
  const stored = useMemo(() => readFrozen(storageKey), [storageKey]);
  // Lựa chọn vừa bấm giữ trong state: trình duyệt không ghi được (chế độ riêng tư) thì vẫn đúng tới khi rời màn
  const [picked, setPicked] = useState<{ key: string; choice: FrozenChoice } | null>(null);
  const choice = picked?.key === storageKey ? picked.choice : stored;
  // Dựng lại lựa chọn của các cột chỉ khi tập cột đổi thật: lưới dựng mảng khóa mới mỗi lần vẽ, nút trên tiêu đề memo. Khóa cột không
  // bao giờ rỗng (`columnIds` có `#i` dự phòng, `key` của DataGrid bắt buộc) nên tách lại từ chữ ký được
  const sig = keys.join('\u0001');
  const list = useMemo(() => (sig ? sig.split('\u0001') : []), [sig]);
  const count = frozenCount(choice, list, fallback);
  const toggle = useCallback(
    (index: number, on: boolean) => {
      const next = toggleFrozen(list, index, on);
      setPicked({ key: storageKey, choice: next });
      writeFrozen(storageKey, next);
    },
    [list, storageKey],
  );
  const options = useMemo(
    () => list.map((_, i): ColumnFreeze | null => (i < freezable ? { frozen: i < count, onChange: (on) => toggle(i, on) } : null)),
    [list, freezable, count, toggle],
  );
  return { count, options };
}

/** Số cột đầu không thuộc nhóm (cố định được) */
export const leadingUngrouped = (columns: readonly { group?: string }[]) => {
  const i = columns.findIndex((c) => !!c.group);
  return i < 0 ? columns.length : i;
};
