/**
 * Công thức tiền của chuyến vận chuyển (tài liệu Blueprint mục 1.2.3, "Báo cáo vận chuyển" phần công thức):
 *   Định mức báo giá theo tuyến = Số lít tiêu hao × Dầu báo giá
 *   % biên độ tăng              = (Giá dầu theo ngày − Dầu báo giá) / Dầu báo giá
 *   Thành tiền tăng cộng cước   = Định mức báo giá theo tuyến × % biên độ tăng
 *   Thành tiền chi phí          = Giá × Số lượng (từng dòng chi phí phát sinh)
 *   Tổng tiền                   = Giá cước + Σ thành tiền chi phí + Σ thành tiền tăng
 * Phân bổ cho báo cáo theo đơn vị hạch toán: (giá cước + chi phí) chia theo m³ của từng dòng (không có m³ thì theo kg, không có kg
 * thì chia đều), cộng thành tiền tăng của chính dòng đó. Cách chia theo m³ lấy theo file Excel hiện hành (sheet MTV TD).
 * Tiền làm tròn 2 chữ số thập phân; tính bằng đơn vị 1/100 đồng để tổng phân bổ khớp đúng tổng tiền.
 * Bản sao của backend/src/trip/trip-calc.ts để xem trước khi bấm Tính toán; số lưu vào DB luôn do backend tính lại.
 * Sửa công thức thì sửa cả hai file.
 */
export interface CalcBookingInput {
  volumeM3: number;
  weightKg: number;
  dailyFuelPrice: number | null;
  quotedFuelPrice: number | null;
  fuelLiters: number | null;
}

export interface CalcBookingResult {
  routeQuota: number;
  increaseRate: number;
  surchargeAmount: number;
  allocatedAmount: number;
}

export interface CalcResult {
  bookings: CalcBookingResult[];
  costTotal: number;
  surchargeTotal: number;
  totalAmount: number;
}

const cents = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100);
const fromCents = (c: number) => c / 100;

/** Thành tiền một dòng chi phí phát sinh = Giá × Số lượng (số lượng trống coi là 1), làm tròn 2 chữ số thập phân */
export function costAmount(price: number, quantity: number | null | undefined = 1) {
  return fromCents(cents((price || 0) * (quantity ?? 1)));
}

export function calcSurcharge(b: Pick<CalcBookingInput, 'dailyFuelPrice' | 'quotedFuelPrice' | 'fuelLiters'>) {
  const quoted = b.quotedFuelPrice ?? 0;
  const liters = b.fuelLiters ?? 0;
  const routeQuota = fromCents(cents(liters * quoted));
  // Chưa nhập giá dầu theo ngày hoặc dầu báo giá thì chưa có biên độ tăng (không coi là giảm 100%)
  const rate = quoted > 0 && b.dailyFuelPrice !== null && b.dailyFuelPrice !== undefined ? (b.dailyFuelPrice - quoted) / quoted : 0;
  return {
    routeQuota,
    increaseRate: Math.round(rate * 1e6) / 1e6,
    surchargeAmount: fromCents(cents(liters * quoted * rate)),
  };
}

export function calcTrip(freightPrice: number, bookings: CalcBookingInput[], costAmounts: number[]): CalcResult {
  const costCents = costAmounts.reduce((s, a) => s + cents(a || 0), 0);
  const lines = bookings.map((b) => calcSurcharge(b));
  const surchargeCents = lines.reduce((s, l) => s + cents(l.surchargeAmount), 0);
  const sharedCents = cents(freightPrice || 0) + costCents;

  const totalVolume = bookings.reduce((s, b) => s + (b.volumeM3 > 0 ? b.volumeM3 : 0), 0);
  const totalWeight = bookings.reduce((s, b) => s + (b.weightKg > 0 ? b.weightKg : 0), 0);
  const weights = bookings.map((b) => (totalVolume > 0 ? Math.max(0, b.volumeM3) : totalWeight > 0 ? Math.max(0, b.weightKg) : 1));
  const sumWeight = weights.reduce((s, w) => s + w, 0);

  let given = 0;
  const shares = weights.map((w, i) => {
    if (i === weights.length - 1) return sharedCents - given;
    const c = sumWeight > 0 ? Math.round((sharedCents * w) / sumWeight) : 0;
    given += c;
    return c;
  });

  return {
    bookings: lines.map((l, i) => ({ ...l, allocatedAmount: fromCents(shares[i] + cents(l.surchargeAmount)) })),
    costTotal: fromCents(costCents),
    surchargeTotal: fromCents(surchargeCents),
    totalAmount: fromCents(sharedCents + surchargeCents),
  };
}
