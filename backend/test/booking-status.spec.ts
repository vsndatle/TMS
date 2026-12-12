import { BookingStatus as B, LineStatus as L, TripStatus as T, bookingHeaderStatus, lineStatusFromTrips } from '../src/booking/booking-status';

describe('lineStatusFromTrips (dòng theo các chuyến đang chứa dòng)', () => {
  it('không thuộc chuyến nào hoặc chỉ trong chuyến Tạo mới: Chờ xác nhận', () => {
    expect(lineStatusFromTrips([])).toBe(L.WAITING);
    expect(lineStatusFromTrips([T.NEW, T.NEW])).toBe(L.WAITING);
  });

  it('chuyến Đang booking: Xác nhận booking; chuyến Đã nhận hàng: Đã nhận hàng (kể cả còn nằm trong chuyến Tạo mới khác)', () => {
    expect(lineStatusFromTrips([T.NEW, T.BOOKING])).toBe(L.CONFIRMED);
    expect(lineStatusFromTrips([T.RECEIVED, T.NEW])).toBe(L.RECEIVED);
  });
});

describe('bookingHeaderStatus (phản hồi BA đợt 1, 11/12/2026)', () => {
  it('mọi dòng Xác nhận booking: toàn phần; còn dòng Chờ xác nhận: 1 phần', () => {
    expect(bookingHeaderStatus(B.WAITING, [L.CONFIRMED, L.CONFIRMED])).toBe(B.CONFIRMED);
    expect(bookingHeaderStatus(B.WAITING, [L.CONFIRMED, L.WAITING])).toBe(B.PARTIAL_CONFIRMED);
  });

  it('mọi dòng Đã nhận hàng: Hoàn thành; có dòng khác Đã nhận hàng: Hoàn thành 1 phần (kể cả dòng còn chờ, câu C3)', () => {
    expect(bookingHeaderStatus(B.CONFIRMED, [L.RECEIVED, L.RECEIVED])).toBe(B.DONE);
    expect(bookingHeaderStatus(B.CONFIRMED, [L.RECEIVED, L.CONFIRMED])).toBe(B.PARTIAL_DONE);
    expect(bookingHeaderStatus(B.PARTIAL_CONFIRMED, [L.RECEIVED, L.WAITING])).toBe(B.PARTIAL_DONE);
  });

  it('dòng hủy không tính', () => {
    expect(bookingHeaderStatus(B.WAITING, [L.RECEIVED, L.CANCELLED])).toBe(B.DONE);
    expect(bookingHeaderStatus(B.WAITING, [L.CONFIRMED, L.CANCELLED])).toBe(B.CONFIRMED);
  });

  it('chưa dòng nào được xác nhận: giữ trạng thái người dùng chọn; header do hệ thống tính thì lùi về Chờ xác nhận (câu C4)', () => {
    expect(bookingHeaderStatus(B.NEW, [L.NEW])).toBe(B.NEW);
    expect(bookingHeaderStatus(B.WAITING, [L.WAITING, L.WAITING])).toBe(B.WAITING);
    expect(bookingHeaderStatus(B.CONFIRMED, [L.WAITING, L.WAITING])).toBe(B.WAITING);
    expect(bookingHeaderStatus(B.DONE, [L.CONFIRMED, L.CONFIRMED])).toBe(B.CONFIRMED);
  });

  it('yêu cầu đã hủy giữ Hủy booking', () => {
    expect(bookingHeaderStatus(B.CANCELLED, [L.CANCELLED])).toBe(B.CANCELLED);
  });
});
