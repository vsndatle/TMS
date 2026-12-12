/** Trạng thái header yêu cầu book xe (phản hồi BA đợt 1); khớp BookingStatus ở backend/src/booking/booking-status.ts */
export const BOOKING_STATUS: Record<number, { label: string; color: string }> = {
  1: { label: 'Tạo mới', color: 'gray' },
  2: { label: 'Chờ xác nhận', color: 'yellow' },
  3: { label: 'Xác nhận booking 1 phần', color: 'cyan' },
  4: { label: 'Xác nhận booking toàn phần', color: 'blue' },
  5: { label: 'Hoàn thành 1 phần', color: 'lime' },
  6: { label: 'Hoàn thành', color: 'teal' },
  7: { label: 'Hủy booking', color: 'red' },
};
/** Người yêu cầu chỉ chọn được các trạng thái này; các trạng thái xác nhận, hoàn thành do hệ thống tính theo chuyến */
export const BOOKING_USER_STATUSES = [1, 2, 7];
/** Yêu cầu có dòng đã được chuyến xác nhận: không xóa được */
export const bookingInTrip = (status: number) => status >= 3 && status <= 6;

/** Trạng thái dòng chi tiết giao nhận; khớp LineStatus ở backend */
export const LINE_STATUS: Record<number, { label: string; color: string }> = {
  1: { label: 'Tạo mới', color: 'gray' },
  2: { label: 'Chờ xác nhận', color: 'yellow' },
  3: { label: 'Xác nhận booking', color: 'blue' },
  4: { label: 'Đã nhận hàng', color: 'teal' },
  7: { label: 'Hủy booking', color: 'red' },
};

/** Chuyến Tạo mới chưa xác nhận dòng nào (dòng vẫn Chờ xác nhận, chuyến khác lấy được) */
export const TRIP_NEW = 1;
export const TRIP_STATUS: Record<number, { label: string; color: string }> = {
  1: { label: 'Tạo mới', color: 'gray' },
  2: { label: 'Đang booking', color: 'blue' },
  3: { label: 'Đã nhận hàng', color: 'teal' },
};

export const PRIORITY: Record<number, { label: string; color: string }> = {
  1: { label: 'Cao', color: 'red' },
  2: { label: 'Trung bình', color: 'orange' },
  3: { label: 'Thấp', color: 'teal' },
};

export const toOptions = (m: Record<number, { label: string }>, keys?: number[]) =>
  (keys ?? Object.keys(m).map(Number)).map((k) => ({ value: String(k), label: m[k].label }));

/** Trạng thái báo giá: Nháp sửa được, chuyến không dùng; Đã duyệt không sửa, chuyến dùng */
export const RATE_STATUS: Record<number, { label: string; color: string }> = {
  1: { label: 'Nháp', color: 'gray' },
  2: { label: 'Đã duyệt', color: 'teal' },
};
export const RATE_APPROVED = 2;
