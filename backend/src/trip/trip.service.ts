import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { BookingStatus, lineStatusForTrip, refreshBookingHeaders, setLineStatus } from '../booking/booking-status';
import { Errors } from '../common/app.exception';
import { clampPage, clampPageSize, likeText, ymd, type Paged } from '../common/util';
import { DB } from '../database/database.module';
import { nextDocCode, type Db, type Trx } from '../database/db';
import { RateCardService } from '../rate-card/rate-card.service';
import { calcTrip, costAmount } from './trip-calc';
import type { TripDto } from './trip.dto';

export interface TripFilter {
  q?: string;
  carrierId?: number;
  status?: number;
  fromId?: number;
  toId?: number;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class TripService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly rates: RateCardService,
  ) {}

  async list(f: TripFilter): Promise<Paged<Record<string, unknown>>> {
    let qb = this.db
      .selectFrom('Trip as t')
      .innerJoin('Carrier as ca', 'ca.Id', 't.CarrierId')
      .innerJoin('Location as lf', 'lf.Id', 't.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 't.ToLocationId');
    if (f.q?.trim()) {
      const t = likeText(f.q);
      qb = qb.where((eb) => eb.or([eb('t.Code', 'like', t), eb('t.PlateNo', 'like', t), eb('t.DriverName', 'like', t), eb('t.InvoiceNo', 'like', t), eb('t.Note', 'like', t)]));
    }
    if (f.carrierId) qb = qb.where('t.CarrierId', '=', f.carrierId);
    if (f.status) qb = qb.where('t.Status', '=', f.status);
    if (f.fromId) qb = qb.where('t.FromLocationId', '=', f.fromId);
    if (f.toId) qb = qb.where('t.ToLocationId', '=', f.toId);
    if (f.dateFrom) qb = qb.where('t.TripDate', '>=', f.dateFrom);
    if (f.dateTo) qb = qb.where('t.TripDate', '<=', f.dateTo);
    const agg = await qb.select((eb) => [eb.fn.countAll<number>().as('n'), eb.fn.sum<number>('t.TotalAmount').as('amount')]).executeTakeFirst();
    const page = clampPage(f.page);
    const size = clampPageSize(f.pageSize);
    const rows = await qb
      .select([
        't.Id',
        't.Code',
        't.TripDate',
        't.Status',
        'ca.Name as CarrierName',
        'lf.Name as FromName',
        'lt.Name as ToName',
        't.Capacity',
        't.PlateNo',
        't.DriverName',
        't.FreightPrice',
        't.CostTotal',
        't.SurchargeTotal',
        't.TotalAmount',
        't.CreatorName',
        (eb) => eb.selectFrom('TripBooking as tb').select((e) => e.fn.countAll<number>().as('n')).whereRef('tb.TripId', '=', 't.Id').as('BookingCount'),
      ])
      .orderBy('t.TripDate', 'desc')
      .orderBy('t.Id', 'desc')
      .offset((page - 1) * size)
      .fetch(size)
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.Id,
        code: r.Code,
        tripDate: ymd(r.TripDate),
        status: r.Status,
        carrierName: r.CarrierName,
        fromName: r.FromName,
        toName: r.ToName,
        capacity: r.Capacity,
        plateNo: r.PlateNo,
        driverName: r.DriverName,
        freightPrice: r.FreightPrice,
        costTotal: r.CostTotal,
        surchargeTotal: r.SurchargeTotal,
        totalAmount: r.TotalAmount,
        creatorName: r.CreatorName,
        bookingCount: Number(r.BookingCount ?? 0),
      })),
      total: Number(agg?.n ?? 0),
      totalAmount: Number(agg?.amount ?? 0),
      page,
      pageSize: size,
    } as Paged<Record<string, unknown>>;
  }

  async get(id: number) {
    const t = await this.db.selectFrom('Trip').selectAll().where('Id', '=', id).executeTakeFirst();
    if (!t) throw Errors.notFound('Chuyến vận chuyển');
    const bookings = await this.db
      .selectFrom('TripBooking as tb')
      .innerJoin('BookingRequestLine as l', 'l.Id', 'tb.BookingLineId')
      .innerJoin('BookingRequest as b', 'b.Id', 'l.BookingRequestId')
      .innerJoin('Location as lf', 'lf.Id', 'l.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'l.ToLocationId')
      .innerJoin('Customer as c', 'c.Id', 'l.CustomerId')
      .selectAll('tb')
      .select([
        'b.Id as BookingId',
        'b.Code as BookingCode',
        'b.RequesterName',
        'b.Phone as RequesterPhone',
        'b.RequestDate',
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
      ])
      .where('tb.TripId', '=', id)
      .orderBy('tb.LineNo')
      .execute();
    const costs = await this.db.selectFrom('TripCost').selectAll().where('TripId', '=', id).orderBy('LineNo').execute();
    const card = t.RateCardId ? await this.db.selectFrom('RateCard').select(['ValidFrom', 'ValidTo']).where('Id', '=', t.RateCardId).executeTakeFirst() : undefined;
    return {
      id: t.Id,
      code: t.Code,
      creatorName: t.CreatorName,
      tripDate: ymd(t.TripDate),
      status: t.Status,
      carrierId: t.CarrierId,
      driverName: t.DriverName,
      driverPhone: t.DriverPhone,
      plateNo: t.PlateNo,
      fromLocationId: t.FromLocationId,
      toLocationId: t.ToLocationId,
      capacity: t.Capacity,
      km: t.Km,
      freightPrice: t.FreightPrice,
      rateCardId: t.RateCardId,
      rateValidFrom: ymd(card?.ValidFrom),
      rateValidTo: ymd(card?.ValidTo),
      pickupDate: ymd(t.PickupDate),
      dropDate: ymd(t.DropDate),
      invoiceNo: t.InvoiceNo,
      note: t.Note,
      costTotal: t.CostTotal,
      surchargeTotal: t.SurchargeTotal,
      totalAmount: t.TotalAmount,
      version: t.Version,
      bookings: bookings.map((b) => ({
        bookingLineId: b.BookingLineId,
        bookingId: b.BookingId,
        bookingCode: b.BookingCode,
        requesterName: b.RequesterName,
        requesterPhone: b.RequesterPhone,
        requestDate: ymd(b.RequestDate),
        fromLocationId: b.FromLocationId,
        fromName: b.FromName,
        toLocationId: b.ToLocationId,
        toName: b.ToName,
        customerId: b.CustomerId,
        customerName: b.CustomerName,
        packages: b.Packages,
        weightKg: b.WeightKg,
        volumeM3: b.VolumeM3,
        priority: b.Priority,
        readyDate: ymd(b.ReadyDate),
        expectedDate: ymd(b.ExpectedDate),
        receiverName: b.ReceiverName,
        receiverPhone: b.ReceiverPhone,
        pickupDate: ymd(b.PickupDate),
        dropDate: ymd(b.DropDate),
        dailyFuelPrice: b.DailyFuelPrice,
        quotedFuelPrice: b.QuotedFuelPrice,
        fuelLiters: b.FuelLiters,
        routeQuota: b.RouteQuota,
        increaseRate: b.IncreaseRate,
        surchargeAmount: b.SurchargeAmount,
        accountingUnitId: b.AccountingUnitId,
        allocatedAmount: b.AllocatedAmount,
      })),
      costs: costs.map((c) => ({
        fromLocationId: c.FromLocationId,
        toLocationId: c.ToLocationId,
        stopLocationId: c.StopLocationId,
        costTypeId: c.CostTypeId,
        price: c.Price,
        quantity: c.Quantity,
        pickupDate: ymd(c.PickupDate),
        dropDate: ymd(c.DropDate),
        amount: c.Amount,
        note: c.Note,
        isManual: c.IsManual,
      })),
    };
  }

  async create(dto: TripDto, user: AuthUser) {
    return this.db.transaction().execute(async (trx) => {
      const prepared = await this.prepare(trx, dto, null);
      const code = await nextDocCode(trx, 'VC', dto.tripDate);
      const r = await trx
        .insertInto('Trip')
        .values({ Code: code, CreatorId: user.id, CreatorName: user.fullName, CreatedBy: user.username, UpdatedBy: user.username, ...prepared.header })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      await this.writeLines(trx, r.Id, dto, prepared);
      await this.syncBookings(trx, [], prepared.lineIds, dto.status);
      return { id: r.Id, code };
    });
  }

  async update(id: number, dto: TripDto, user: AuthUser) {
    if (dto.version === undefined) throw Errors.invalid('Thiếu phiên bản dữ liệu (version).');
    await this.db.transaction().execute(async (trx) => {
      const t = await trx.selectFrom('Trip').select(['Id', 'Version']).where('Id', '=', id).executeTakeFirst();
      if (!t) throw Errors.notFound('Chuyến vận chuyển');
      if (t.Version !== dto.version) throw Errors.stale();
      const before = (await trx.selectFrom('TripBooking').select('BookingLineId').where('TripId', '=', id).execute()).map((r) => r.BookingLineId);
      const prepared = await this.prepare(trx, dto, id);
      await trx
        .updateTable('Trip')
        .set((eb) => ({ ...prepared.header, UpdatedBy: user.username, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
        .where('Id', '=', id)
        .execute();
      await trx.deleteFrom('TripBooking').where('TripId', '=', id).execute();
      await trx.deleteFrom('TripCost').where('TripId', '=', id).execute();
      await this.writeLines(trx, id, dto, prepared);
      await this.syncBookings(trx, before, prepared.lineIds, dto.status);
    });
  }

  async remove(id: number) {
    await this.db.transaction().execute(async (trx) => {
      const before = (await trx.selectFrom('TripBooking').select('BookingLineId').where('TripId', '=', id).execute()).map((r) => r.BookingLineId);
      const r = await trx.deleteFrom('Trip').where('Id', '=', id).executeTakeFirst();
      if (Number(r.numDeletedRows) === 0) throw Errors.notFound('Chuyến vận chuyển');
      await this.syncBookings(trx, before, [], 0);
    });
  }

  /** Kiểm dữ liệu, giữ giá đã lưu hoặc kiểm báo giá mới nhất tại Ngày lập, tính tiền */
  private async prepare(trx: Trx, dto: TripDto, tripId: number | null) {
    if (dto.pickupDate > dto.dropDate) throw Errors.invalid('Ngày nhận phải trước hoặc bằng ngày hạ.');
    const lineIds = dto.bookings.map((b) => b.bookingLineId);
    if (new Set(lineIds).size !== lineIds.length) throw Errors.invalid('Một dòng yêu cầu book xe bị chọn hai lần.');
    dto.bookings.forEach((b, i) => {
      if (b.pickupDate > b.dropDate) throw Errors.invalid(`Yêu cầu dòng ${i + 1}: ngày nhận hàng phải trước hoặc bằng ngày hạ hàng.`);
    });

    const lines = await trx
      .selectFrom('BookingRequestLine as l')
      .leftJoin('TripBooking as tb', 'tb.BookingLineId', 'l.Id')
      .leftJoin('Trip as t', 't.Id', 'tb.TripId')
      .select(['l.Id', 'l.FromLocationId', 'l.ToLocationId', 'l.Status', 'l.VolumeM3', 'l.WeightKg', 'tb.TripId', 't.Code as TripCode'])
      .where('l.Id', 'in', lineIds)
      .execute();
    if (lines.length !== lineIds.length) throw Errors.invalid('Có dòng yêu cầu book xe không còn tồn tại. Hãy lấy dữ liệu lại.');
    const byId = new Map(lines.map((l) => [l.Id, l]));
    for (const l of lines) {
      if (l.TripId !== null && l.TripId !== tripId) throw Errors.conflict('LINE_TAKEN', `Có dòng yêu cầu đã được xếp vào chuyến ${l.TripCode}. Hãy lấy dữ liệu lại.`);
      if (l.TripId === null && l.Status !== BookingStatus.WAITING) throw Errors.conflict('LINE_NOT_WAITING', 'Có dòng yêu cầu không còn ở trạng thái Chờ xác nhận book xe. Hãy lấy dữ liệu lại.');
    }
    const first = lines[0];
    if (lines.some((l) => l.FromLocationId !== first.FromLocationId || l.ToLocationId !== first.ToLocationId)) {
      throw Errors.invalid('Chỉ ghép các yêu cầu cùng nơi đi và nơi đến vào một chuyến.');
    }

    const carrier = await trx.selectFrom('Carrier').select(['Id']).where('Id', '=', dto.carrierId).executeTakeFirst();
    if (!carrier) throw Errors.invalid('Nhà cung cấp không tồn tại.');
    const route = await this.quote(trx, dto, tripId, first.FromLocationId, first.ToLocationId);

    const unitIds = [...new Set(dto.bookings.map((b) => b.accountingUnitId).filter((x): x is number => !!x))];
    if (unitIds.length) {
      const units = await trx.selectFrom('AccountingUnit').select('Id').where('Id', 'in', unitIds).execute();
      if (units.length !== unitIds.length) throw Errors.invalid('Có đơn vị hạch toán không tồn tại.');
    }
    const locIds = [...new Set(dto.costs.flatMap((c) => [c.fromLocationId, c.toLocationId, ...(c.stopLocationId ? [c.stopLocationId] : [])]))];
    if (locIds.length) {
      const locs = await trx.selectFrom('Location').select('Id').where('Id', 'in', locIds).execute();
      if (locs.length !== locIds.length) throw Errors.invalid('Chi phí có địa điểm không tồn tại.');
    }
    const typeIds = [...new Set(dto.costs.map((c) => c.costTypeId))];
    if (typeIds.length) {
      const types = await trx.selectFrom('CostType').select('Id').where('Id', 'in', typeIds).execute();
      if (types.length !== typeIds.length) throw Errors.invalid('Có loại chi phí không tồn tại.');
    }

    const calc = calcTrip(
      route.price,
      dto.bookings.map((b) => {
        const l = byId.get(b.bookingLineId)!;
        return { volumeM3: l.VolumeM3, weightKg: l.WeightKg, dailyFuelPrice: b.dailyFuelPrice ?? null, quotedFuelPrice: b.quotedFuelPrice ?? null, fuelLiters: b.fuelLiters ?? null };
      }),
      dto.costs.map((c) => costAmount(c.price, c.quantity)),
    );

    return {
      lineIds,
      calc,
      header: {
        TripDate: dto.tripDate,
        Status: dto.status,
        CarrierId: dto.carrierId,
        DriverName: dto.driverName ?? null,
        DriverPhone: dto.driverPhone ?? null,
        PlateNo: dto.plateNo ?? null,
        FromLocationId: first.FromLocationId,
        ToLocationId: first.ToLocationId,
        Capacity: route.capacity,
        Km: route.km,
        FreightPrice: route.price,
        RateCardId: route.rateCardId,
        PickupDate: dto.pickupDate,
        DropDate: dto.dropDate,
        InvoiceNo: dto.invoiceNo ?? null,
        Note: dto.note ?? null,
        CostTotal: calc.costTotal,
        SurchargeTotal: calc.surchargeTotal,
        TotalAmount: calc.totalAmount,
      },
    };
  }

  /**
   * Giá cước của chuyến (Q06 ngày 09/12/2026): chuyến giữ giá đã lưu, chỉ đổi khi người dùng bấm "Lấy báo giá" hoặc đổi
   * nhà cung cấp, tuyến, tải trọng. Báo giá đã duyệt không sửa được nên cùng báo giá + tải trọng thì giá luôn như lúc lưu.
   * Báo giá mới phải đúng báo giá đã duyệt mới nhất tại Ngày lập (giống kết quả nút Lấy báo giá), tránh lưu giá đã cũ.
   */
  private async quote(trx: Trx, dto: TripDto, tripId: number | null, fromId: number, toId: number) {
    const stored = tripId
      ? await trx.selectFrom('Trip').select(['CarrierId', 'FromLocationId', 'ToLocationId', 'Capacity', 'Km', 'FreightPrice', 'RateCardId']).where('Id', '=', tripId).executeTakeFirst()
      : undefined;
    if (
      stored &&
      stored.RateCardId === dto.rateCardId &&
      stored.CarrierId === dto.carrierId &&
      stored.FromLocationId === fromId &&
      stored.ToLocationId === toId &&
      stored.Capacity.trim().toLowerCase() === dto.capacity.trim().toLowerCase()
    ) {
      return { rateCardId: stored.RateCardId, capacity: stored.Capacity, km: stored.Km, price: stored.FreightPrice };
    }
    const routes = await this.rates.findRoutes(trx, dto.carrierId, fromId, toId, dto.tripDate);
    const route = routes.find((r) => r.capacity.trim().toLowerCase() === dto.capacity.trim().toLowerCase());
    const day = `${dto.tripDate.slice(8, 10)}/${dto.tripDate.slice(5, 7)}/${dto.tripDate.slice(0, 4)}`;
    if (!route) {
      throw Errors.conflict(
        'RATE_NOT_FOUND',
        routes.length
          ? `Báo giá đã duyệt hiệu lực ngày ${day} không có tải trọng "${dto.capacity}" cho tuyến này. Chọn một trong: ${routes.map((r) => r.capacity).join(', ')}.`
          : `Nhà cung cấp chưa có báo giá đã duyệt cho tuyến này, hiệu lực ngày ${day}. Kiểm tra màn Tuyến và giá cước.`,
      );
    }
    if (route.rateCardId !== dto.rateCardId) {
      throw Errors.conflict('RATE_CHANGED', 'Báo giá đã thay đổi từ lúc lấy báo giá (có báo giá mới được duyệt, hoặc đã đổi ngày lập, tuyến). Bấm "Lấy báo giá" rồi lưu lại.');
    }
    return route;
  }

  private async writeLines(trx: Trx, tripId: number, dto: TripDto, prepared: Awaited<ReturnType<TripService['prepare']>>) {
    for (const [i, b] of dto.bookings.entries()) {
      const c = prepared.calc.bookings[i];
      await trx
        .insertInto('TripBooking')
        .values({
          TripId: tripId,
          BookingLineId: b.bookingLineId,
          LineNo: i + 1,
          PickupDate: b.pickupDate,
          DropDate: b.dropDate,
          DailyFuelPrice: b.dailyFuelPrice ?? null,
          QuotedFuelPrice: b.quotedFuelPrice ?? null,
          FuelLiters: b.fuelLiters ?? null,
          RouteQuota: c.routeQuota,
          IncreaseRate: c.increaseRate,
          SurchargeAmount: c.surchargeAmount,
          AccountingUnitId: b.accountingUnitId ?? null,
          AllocatedAmount: c.allocatedAmount,
        })
        .execute();
    }
    for (const [i, c] of dto.costs.entries()) {
      await trx
        .insertInto('TripCost')
        .values({
          TripId: tripId,
          LineNo: i + 1,
          FromLocationId: c.fromLocationId,
          ToLocationId: c.toLocationId,
          StopLocationId: c.stopLocationId ?? null,
          CostTypeId: c.costTypeId,
          Price: c.price,
          Quantity: c.quantity,
          PickupDate: c.pickupDate ?? dto.pickupDate,
          DropDate: c.dropDate ?? dto.dropDate,
          Amount: costAmount(c.price, c.quantity),
          Note: c.note ?? null,
          IsManual: c.isManual,
        })
        .execute();
    }
  }

  /** Dòng bị gỡ khỏi chuyến về Chờ xác nhận book xe; dòng trong chuyến theo trạng thái chuyến; tính lại trạng thái header */
  private async syncBookings(trx: Trx, before: number[], after: number[], tripStatus: number) {
    const keep = new Set(after);
    const released = before.filter((id) => !keep.has(id));
    if (released.length) await setLineStatus(trx, released, BookingStatus.WAITING);
    if (after.length) await setLineStatus(trx, after, lineStatusForTrip(tripStatus));
    const all = [...released, ...after];
    if (!all.length) return;
    const headers = await trx.selectFrom('BookingRequestLine').select('BookingRequestId').distinct().where('Id', 'in', all).execute();
    await refreshBookingHeaders(
      trx,
      headers.map((h) => h.BookingRequestId),
    );
  }
}
