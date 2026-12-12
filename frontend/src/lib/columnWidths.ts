// Độ rộng cột người xem đã kéo, dùng chung cho lưới xem (DataGrid) và lưới nhập (SheetGrid), quyết định 11.5

export const MIN_W = 48;
export const MAX_W = 800;
export const clampW = (w: number) => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
export type Widths = Record<string, number>;

/** Độ rộng đã lưu là tiện ích riêng của người xem trên trình duyệt này; đọc, ghi lỗi (chế độ riêng tư) thì coi như chưa kéo. */
export function readWidths(key: string): Widths {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return Object.fromEntries(
      Object.entries(data as Record<string, unknown>)
        .filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]))
        .map(([k, v]) => [k, clampW(v)]),
    );
  } catch {
    return {};
  }
}

export function writeWidths(key: string, widths: Widths) {
  try {
    if (Object.keys(widths).length) localStorage.setItem(key, JSON.stringify(widths));
    else localStorage.removeItem(key);
  } catch {
    // Không lưu được thì độ rộng chỉ giữ đến khi rời màn
  }
}
