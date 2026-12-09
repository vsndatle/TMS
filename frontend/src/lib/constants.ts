/** Trạng thái yêu cầu book xe (header và dòng chi tiết giao nhận) */
export const BOOKING_STATUS: Record<number, { label: string; color: string }> = {
  1: { label: 'Tạo mới', color: 'gray' },
  2: { label: 'Chờ xác nhận book xe', color: 'yellow' },
  3: { label: 'Đang booking', color: 'blue' },
  4: { label: 'Đã nhận hàng', color: 'teal' },
  5: { label: 'Hủy booking', color: 'red' },
};
/** Người yêu cầu chỉ chọn được các trạng thái này; Đang booking, Đã nhận hàng do hệ thống cập nhật theo chuyến */
export const BOOKING_USER_STATUSES = [1, 2, 5];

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
