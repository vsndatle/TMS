import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { isDispatcher, type AuthUser } from '../auth/auth.types';
import { Errors } from '../common/app.exception';
import { clampPage, clampPageSize, likeText, ymd, type Paged } from '../common/util';
import { DB } from '../database/database.module';
import { nextDocCode, type Db, type Trx } from '../database/db';
import { BookingStatus, LineStatus, TripStatus } from './booking-status';
import type { BookingDto, BookingLineDto } from './booking.dto';

export interface BookingFilter {
  q?: string;
  requester?: string;
  phone?: string;
  note?: string;
  status?: number;
  carrierId?: number;
  dateFrom?: string;
  dateTo?: string;
  mine?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PendingFilter {
  fromId?: number;
  toId?: number;
  priority?: number;
  requestFrom?: string;
  requestTo?: string;
  expectedFrom?: string;
  expectedTo?: string;
}

/**
 * Nhà cung cấp của các chuyến đã xác nhận (Đang booking, Đã nhận hàng) chở dòng của yêu cầu: cột Nhà cung cấp ở danh sách.
 * Chuyến Tạo mới chưa chốt xe (một dòng có thể nằm trong nhiều chuyến Tạo mới) nên không tính.
 */
const carriersOf = sql<string | null>`STUFF((
  SELECT DISTINCT N', ' + ca.Name
  FROM dbo.BookingRequestLine l
  JOIN dbo.TripBooking tb ON tb.BookingLineId = l.Id
  JOIN dbo.Trip t ON t.Id = tb.TripId
  JOIN dbo.Carrier ca ON ca.Id = t.CarrierId
  WHERE l.BookingRequestId = b.Id AND t.Status <> ${TripStatus.NEW}
  FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '')`;

/** Mã các chuyến Tạo mới đang chứa dòng l (cột "Đang trong chuyến nháp" ở Lấy dữ liệu) */
const draftTripsOf = sql<string | null>`STUFF((
  SELECT N', ' + t.Code
  FROM dbo.TripBooking tb
  JOIN dbo.Trip t ON t.Id = tb.TripId
  WHERE tb.BookingLineId = l.Id AND t.Status = ${TripStatus.NEW}
  ORDER BY t.Code
  FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '')`;

/** Dòng mang trạng thái header người dùng chọn (Tạo mới, Chờ xác nhận, Hủy: cùng mã ở header và dòng) */
const lineStatusOfHeader = (status: number) =>
  status === BookingStatus.CANCELLED ? LineStatus.CANCELLED : status === BookingStatus.WAITING ? LineStatus.WAITING : LineStatus.NEW;

@Injectable()
export class BookingService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(f: BookingFilter, user: AuthUser): Promise<Paged<Record<string, unknown>>> {
    let qb = this.db.selectFrom('BookingRequest as b');
    if (f.q?.trim()) qb = qb.where((eb) => eb.or([eb('b.Code', 'like', likeText(f.q!)), eb('b.RequesterName', 'like', likeText(f.q!)), eb('b.Note', 'like', likeText(f.q!))]));
    if (f.requester?.trim()) qb = qb.where('b.RequesterName', 'like', likeText(f.requester));
    if (f.phone?.trim()) qb = qb.where('b.Phone', 'like', likeText(f.phone));
    if (f.note?.trim()) qb = qb.where('b.Note', 'like', likeText(f.note));
    if (f.status) qb = qb.where('b.Status', '=', f.status);
    if (f.dateFrom) qb = qb.where('b.RequestDate', '>=', f.dateFrom);
    if (f.dateTo) qb = qb.where('b.RequestDate', '<=', f.dateTo);
    if (f.mine) qb = qb.where('b.RequesterId', '=', user.id);
    if (f.carrierId) {
      qb = qb.where(({ exists, selectFrom }) =>
        exists(
          selectFrom('BookingRequestLine as l')
            .innerJoin('TripBooking as tb', 'tb.BookingLineId', 'l.Id')
            .innerJoin('Trip as t', 't.Id', 'tb.TripId')
            .select('l.Id')
            .whereRef('l.BookingRequestId', '=', 'b.Id')
            .where('t.Status', '<>', TripStatus.NEW)
            .where('t.CarrierId', '=', f.carrierId!),
        ),
      );
    }
    const total = Number((await qb.select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirst())?.n ?? 0);
    const page = clampPage(f.page);
    const size = clampPageSize(f.pageSize);
    const rows = await qb
      .select([
        'b.Id',
        'b.Code',
        'b.RequesterId',
        'b.RequesterName',
        'b.Phone',
        'b.RequestDate',
        'b.Priority',
        'b.Status',
        'b.Note',
        (eb) => eb.selectFrom('BookingRequestLine as l').select((e) => e.fn.countAll<number>().as('n')).whereRef('l.BookingRequestId', '=', 'b.Id').as('LineCount'),
        carriersOf.as('Carriers'),
      ])
      .orderBy('b.RequestDate', 'desc')
      .orderBy('b.Id', 'desc')
      .offset((page - 1) * size)
      .fetch(size)
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.Id,
        code: r.Code,
        requesterId: r.RequesterId,
        requesterName: r.RequesterName,
        phone: r.Phone,
        requestDate: ymd(r.RequestDate),
        priority: r.Priority,
        status: r.Status,
        note: r.Note,
        lineCount: Number(r.LineCount ?? 0),
        carriers: r.Carriers,
        canEdit: isDispatcher(user) || r.RequesterId === user.id,
      })),
      total,
      page,
      pageSize: size,
    };
  }

  async get(id: number, user: AuthUser) {
    const b = await this.db.selectFrom('BookingRequest').selectAll().where('Id', '=', id).executeTakeFirst();
    if (!b) throw Errors.notFound('Yêu cầu book xe');
    const lines = await this.db.selectFrom('BookingRequestLine as l').selectAll('l').where('l.BookingRequestId', '=', id).orderBy('l.LineNo').execute();
    // Một dòng nằm được trong nhiều chuyến Tạo mới, tối đa một chuyến đã xác nhận: chuyến đã xác nhận xếp trước
    const trips = await this.db
      .selectFrom('TripBooking as tb')
      .innerJoin('Trip as t', 't.Id', 'tb.TripId')
      .innerJoin('BookingRequestLine as l', 'l.Id', 'tb.BookingLineId')
      .select(['tb.BookingLineId', 't.Id', 't.Code', 't.Status'])
      .where('l.BookingRequestId', '=', id)
      .orderBy('t.Status', 'desc')
      .orderBy('t.Code')
      .execute();
    const tripsOf = (lineId: number) => trips.filter((t) => t.BookingLineId === lineId).map((t) => ({ id: t.Id, code: t.Code, status: t.Status }));
    const locked = trips.length > 0;
    return {
      id: b.Id,
      code: b.Code,
      requesterId: b.RequesterId,
      requesterName: b.RequesterName,
      requestDate: ymd(b.RequestDate),
      priority: b.Priority,
      status: b.Status,
      phone: b.Phone,
      note: b.Note,
      version: b.Version,
      locked,
      canEdit: isDispatcher(user) || b.RequesterId === user.id,
      lines: lines.map((l) => ({
        id: l.Id,
        fromLocationId: l.FromLocationId,
        toLocationId: l.ToLocationId,
        packages: l.Packages,
        weightKg: l.WeightKg,
        volumeM3: l.VolumeM3,
        customerId: l.CustomerId,
        priority: l.Priority,
        readyDate: ymd(l.ReadyDate),
        expectedDate: ymd(l.ExpectedDate),
        receiverName: l.ReceiverName,
        receiverPhone: l.ReceiverPhone,
        status: l.Status,
        trips: tripsOf(l.Id),
      })),
    };
  }

  async create(dto: BookingDto, user: AuthUser) {
    if (dto.status === BookingStatus.CANCELLED) throw Errors.invalid('Yêu cầu mới không thể ở trạng thái Hủy booking.');
    return this.db.transaction().execute(async (trx) => {
      await this.validateRefs(trx, dto.lines);
      const code = await nextDocCode(trx, 'YC', dto.requestDate);
      const r = await trx
        .insertInto('BookingRequest')
        .values({
          Code: code,
          RequesterId: user.id,
          RequesterName: user.fullName,
          RequestDate: dto.requestDate,
          Priority: dto.priority ?? null,
          Status: dto.status,
          Phone: dto.phone ?? user.phone ?? null,
          Note: dto.note ?? null,
          CreatedBy: user.username,
          UpdatedBy: user.username,
        })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      for (const [i, l] of dto.lines.entries()) await this.insertLine(trx, r.Id, i + 1, l, lineStatusOfHeader(dto.status));
      return { id: r.Id, code };
    });
  }

  async update(id: number, dto: BookingDto, user: AuthUser) {
    if (dto.version === undefined) throw Errors.invalid('Thiếu phiên bản dữ liệu (version).');
    await this.db.transaction().execute(async (trx) => {
      const b = await trx.selectFrom('BookingRequest').select(['Id', 'RequesterId', 'Status', 'Version']).where('Id', '=', id).executeTakeFirst();
      if (!b) throw Errors.notFound('Yêu cầu book xe');
      if (!isDispatcher(user) && b.RequesterId !== user.id) throw Errors.forbidden('Chỉ người tạo yêu cầu hoặc bộ phận điều phối được sửa yêu cầu này.');
      if (b.Version !== dto.version) throw Errors.stale();

      const current = await trx.selectFrom('BookingRequestLine').select('Id').where('BookingRequestId', '=', id).execute();
      const inTrip = await trx
        .selectFrom('BookingRequestLine as l')
        .innerJoin('TripBooking as tb', 'tb.BookingLineId', 'l.Id')
        .select('l.Id')
        .where('l.BookingRequestId', '=', id)
        .executeTakeFirst();

      if (inTrip) {
        // Đã có dòng xếp chuyến (kể cả chuyến Tạo mới): trạng thái, chi tiết giao nhận do chuyến quản lý; chỉ sửa thông tin liên hệ, ghi chú, ưu tiên
        if (dto.status !== b.Status) throw Errors.conflict('BOOKING_LOCKED', 'Yêu cầu đã được xếp chuyến nên không đổi trạng thái được. Liên hệ bộ phận điều phối nếu cần gỡ khỏi chuyến.');
        await trx
          .updateTable('BookingRequest')
          .set((eb) => ({ Priority: dto.priority ?? null, Phone: dto.phone ?? null, Note: dto.note ?? null, UpdatedBy: user.username, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
          .where('Id', '=', id)
          .execute();
        return;
      }

      await this.validateRefs(trx, dto.lines);
      const known = new Set(current.map((l) => l.Id));
      for (const l of dto.lines) if (l.id && !known.has(l.id)) throw Errors.invalid('Dòng chi tiết không thuộc yêu cầu này.');
      const keep = new Set(dto.lines.filter((l) => l.id).map((l) => l.id!));
      const removed = current.filter((l) => !keep.has(l.Id)).map((l) => l.Id);
      if (removed.length) await trx.deleteFrom('BookingRequestLine').where('Id', 'in', removed).execute();

      await trx
        .updateTable('BookingRequest')
        .set((eb) => ({
          RequestDate: dto.requestDate,
          Priority: dto.priority ?? null,
          Status: dto.status,
          Phone: dto.phone ?? null,
          Note: dto.note ?? null,
          UpdatedBy: user.username,
          UpdatedAt: new Date(),
          Version: eb('Version', '+', 1),
        }))
        .where('Id', '=', id)
        .execute();

      for (const [i, l] of dto.lines.entries()) {
        if (l.id) {
          await trx
            .updateTable('BookingRequestLine')
            .set({ ...this.lineValues(l), LineNo: i + 1, Status: lineStatusOfHeader(dto.status) })
            .where('Id', '=', l.id)
            .execute();
        } else {
          await this.insertLine(trx, id, i + 1, l, lineStatusOfHeader(dto.status));
        }
      }
    });
  }

  async remove(id: number, user: AuthUser) {
    await this.db.transaction().execute(async (trx) => {
      const b = await trx.selectFrom('BookingRequest').select(['Id', 'RequesterId']).where('Id', '=', id).executeTakeFirst();
      if (!b) throw Errors.notFound('Yêu cầu book xe');
      if (!isDispatcher(user) && b.RequesterId !== user.id) throw Errors.forbidden('Chỉ người tạo yêu cầu hoặc bộ phận điều phối được xóa yêu cầu này.');
      const inTrip = await trx
        .selectFrom('BookingRequestLine as l')
        .innerJoin('TripBooking as tb', 'tb.BookingLineId', 'l.Id')
        .select('l.Id')
        .where('l.BookingRequestId', '=', id)
        .executeTakeFirst();
      if (inTrip) throw Errors.conflict('BOOKING_LOCKED', 'Yêu cầu đã được xếp chuyến nên không xóa được. Hãy gỡ khỏi chuyến trước.');
      await trx.deleteFrom('BookingRequest').where('Id', '=', id).execute();
    });
  }

  /**
   * Nguồn của nút "Lấy dữ liệu" ở Chuyến vận chuyển: dòng giao nhận đang Chờ xác nhận, mọi tuyến (phản hồi BA đợt 1).
   * Dòng đang trong chuyến Tạo mới vẫn lấy được (đã chốt 11/12/2026), kèm mã các chuyến đó để điều phối biết.
   */
  async pendingLines(f: PendingFilter) {
    let qb = this.db
      .selectFrom('BookingRequestLine as l')
      .innerJoin('BookingRequest as b', 'b.Id', 'l.BookingRequestId')
      .innerJoin('Location as lf', 'lf.Id', 'l.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'l.ToLocationId')
      .innerJoin('Customer as c', 'c.Id', 'l.CustomerId')
      .where('l.Status', '=', LineStatus.WAITING);
    if (f.fromId) qb = qb.where('l.FromLocationId', '=', f.fromId);
    if (f.toId) qb = qb.where('l.ToLocationId', '=', f.toId);
    if (f.priority) qb = qb.where('l.Priority', '=', f.priority);
    if (f.requestFrom) qb = qb.where('b.RequestDate', '>=', f.requestFrom);
    if (f.requestTo) qb = qb.where('b.RequestDate', '<=', f.requestTo);
    if (f.expectedFrom) qb = qb.where('l.ExpectedDate', '>=', f.expectedFrom);
    if (f.expectedTo) qb = qb.where('l.ExpectedDate', '<=', f.expectedTo);
    const rows = await qb
      .select([
        'l.Id',
        'b.Id as BookingId',
        'b.Code',
        'b.RequesterName',
        'b.Phone',
        'b.RequestDate',
        'b.Note',
        'l.FromLocationId',
        'lf.Name as FromName',
        'l.ToLocationId',
        'lt.Name as ToName',
        'l.CustomerId',
        'c.Name as CustomerName',
        'l.Packages',
        'l.WeightKg',
        'l.VolumeM3',
        'l.Priority',
        'l.ReadyDate',
        'l.ExpectedDate',
        'l.ReceiverName',
        'l.ReceiverPhone',
        draftTripsOf.as('DraftTrips'),
      ])
      .orderBy('l.ExpectedDate')
      .orderBy('b.Code')
      .orderBy('l.LineNo')
      .top(1000)
      .execute();
    return rows.map((r) => ({
      bookingLineId: r.Id,
      bookingId: r.BookingId,
      bookingCode: r.Code,
      requesterName: r.RequesterName,
      requesterPhone: r.Phone,
      requestDate: ymd(r.RequestDate),
      note: r.Note,
      fromLocationId: r.FromLocationId,
      fromName: r.FromName,
      toLocationId: r.ToLocationId,
      toName: r.ToName,
      customerId: r.CustomerId,
      customerName: r.CustomerName,
      packages: r.Packages,
      weightKg: r.WeightKg,
      volumeM3: r.VolumeM3,
      priority: r.Priority,
      readyDate: ymd(r.ReadyDate),
      expectedDate: ymd(r.ExpectedDate),
      receiverName: r.ReceiverName,
      receiverPhone: r.ReceiverPhone,
      draftTrips: r.DraftTrips,
    }));
  }

  private lineValues(l: BookingLineDto) {
    return {
      FromLocationId: l.fromLocationId,
      ToLocationId: l.toLocationId,
      Packages: l.packages,
      WeightKg: l.weightKg,
      VolumeM3: l.volumeM3,
      CustomerId: l.customerId,
      Priority: l.priority ?? null,
      ReadyDate: l.readyDate ?? null,
      ExpectedDate: l.expectedDate ?? null,
      ReceiverName: l.receiverName ?? null,
      ReceiverPhone: l.receiverPhone ?? null,
    };
  }

  private async insertLine(trx: Trx, bookingId: number, lineNo: number, l: BookingLineDto, status: number) {
    await trx
      .insertInto('BookingRequestLine')
      .values({ BookingRequestId: bookingId, LineNo: lineNo, Status: status, ...this.lineValues(l) })
      .execute();
  }

  private async validateRefs(trx: Trx, lines: BookingLineDto[]) {
    lines.forEach((l, i) => {
      if (l.fromLocationId === l.toLocationId) throw Errors.invalid(`Dòng ${i + 1}: nơi đi và nơi đến phải khác nhau.`);
      if (l.readyDate && l.expectedDate && l.readyDate > l.expectedDate) throw Errors.invalid(`Dòng ${i + 1}: ngày xong hàng phải trước ngày mong muốn hàng về.`);
    });
    const locIds = [...new Set(lines.flatMap((l) => [l.fromLocationId, l.toLocationId]))];
    const locs = await trx.selectFrom('Location').select('Id').where('Id', 'in', locIds).execute();
    if (locs.length !== locIds.length) throw Errors.invalid('Có địa điểm không tồn tại.');
    const custIds = [...new Set(lines.map((l) => l.customerId))];
    const custs = await trx.selectFrom('Customer').select('Id').where('Id', 'in', custIds).execute();
    if (custs.length !== custIds.length) throw Errors.invalid('Có khách hàng không tồn tại.');
  }
}
