import type { Trx } from '../database/db';

/** Trạng thái yêu cầu book xe (header và dòng chi tiết giao nhận) */
export const BookingStatus = { NEW: 1, WAITING: 2, BOOKING: 3, RECEIVED: 4, CANCELLED: 5 } as const;
/** Trạng thái chuyến vận chuyển */
export const TripStatus = { NEW: 1, BOOKING: 2, RECEIVED: 3 } as const;

/** Dòng giao nhận nằm trong chuyến có trạng thái này thì mang trạng thái nào */
export const lineStatusForTrip = (tripStatus: number) => (tripStatus === TripStatus.RECEIVED ? BookingStatus.RECEIVED : BookingStatus.BOOKING);

/** Đặt trạng thái cho các dòng giao nhận (hệ thống tự cập nhật khi xếp, gỡ khỏi chuyến) */
export async function setLineStatus(trx: Trx, lineIds: number[], status: number) {
  for (let i = 0; i < lineIds.length; i += 500) {
    await trx.updateTable('BookingRequestLine').set({ Status: status }).where('Id', 'in', lineIds.slice(i, i + 500)).execute();
  }
}

/**
 * Tính lại trạng thái header từ các dòng (bỏ dòng đã hủy):
 * mọi dòng Đã nhận hàng → Đã nhận hàng; có dòng đang trong chuyến → Đang booking; không còn dòng nào trong chuyến mà header
 * đang là Đang booking/Đã nhận hàng (chuyến bị xóa, gỡ dòng) → về Chờ xác nhận book xe. Header Tạo mới, Chờ xác nhận, Hủy giữ nguyên.
 */
export async function refreshBookingHeaders(trx: Trx, bookingIds: number[]) {
  for (const id of [...new Set(bookingIds)]) {
    const header = await trx.selectFrom('BookingRequest').select('Status').where('Id', '=', id).executeTakeFirst();
    if (!header) continue;
    const lines = (await trx.selectFrom('BookingRequestLine').select('Status').where('BookingRequestId', '=', id).execute()).map((l) => l.Status);
    const active = lines.filter((s) => s !== BookingStatus.CANCELLED);
    let next = header.Status;
    if (active.length && active.every((s) => s === BookingStatus.RECEIVED)) next = BookingStatus.RECEIVED;
    else if (active.some((s) => s === BookingStatus.BOOKING || s === BookingStatus.RECEIVED)) next = BookingStatus.BOOKING;
    else if (header.Status === BookingStatus.BOOKING || header.Status === BookingStatus.RECEIVED) next = BookingStatus.WAITING;
    if (next !== header.Status) {
      await trx
        .updateTable('BookingRequest')
        .set((eb) => ({ Status: next, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
        .where('Id', '=', id)
        .execute();
    }
  }
}
