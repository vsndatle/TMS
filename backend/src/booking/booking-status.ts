import type { Trx } from '../database/db';

/**
 * Trạng thái header yêu cầu book xe (phản hồi BA đợt 1, 11/12/2026). Người dùng chọn Tạo mới, Chờ xác nhận, Hủy booking;
 * các trạng thái còn lại hệ thống tính từ các dòng chi tiết (bookingHeaderStatus).
 */
export const BookingStatus = { NEW: 1, WAITING: 2, PARTIAL_CONFIRMED: 3, CONFIRMED: 4, PARTIAL_DONE: 5, DONE: 6, CANCELLED: 7 } as const;
/** Trạng thái người dùng chọn được trên header */
export const BOOKING_USER_STATUSES: number[] = [BookingStatus.NEW, BookingStatus.WAITING, BookingStatus.CANCELLED];
/** Trạng thái dòng chi tiết giao nhận: Tạo mới, Chờ xác nhận, Hủy theo header; Xác nhận booking, Đã nhận hàng theo chuyến */
export const LineStatus = { NEW: 1, WAITING: 2, CONFIRMED: 3, RECEIVED: 4, CANCELLED: 7 } as const;
/** Trạng thái chuyến vận chuyển */
export const TripStatus = { NEW: 1, BOOKING: 2, RECEIVED: 3 } as const;

/**
 * Trạng thái dòng theo các chuyến đang chứa dòng. Dòng nằm được trong nhiều chuyến Tạo mới nhưng chỉ một chuyến Đang booking
 * hoặc Đã nhận hàng (TripService kiểm khi lưu). Chuyến Tạo mới chưa xác nhận gì: dòng vẫn Chờ xác nhận.
 */
export function lineStatusFromTrips(tripStatuses: number[]): number {
  if (tripStatuses.includes(TripStatus.RECEIVED)) return LineStatus.RECEIVED;
  if (tripStatuses.includes(TripStatus.BOOKING)) return LineStatus.CONFIRMED;
  return LineStatus.WAITING;
}

/**
 * Trạng thái header từ các dòng (bỏ dòng hủy), xét theo thứ tự:
 * mọi dòng Đã nhận hàng → Hoàn thành; có dòng Đã nhận hàng → Hoàn thành 1 phần;
 * mọi dòng Xác nhận booking → Xác nhận booking toàn phần; có dòng Xác nhận booking → Xác nhận booking 1 phần;
 * không dòng nào qua bước xác nhận → giữ trạng thái người dùng chọn (header do hệ thống tính thì về Chờ xác nhận).
 * Migration 0003 đổi dữ liệu cũ theo đúng quy tắc này.
 */
export function bookingHeaderStatus(current: number, lineStatuses: number[]): number {
  if (current === BookingStatus.CANCELLED) return current;
  const active = lineStatuses.filter((s) => s !== LineStatus.CANCELLED);
  const received = active.filter((s) => s === LineStatus.RECEIVED).length;
  const confirmed = active.filter((s) => s === LineStatus.CONFIRMED).length;
  if (active.length && received === active.length) return BookingStatus.DONE;
  if (received) return BookingStatus.PARTIAL_DONE;
  if (active.length && confirmed === active.length) return BookingStatus.CONFIRMED;
  if (confirmed) return BookingStatus.PARTIAL_CONFIRMED;
  return BOOKING_USER_STATUSES.includes(current) ? current : BookingStatus.WAITING;
}

/**
 * Tính lại trạng thái các dòng theo chuyến đang chứa chúng, rồi trạng thái header của các yêu cầu liên quan.
 * Gọi sau mọi thay đổi chuyến (lưu, đổi trạng thái, gỡ dòng, xóa chuyến): chuyến lùi trạng thái thì dòng, header lùi theo.
 */
export async function syncLineStatuses(trx: Trx, lineIds: number[]) {
  const ids = [...new Set(lineIds)];
  if (!ids.length) return;
  const statusOf = new Map<number, number[]>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await trx
      .selectFrom('TripBooking as tb')
      .innerJoin('Trip as t', 't.Id', 'tb.TripId')
      .select(['tb.BookingLineId', 't.Status'])
      .where('tb.BookingLineId', 'in', chunk)
      .execute();
    for (const r of rows) statusOf.set(r.BookingLineId, [...(statusOf.get(r.BookingLineId) ?? []), r.Status]);
  }
  const byStatus = new Map<number, number[]>();
  for (const id of ids) {
    const s = lineStatusFromTrips(statusOf.get(id) ?? []);
    byStatus.set(s, [...(byStatus.get(s) ?? []), id]);
  }
  for (const [status, group] of byStatus) {
    for (let i = 0; i < group.length; i += 500) {
      await trx.updateTable('BookingRequestLine').set({ Status: status }).where('Id', 'in', group.slice(i, i + 500)).execute();
    }
  }
  const headers: number[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await trx.selectFrom('BookingRequestLine').select('BookingRequestId').distinct().where('Id', 'in', ids.slice(i, i + 500)).execute();
    headers.push(...rows.map((r) => r.BookingRequestId));
  }
  await refreshBookingHeaders(trx, headers);
}

/** Tính lại trạng thái header từ các dòng (bookingHeaderStatus); tăng Version khi đổi để màn hình đang mở phải tải lại */
export async function refreshBookingHeaders(trx: Trx, bookingIds: number[]) {
  for (const id of [...new Set(bookingIds)]) {
    const header = await trx.selectFrom('BookingRequest').select('Status').where('Id', '=', id).executeTakeFirst();
    if (!header) continue;
    const lines = (await trx.selectFrom('BookingRequestLine').select('Status').where('BookingRequestId', '=', id).execute()).map((l) => l.Status);
    const next = bookingHeaderStatus(header.Status, lines);
    if (next !== header.Status) {
      await trx
        .updateTable('BookingRequest')
        .set((eb) => ({ Status: next, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
        .where('Id', '=', id)
        .execute();
    }
  }
}
