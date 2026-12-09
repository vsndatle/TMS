import { monthsBetween } from '../src/report/report.service';
import { calcSurcharge, calcTrip, costAmount } from '../src/trip/trip-calc';

const line = (volumeM3: number, weightKg = 0, fuel?: [number, number, number]) => ({
  volumeM3,
  weightKg,
  dailyFuelPrice: fuel?.[0] ?? null,
  quotedFuelPrice: fuel?.[1] ?? null,
  fuelLiters: fuel?.[2] ?? null,
});

describe('calcSurcharge (công thức phụ thu dầu theo tài liệu)', () => {
  it('Định mức = lít × dầu báo giá; % tăng = (giá ngày − báo giá)/báo giá; tiền tăng = định mức × %', () => {
    const r = calcSurcharge({ dailyFuelPrice: 22_000, quotedFuelPrice: 20_000, fuelLiters: 100 });
    expect(r.routeQuota).toBe(2_000_000);
    expect(r.increaseRate).toBe(0.1);
    expect(r.surchargeAmount).toBe(200_000);
  });
  it('giá dầu giảm thì tiền tăng âm (giảm trừ vào cước)', () => {
    expect(calcSurcharge({ dailyFuelPrice: 19_000, quotedFuelPrice: 20_000, fuelLiters: 100 }).surchargeAmount).toBe(-100_000);
  });
  it('chưa nhập giá dầu theo ngày hoặc dầu báo giá thì không có tiền tăng', () => {
    expect(calcSurcharge({ dailyFuelPrice: null, quotedFuelPrice: 20_000, fuelLiters: 100 })).toEqual({ routeQuota: 2_000_000, increaseRate: 0, surchargeAmount: 0 });
    expect(calcSurcharge({ dailyFuelPrice: 22_000, quotedFuelPrice: null, fuelLiters: 100 }).surchargeAmount).toBe(0);
  });
});

describe('calcTrip', () => {
  it('Tổng tiền = cước + chi phí + tiền tăng', () => {
    const r = calcTrip(12_500_000, [line(10, 0, [22_000, 20_000, 100])], [500_000, 300_000, 200_000]);
    expect(r.costTotal).toBe(1_000_000);
    expect(r.surchargeTotal).toBe(200_000);
    expect(r.totalAmount).toBe(13_700_000);
    expect(r.bookings[0].allocatedAmount).toBe(13_700_000);
  });

  it('chia (cước + chi phí) theo m³ như file Excel (31,5 m³ và 12,6 m³ của chuyến 5.000.000)', () => {
    const r = calcTrip(5_000_000, [line(31.5), line(12.6)], []);
    expect(r.bookings.map((b) => b.allocatedAmount)).toEqual([3_571_428.57, 1_428_571.43]);
    expect(r.bookings[0].allocatedAmount + r.bookings[1].allocatedAmount).toBeCloseTo(5_000_000, 6);
  });

  it('tiền tăng của dòng nào cộng cho dòng đó', () => {
    const r = calcTrip(1_000_000, [line(1, 0, [22_000, 20_000, 100]), line(1)], []);
    expect(r.bookings.map((b) => b.allocatedAmount)).toEqual([700_000, 500_000]);
  });

  it('không có m³ thì chia theo kg, không có kg thì chia đều; tổng luôn khớp', () => {
    expect(calcTrip(900, [line(0, 100), line(0, 200)], []).bookings.map((b) => b.allocatedAmount)).toEqual([300, 600]);
    const even = calcTrip(1_000_000, [line(0), line(0), line(0)], []);
    expect(even.bookings.map((b) => b.allocatedAmount)).toEqual([333_333.33, 333_333.33, 333_333.34]);
  });
});

describe('costAmount (Q04: thành tiền chi phí = giá × số lượng)', () => {
  it('nhân số lượng, làm tròn 2 chữ số, số lượng trống là 1', () => {
    expect(costAmount(50_000, 2)).toBe(100_000);
    expect(costAmount(33_333.33, 1.5)).toBe(50_000);
    expect(costAmount(12_345.67, 0.333)).toBe(4_111.11);
    expect(costAmount(80_000, null)).toBe(80_000);
    expect(costAmount(80_000)).toBe(80_000);
  });

  it('tổng chuyến cộng thành tiền chi phí (không phải giá)', () => {
    const r = calcTrip(1_000_000, [line(10)], [costAmount(50_000, 3), costAmount(20_000, 1)]);
    expect(r.costTotal).toBe(170_000);
    expect(r.totalAmount).toBe(1_170_000);
  });
});

describe('monthsBetween', () => {
  it('liệt kê tháng, qua năm', () => {
    expect(monthsBetween('2026-01-15', '2026-03-01')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(monthsBetween('2025-11-01', '2026-02-28')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
});
