/** Quy tắc báo giá dạng hàm thuần (không đụng DB) để test: backend/test/rate-card-rules.spec.ts */

export const routeKey = (from: number, to: number, capacity: string) => `${from}|${to}|${capacity.trim().toLowerCase()}`;

/** So tải trọng không phân biệt hoa thường, khoảng trắng hai đầu ("5T" = " 5t") */
export const sameCapacity = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * Chi phí của báo giá áp cho một tải trọng (phản hồi BA đợt 1: chi phí theo nhà cung cấp + tuyến + tải trọng):
 * dòng chi phí ghi đúng tải trọng đó, hoặc không ghi tải trọng (áp mọi tải trọng). Giữ thứ tự dòng.
 */
export function costsForCapacity<T extends { capacity: string | null }>(costs: T[], capacity: string): T[] {
  return costs.filter((c) => !c.capacity?.trim() || sameCapacity(c.capacity, capacity));
}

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
