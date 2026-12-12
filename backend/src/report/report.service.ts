import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { LineStatus, TripStatus } from '../booking/booking-status';
import { Errors } from '../common/app.exception';
import { clampPage, clampPageSize, likeText, today, ymd } from '../common/util';
import { DB } from '../database/database.module';
import type { Db } from '../database/db';

export interface DetailFilter {
  requestFrom?: string;
  requestTo?: string;
  readyFrom?: string;
  readyTo?: string;
  expectedFrom?: string;
  expectedTo?: string;
  carrierId?: number;
  status?: number;
  requester?: string;
  customer?: string;
  from?: string;
  to?: string;
  driverPhone?: string;
  plateNo?: string;
  page?: number;
  pageSize?: number;
}

export interface DetailRow {
  lineId: number;
  bookingId: number;
  bookingCode: string;
  requestDate: string | null;
  requesterName: string;
  requesterPhone: string | null;
  customerName: string;
  carrierName: string | null;
  tripId: number | null;
  tripCode: string | null;
  driverName: string | null;
  driverPhone: string | null;
  plateNo: string | null;
  fromName: string;
  toName: string;
  capacity: string | null;
  km: number | null;
  packages: number;
  weightKg: number;
  volumeM3: number;
  readyDate: string | null;
  expectedDate: string | null;
  priority: number | null;
  amount: number | null;
  status: number;
  note: string | null;
  accountingUnit: string | null;
}

export const UNASSIGNED = 'Chưa xác định';

@Injectable()
export class ReportService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Báo cáo chi tiết yêu cầu book xe: mỗi dòng chi tiết giao nhận một dòng, kèm thông tin chuyến (nếu đã xếp).
   * Một dòng nằm được trong nhiều chuyến Tạo mới: lấy chuyến đã xác nhận nếu có, không thì chuyến Tạo mới lập sau cùng.
   */
  async bookingDetail(f: DetailFilter, all = false) {
    let qb = this.db
      .selectFrom('BookingRequestLine as l')
      .innerJoin('BookingRequest as b', 'b.Id', 'l.BookingRequestId')
      .innerJoin('Location as lf', 'lf.Id', 'l.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'l.ToLocationId')
      .innerJoin('Customer as c', 'c.Id', 'l.CustomerId')
      .leftJoin('TripBooking as tb', (join) =>
        join.onRef('tb.BookingLineId', '=', 'l.Id').on((eb) =>
          eb(
            'tb.TripId',
            '=',
            eb
              .selectFrom('TripBooking as x')
              .innerJoin('Trip as xt', 'xt.Id', 'x.TripId')
              .select('x.TripId')
              .whereRef('x.BookingLineId', '=', 'l.Id')
              .orderBy('xt.Status', 'desc')
              .orderBy('xt.Id', 'desc')
              .top(1),
          ),
        ),
      )
      .leftJoin('Trip as t', 't.Id', 'tb.TripId')
      .leftJoin('Carrier as ca', 'ca.Id', 't.CarrierId')
      .leftJoin('AccountingUnit as au', 'au.Id', 'tb.AccountingUnitId');
    if (f.requestFrom) qb = qb.where('b.RequestDate', '>=', f.requestFrom);
    if (f.requestTo) qb = qb.where('b.RequestDate', '<=', f.requestTo);
    if (f.readyFrom) qb = qb.where('l.ReadyDate', '>=', f.readyFrom);
    if (f.readyTo) qb = qb.where('l.ReadyDate', '<=', f.readyTo);
    if (f.expectedFrom) qb = qb.where('l.ExpectedDate', '>=', f.expectedFrom);
    if (f.expectedTo) qb = qb.where('l.ExpectedDate', '<=', f.expectedTo);
    if (f.carrierId) qb = qb.where('t.CarrierId', '=', f.carrierId);
    if (f.status) qb = qb.where('l.Status', '=', f.status);
    if (f.requester?.trim()) qb = qb.where('b.RequesterName', 'like', likeText(f.requester));
    if (f.customer?.trim()) qb = qb.where((eb) => eb.or([eb('c.Name', 'like', likeText(f.customer!)), eb('c.Code', 'like', likeText(f.customer!))]));
    if (f.from?.trim()) qb = qb.where('lf.Name', 'like', likeText(f.from));
    if (f.to?.trim()) qb = qb.where('lt.Name', 'like', likeText(f.to));
    if (f.driverPhone?.trim()) qb = qb.where('t.DriverPhone', 'like', likeText(f.driverPhone));
    if (f.plateNo?.trim()) qb = qb.where('t.PlateNo', 'like', likeText(f.plateNo));

    const total = Number((await qb.select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirst())?.n ?? 0);
    const page = all ? 1 : clampPage(f.page);
    const size = all ? 50_000 : clampPageSize(f.pageSize);
    const rows = await qb
      .select([
        'l.Id as LineId',
        'b.Id as BookingId',
        'b.Code as BookingCode',
        'b.RequestDate',
        'b.RequesterName',
        'b.Phone as RequesterPhone',
        'b.Note',
        'c.Name as CustomerName',
        'ca.Name as CarrierName',
        't.Id as TripId',
        't.Code as TripCode',
        't.DriverName',
        't.DriverPhone',
        't.PlateNo',
        't.Capacity',
        't.Km',
        'lf.Name as FromName',
        'lt.Name as ToName',
        'l.Packages',
        'l.WeightKg',
        'l.VolumeM3',
        'l.ReadyDate',
        'l.ExpectedDate',
        'l.Priority',
        'l.Status',
        'tb.AllocatedAmount',
        'au.Name as UnitName',
      ])
      .orderBy('b.RequestDate', 'desc')
      .orderBy('b.Code', 'desc')
      .orderBy('l.LineNo')
      .offset((page - 1) * size)
      .fetch(size)
      .execute();
    const items: DetailRow[] = rows.map((r) => ({
      lineId: r.LineId,
      bookingId: r.BookingId,
      bookingCode: r.BookingCode,
      requestDate: ymd(r.RequestDate),
      requesterName: r.RequesterName,
      requesterPhone: r.RequesterPhone,
      customerName: r.CustomerName,
      carrierName: r.CarrierName,
      tripId: r.TripId,
      tripCode: r.TripCode,
      driverName: r.DriverName,
      driverPhone: r.DriverPhone,
      plateNo: r.PlateNo,
      fromName: r.FromName,
      toName: r.ToName,
      capacity: r.Capacity,
      km: r.Km,
      packages: r.Packages,
      weightKg: r.WeightKg,
      volumeM3: r.VolumeM3,
      readyDate: ymd(r.ReadyDate),
      expectedDate: ymd(r.ExpectedDate),
      priority: r.Priority,
      amount: r.AllocatedAmount,
      status: r.Status,
      note: r.Note,
      accountingUnit: r.UnitName,
    }));
    return { items, total, page, pageSize: size };
  }

  /**
   * Báo cáo vận chuyển: theo đơn vị hạch toán × tháng (theo Ngày lập của chuyến), chuyến Đang booking và Đã nhận hàng. Số chuyến/lô: số chuyến có dòng của đơn vị;
   * Chi phí: tổng phần tiền đã phân bổ về dòng của đơn vị (cước + chi phí chia theo m³, cộng thành tiền tăng).
   */
  async transport(from?: string, to?: string, unitId?: number) {
    const year = today().slice(0, 4);
    const dFrom = from ?? `${year}-01-01`;
    const dTo = to ?? `${year}-12-31`;
    if (dFrom > dTo) throw Errors.invalid('"Từ ngày" phải trước "Đến ngày".');
    const months = monthsBetween(dFrom, dTo);
    if (months.length > 24) throw Errors.invalid('Khoảng ngày tối đa 24 tháng.');

    let qb = this.db
      .selectFrom('Trip as t')
      .innerJoin('TripBooking as tb', 'tb.TripId', 't.Id')
      .where('t.TripDate', '>=', dFrom)
      .where('t.TripDate', '<=', dTo)
      // Q20 ngày 09/12/2026: chỉ tính chuyến Đang booking, Đã nhận hàng (chuyến Tạo mới chưa chốt xe)
      .where('t.Status', 'in', [TripStatus.BOOKING, TripStatus.RECEIVED]);
    if (unitId) qb = qb.where('tb.AccountingUnitId', '=', unitId);
    const rows = await qb
      .select([
        'tb.AccountingUnitId',
        sql<string>`CONVERT(char(7), t.TripDate, 126)`.as('Ym'),
        sql<number>`COUNT(DISTINCT t.Id)`.as('Trips'),
        sql<number>`SUM(tb.AllocatedAmount)`.as('Amount'),
      ])
      .groupBy(['tb.AccountingUnitId', sql`CONVERT(char(7), t.TripDate, 126)`])
      .execute();

    let units = await this.db.selectFrom('AccountingUnit').select(['Id', 'Code', 'Name', 'IsActive']).orderBy('Code').execute();
    if (unitId) units = units.filter((u) => u.Id === unitId);
    const used = new Set(rows.map((r) => r.AccountingUnitId));
    // Đơn vị đang dùng luôn hiện (cả khi chưa có chuyến), đơn vị đã ngừng chỉ hiện khi có số liệu
    const unitRows = units.filter((u) => u.IsActive || used.has(u.Id)).map((u) => ({ key: u.Id as number | null, code: u.Code, name: u.Name }));
    if (!unitId && used.has(null)) unitRows.push({ key: null, code: '', name: UNASSIGNED });

    const data = unitRows.map((u) => {
      const cells = months.map((m) => {
        const r = rows.find((x) => x.AccountingUnitId === u.key && x.Ym === m);
        return { trips: Number(r?.Trips ?? 0), amount: Number(r?.Amount ?? 0) };
      });
      // Tổng số chuyến cả kỳ đếm lại theo chuyến riêng biệt (một chuyến không bị đếm hai lần ở hai tháng: Ngày lập chỉ thuộc một tháng)
      const totalTrips = cells.reduce((s, c) => s + c.trips, 0);
      const totalAmount = cells.reduce((s, c) => s + c.amount, 0);
      return { unitId: u.key, unitCode: u.code, unitName: u.name, cells, totalTrips, totalAmount };
    });
    // Dòng tổng đếm chuyến riêng biệt: một chuyến chở hàng của hai đơn vị chỉ tính là một chuyến
    const monthTrips = await qb
      .select([sql<string>`CONVERT(char(7), t.TripDate, 126)`.as('Ym'), sql<number>`COUNT(DISTINCT t.Id)`.as('Trips')])
      .groupBy(sql`CONVERT(char(7), t.TripDate, 126)`)
      .execute();
    const grand = months.map((m, i) => ({
      trips: Number(monthTrips.find((x) => x.Ym === m)?.Trips ?? 0),
      amount: data.reduce((s, d) => s + d.cells[i].amount, 0),
    }));
    return {
      from: dFrom,
      to: dTo,
      months,
      rows: data,
      totals: { cells: grand, trips: grand.reduce((s, c) => s + c.trips, 0), amount: grand.reduce((s, c) => s + c.amount, 0) },
    };
  }

  /** Số liệu nhanh cho trang chủ */
  async dashboard(user: AuthUser) {
    const t = today();
    const monthStart = `${t.slice(0, 7)}-01`;
    const waiting = await this.db
      .selectFrom('BookingRequestLine as l')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('l.Status', '=', LineStatus.WAITING)
      .executeTakeFirst();
    const running = await this.db
      .selectFrom('Trip')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('Status', 'in', [TripStatus.NEW, TripStatus.BOOKING])
      .executeTakeFirst();
    const month = await this.db
      .selectFrom('Trip')
      .select((eb) => [eb.fn.countAll<number>().as('n'), eb.fn.sum<number>('TotalAmount').as('amount')])
      .where('TripDate', '>=', monthStart)
      .where('TripDate', '<=', t)
      .executeTakeFirst();
    const mine = await this.db
      .selectFrom('BookingRequest')
      .select(['Status', (eb) => eb.fn.countAll<number>().as('n')])
      .where('RequesterId', '=', user.id)
      .groupBy('Status')
      .execute();
    return {
      waitingLines: Number(waiting?.n ?? 0),
      runningTrips: Number(running?.n ?? 0),
      monthTrips: Number(month?.n ?? 0),
      monthAmount: Number(month?.amount ?? 0),
      myBookings: Object.fromEntries(mine.map((m) => [m.Status, Number(m.n)])),
    };
  }
}

/** Các tháng 'YYYY-MM' từ tháng của from đến tháng của to */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (out.length > 100) break;
  }
  return out;
}
