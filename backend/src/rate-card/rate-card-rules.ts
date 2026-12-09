/** Quy tắc báo giá dạng hàm thuần (không đụng DB) để test: backend/test/rate-card-rules.spec.ts */

export const routeKey = (from: number, to: number, capacity: string) => `${from}|${to}|${capacity.trim().toLowerCase()}`;

export interface CandidateRoute {
  rateCardId: number;
  capacity: string;
  km: number;
  price: number;
  validFrom: string;
  validTo: string | null;
}

/**
 * Các dòng tuyến của báo giá đã duyệt còn hiệu lực tại ngày lập chuyến → với mỗi tải trọng lấy báo giá có "hiệu lực từ" mới nhất
 * (cùng ngày thì báo giá lập sau, Id lớn hơn). Kết quả sắp theo tải trọng.
 */
export function latestByCapacity<T extends CandidateRoute>(rows: T[]): T[] {
  const sorted = [...rows].sort((a, b) => (a.validFrom === b.validFrom ? b.rateCardId - a.rateCardId : a.validFrom < b.validFrom ? 1 : -1));
  const latest = new Map<string, T>();
  for (const r of sorted) {
    const k = r.capacity.trim().toLowerCase();
    if (!latest.has(k)) latest.set(k, r);
  }
  return [...latest.values()].sort((a, b) => a.capacity.localeCompare(b.capacity, 'vi', { numeric: true }));
}

export interface ApprovedRoute {
  fromLocationId: number;
  toLocationId: number;
  capacity: string;
  validFrom: string;
}

/**
 * Điều kiện duyệt: với mỗi tuyến + tải trọng của báo giá đang duyệt, "hiệu lực từ" phải sau mọi báo giá đã duyệt khác của cùng
 * nhà cung cấp có tuyến + tải trọng đó. Trả về dòng vi phạm đầu tiên (null: được duyệt).
 */
export function findNotNewer<T extends ApprovedRoute>(
  mine: { fromLocationId: number; toLocationId: number; capacity: string }[],
  validFrom: string,
  otherApproved: T[],
): T | null {
  const keys = new Set(mine.map((r) => routeKey(r.fromLocationId, r.toLocationId, r.capacity)));
  return otherApproved.find((o) => o.validFrom >= validFrom && keys.has(routeKey(o.fromLocationId, o.toLocationId, o.capacity))) ?? null;
}
