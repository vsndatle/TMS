import { findNotNewer, latestByCapacity } from '../src/rate-card/rate-card-rules';

const r = (rateCardId: number, capacity: string, price: number, validFrom: string) => ({ rateCardId, capacity, km: 50, price, validFrom, validTo: null });

describe('latestByCapacity (Q08: báo giá chồng hiệu lực, "hiệu lực từ" mới nhất được ưu tiên)', () => {
  it('mỗi tải trọng lấy báo giá có hiệu lực từ mới nhất', () => {
    const out = latestByCapacity([r(1, '5T', 1_000_000, '2026-01-01'), r(2, '5T', 1_100_000, '2026-07-01'), r(1, '8T', 1_500_000, '2026-01-01')]);
    expect(out.map((x) => [x.capacity, x.rateCardId, x.price])).toEqual([
      ['5T', 2, 1_100_000],
      ['8T', 1, 1_500_000],
    ]);
  });

  it('tải trọng chỉ có ở báo giá cũ vẫn lấy từ báo giá cũ; so tải trọng không phân biệt hoa thường', () => {
    const out = latestByCapacity([r(2, '5t', 1_100_000, '2026-07-01'), r(1, '5T', 1_000_000, '2026-01-01'), r(1, '2,5T', 700_000, '2026-01-01')]);
    expect(out.map((x) => [x.capacity, x.rateCardId])).toEqual([
      ['2,5T', 1],
      ['5t', 2],
    ]);
  });

  it('cùng ngày hiệu lực thì báo giá lập sau (Id lớn hơn) được ưu tiên', () => {
    expect(latestByCapacity([r(3, '5T', 1, '2026-03-01'), r(4, '5T', 2, '2026-03-01')])[0].rateCardId).toBe(4);
  });
});

describe('findNotNewer (Q06: duyệt báo giá mới phải có ngày hiệu lực sau báo giá đã duyệt)', () => {
  const mine = [{ fromLocationId: 1, toLocationId: 2, capacity: '5T' }];
  const approved = (validFrom: string, capacity = '5T', to = 2) => ({ fromLocationId: 1, toLocationId: to, capacity, validFrom });

  it('được duyệt khi sau mọi báo giá đã duyệt cùng tuyến + tải trọng', () => {
    expect(findNotNewer(mine, '2026-07-01', [approved('2026-01-01')])).toBeNull();
  });

  it('chặn khi trùng hoặc trước ngày của báo giá đã duyệt', () => {
    expect(findNotNewer(mine, '2026-01-01', [approved('2026-01-01')])).not.toBeNull();
    expect(findNotNewer(mine, '2025-12-01', [approved('2026-01-01')])).not.toBeNull();
  });

  it('báo giá đã duyệt khác tuyến hoặc khác tải trọng không ảnh hưởng', () => {
    expect(findNotNewer(mine, '2025-12-01', [approved('2026-01-01', '8T'), approved('2026-01-01', '5T', 3)])).toBeNull();
    expect(findNotNewer(mine, '2025-12-01', [approved('2026-01-01', ' 5t ')])).not.toBeNull();
  });
});
