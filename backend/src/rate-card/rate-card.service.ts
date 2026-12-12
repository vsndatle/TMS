import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { Errors } from '../common/app.exception';
import { clampPage, clampPageSize, ymd, type Paged } from '../common/util';
import { DB } from '../database/database.module';
import type { Db, DbOrTrx, Trx } from '../database/db';
import { costsForCapacity, findNotNewer, latestByCapacity, routeKey } from './rate-card-rules';
import { RateCardStatus } from './rate-card-status';
import type { RateCardDto } from './rate-card.dto';

export { RateCardStatus };

/** Giá cước một tải trọng của tuyến, lấy từ báo giá đã duyệt có "hiệu lực từ" mới nhất */
export interface RouteRate {
  rateCardId: number;
  capacity: string;
  km: number;
  price: number;
  validFrom: string;
  validTo: string | null;
}

export interface RouteCost {
  fromLocationId: number;
  toLocationId: number;
  stopLocationId: number | null;
  costTypeId: number;
  price: number;
}

export interface RouteFilter {
  carrierId?: number;
  fromId?: number;
  toId?: number;
  capacity?: string;
  activeOn?: string;
  status?: number;
  page?: number;
  pageSize?: number;
}

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' cho thông báo lỗi */
const dmy = (v: string | null) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');

/**
 * Tuyến và giá cước (báo giá). Quy tắc chốt ngày 09/12/2026 (docs/NGHIEP-VU.md mục 2):
 * - Báo giá lập ở trạng thái Nháp, sửa thoải mái; Duyệt xong thì không sửa, không xóa. Đổi giá: lập báo giá mới (nút Sao chép)
 *   có "hiệu lực từ" sau báo giá đã duyệt trước đó.
 * - Nhiều báo giá được chồng hiệu lực. Chuyến lấy, cho từng tuyến + tải trọng, báo giá đã duyệt có "hiệu lực từ" mới nhất
 *   mà vẫn còn hiệu lực tại Ngày lập chuyến.
 * - Bỏ duyệt (để sửa lại) chỉ được khi chưa có chuyến nào dùng báo giá.
 */
@Injectable()
export class RateCardService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Danh sách tuyến (mỗi dòng một tuyến của một báo giá) cho màn Tuyến và giá cước */
  async listRoutes(f: RouteFilter): Promise<Paged<Record<string, unknown>>> {
    let qb = this.db
      .selectFrom('RateCardRoute as r')
      .innerJoin('RateCard as c', 'c.Id', 'r.RateCardId')
      .innerJoin('Carrier as ca', 'ca.Id', 'c.CarrierId')
      .innerJoin('Location as lf', 'lf.Id', 'r.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'r.ToLocationId');
    if (f.carrierId) qb = qb.where('c.CarrierId', '=', f.carrierId);
    if (f.fromId) qb = qb.where('r.FromLocationId', '=', f.fromId);
    if (f.toId) qb = qb.where('r.ToLocationId', '=', f.toId);
    if (f.capacity) qb = qb.where('r.Capacity', '=', f.capacity);
    if (f.status) qb = qb.where('c.Status', '=', f.status);
    if (f.activeOn) {
      const d = f.activeOn;
      qb = qb.where('c.ValidFrom', '<=', d).where((eb) => eb.or([eb('c.ValidTo', 'is', null), eb('c.ValidTo', '>=', d)]));
    }
    const total = Number((await qb.select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirst())?.n ?? 0);
    const page = clampPage(f.page);
    const size = clampPageSize(f.pageSize);
    const rows = await qb
      .select([
        'r.Id',
        'r.RateCardId',
        'c.CarrierId',
        'ca.Name as CarrierName',
        'r.FromLocationId',
        'lf.Name as FromName',
        'r.ToLocationId',
        'lt.Name as ToName',
        'r.Km',
        'r.Capacity',
        'r.Price',
        'c.ValidFrom',
        'c.ValidTo',
        'c.Status',
      ])
      .orderBy('ca.Name')
      .orderBy('lf.Name')
      .orderBy('lt.Name')
      .orderBy('r.Capacity')
      .orderBy('c.ValidFrom', 'desc')
      .offset((page - 1) * size)
      .fetch(size)
      .execute();
    return {
      items: rows.map((r) => ({
        routeId: r.Id,
        rateCardId: r.RateCardId,
        carrierId: r.CarrierId,
        carrierName: r.CarrierName,
        fromLocationId: r.FromLocationId,
        fromName: r.FromName,
        toLocationId: r.ToLocationId,
        toName: r.ToName,
        km: r.Km,
        capacity: r.Capacity,
        price: r.Price,
        validFrom: ymd(r.ValidFrom),
        validTo: ymd(r.ValidTo),
        status: r.Status,
      })),
      total,
      page,
      pageSize: size,
    };
  }

  async capacities(): Promise<string[]> {
    const rows = await this.db.selectFrom('RateCardRoute').select('Capacity').distinct().orderBy('Capacity').execute();
    return rows.map((r) => r.Capacity);
  }

  async get(id: number) {
    const card = await this.db.selectFrom('RateCard').selectAll().where('Id', '=', id).executeTakeFirst();
    if (!card) throw Errors.notFound('Báo giá');
    const routes = await this.db.selectFrom('RateCardRoute').selectAll().where('RateCardId', '=', id).orderBy('LineNo').execute();
    const costs = await this.db.selectFrom('RateCardCost').selectAll().where('RateCardId', '=', id).orderBy('LineNo').execute();
    return {
      id: card.Id,
      carrierId: card.CarrierId,
      validFrom: ymd(card.ValidFrom),
      validTo: ymd(card.ValidTo),
      note: card.Note,
      status: card.Status,
      approvedBy: card.ApprovedBy,
      approvedAt: card.ApprovedAt,
      usedTrips: await this.usedTrips(this.db, id),
      version: card.Version,
      routes: routes.map((r) => ({ id: r.Id, fromLocationId: r.FromLocationId, toLocationId: r.ToLocationId, km: r.Km, capacity: r.Capacity, price: r.Price })),
      costs: costs.map((c) => ({
        id: c.Id,
        fromLocationId: c.FromLocationId,
        toLocationId: c.ToLocationId,
        stopLocationId: c.StopLocationId,
        costTypeId: c.CostTypeId,
        price: c.Price,
        capacity: c.Capacity,
      })),
    };
  }

  /** Lập báo giá ở trạng thái Nháp; approve = true thì duyệt luôn trong cùng giao dịch */
  async create(dto: RateCardDto, user: AuthUser) {
    return this.db.transaction().execute(async (trx) => {
      await this.validate(trx, dto);
      const r = await trx
        .insertInto('RateCard')
        .values({
          CarrierId: dto.carrierId,
          ValidFrom: dto.validFrom,
          ValidTo: dto.validTo ?? null,
          Note: dto.note ?? null,
          Status: RateCardStatus.DRAFT,
          CreatedBy: user.username,
          UpdatedBy: user.username,
        })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      await this.writeLines(trx, r.Id, dto);
      if (dto.approve) await this.approveIn(trx, r.Id, user);
      return { id: r.Id };
    });
  }

  /** Chỉ sửa được báo giá Nháp */
  async update(id: number, dto: RateCardDto, user: AuthUser) {
    if (dto.version === undefined) throw Errors.invalid('Thiếu phiên bản dữ liệu (version).');
    await this.db.transaction().execute(async (trx) => {
      await this.lockDraft(trx, id, dto.version!);
      await this.validate(trx, dto);
      await trx
        .updateTable('RateCard')
        .set((eb) => ({
          CarrierId: dto.carrierId,
          ValidFrom: dto.validFrom,
          ValidTo: dto.validTo ?? null,
          Note: dto.note ?? null,
          UpdatedBy: user.username,
          UpdatedAt: new Date(),
          Version: eb('Version', '+', 1),
        }))
        .where('Id', '=', id)
        .execute();
      await trx.deleteFrom('RateCardRoute').where('RateCardId', '=', id).execute();
      await trx.deleteFrom('RateCardCost').where('RateCardId', '=', id).execute();
      await this.writeLines(trx, id, dto);
      if (dto.approve) await this.approveIn(trx, id, user);
    });
  }

  async approve(id: number, version: number, user: AuthUser) {
    await this.db.transaction().execute(async (trx) => {
      await this.lockDraft(trx, id, version);
      await this.approveIn(trx, id, user);
    });
  }

  /** Đưa báo giá đã duyệt về Nháp để sửa: chỉ khi chưa có chuyến nào dùng */
  async unapprove(id: number, version: number, user: AuthUser) {
    await this.db.transaction().execute(async (trx) => {
      const card = await trx.selectFrom('RateCard').select(['Id', 'Status', 'Version']).where('Id', '=', id).executeTakeFirst();
      if (!card) throw Errors.notFound('Báo giá');
      if (card.Version !== version) throw Errors.stale();
      if (card.Status !== RateCardStatus.APPROVED) return;
      const used = await this.usedTrips(trx, id);
      if (used > 0) {
        throw Errors.conflict('RATE_IN_USE', `Báo giá đã được ${used} chuyến dùng nên không bỏ duyệt được. Muốn đổi giá: Sao chép thành báo giá mới, có "hiệu lực từ" sau báo giá này.`);
      }
      await trx
        .updateTable('RateCard')
        .set((eb) => ({ Status: RateCardStatus.DRAFT, ApprovedBy: null, ApprovedAt: null, UpdatedBy: user.username, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
        .where('Id', '=', id)
        .execute();
    });
  }

  /** Chỉ xóa được báo giá Nháp */
  async remove(id: number) {
    await this.db.transaction().execute(async (trx) => {
      const card = await trx.selectFrom('RateCard').select(['Status']).where('Id', '=', id).executeTakeFirst();
      if (!card) throw Errors.notFound('Báo giá');
      if (card.Status === RateCardStatus.APPROVED) throw Errors.conflict('RATE_APPROVED', 'Báo giá đã duyệt không xóa được. Bỏ duyệt trước (chỉ được khi chưa có chuyến dùng).');
      await trx.deleteFrom('RateCard').where('Id', '=', id).execute();
    });
  }

  async removeRoute(routeId: number) {
    await this.db.transaction().execute(async (trx) => {
      const route = await trx
        .selectFrom('RateCardRoute as r')
        .innerJoin('RateCard as c', 'c.Id', 'r.RateCardId')
        .select(['r.RateCardId', 'c.Status'])
        .where('r.Id', '=', routeId)
        .executeTakeFirst();
      if (!route) throw Errors.notFound('Tuyến');
      if (route.Status === RateCardStatus.APPROVED) throw Errors.conflict('RATE_APPROVED', 'Tuyến thuộc báo giá đã duyệt nên không xóa được.');
      await trx.deleteFrom('RateCardRoute').where('Id', '=', routeId).execute();
      // Báo giá không còn tuyến nào thì xóa luôn (báo giá phải có ít nhất một tuyến)
      const left = await trx.selectFrom('RateCardRoute').select('Id').where('RateCardId', '=', route.RateCardId).executeTakeFirst();
      if (!left) await trx.deleteFrom('RateCard').where('Id', '=', route.RateCardId).execute();
      else await trx.updateTable('RateCard').set((eb) => ({ Version: eb('Version', '+', 1), UpdatedAt: new Date() })).where('Id', '=', route.RateCardId).execute();
    });
  }

  /**
   * Các tải trọng của tuyến tại ngày: với mỗi tải trọng lấy báo giá đã duyệt, còn hiệu lực tại ngày, có "hiệu lực từ" mới nhất.
   * Duyệt đã chặn hai báo giá cùng tuyến + tải trọng trùng "hiệu lực từ" nên kết quả luôn rõ ràng.
   */
  async findRoutes(db: DbOrTrx, carrierId: number, fromId: number, toId: number, date: string): Promise<RouteRate[]> {
    const rows = await db
      .selectFrom('RateCardRoute as r')
      .innerJoin('RateCard as c', 'c.Id', 'r.RateCardId')
      .select(['r.RateCardId', 'r.Capacity', 'r.Km', 'r.Price', 'c.ValidFrom', 'c.ValidTo'])
      .where('c.CarrierId', '=', carrierId)
      .where('c.Status', '=', RateCardStatus.APPROVED)
      .where('r.FromLocationId', '=', fromId)
      .where('r.ToLocationId', '=', toId)
      .where('c.ValidFrom', '<=', date)
      .where((eb) => eb.or([eb('c.ValidTo', 'is', null), eb('c.ValidTo', '>=', date)]))
      .orderBy('c.ValidFrom', 'desc')
      .orderBy('c.Id', 'desc')
      .execute();
    return latestByCapacity(rows.map((r) => ({ rateCardId: r.RateCardId, capacity: r.Capacity, km: r.Km, price: r.Price, validFrom: ymd(r.ValidFrom)!, validTo: ymd(r.ValidTo) })));
  }

  /** Chi phí cấu hình trong báo giá cho đúng chặng nơi đi → nơi đến của chuyến và tải trọng đã chọn (costsForCapacity) */
  async findCosts(db: DbOrTrx, rateCardId: number, fromId: number, toId: number, capacity: string): Promise<RouteCost[]> {
    const rows = await db
      .selectFrom('RateCardCost')
      .select(['FromLocationId', 'ToLocationId', 'StopLocationId', 'CostTypeId', 'Price', 'Capacity'])
      .where('RateCardId', '=', rateCardId)
      .where('FromLocationId', '=', fromId)
      .where('ToLocationId', '=', toId)
      .orderBy('LineNo')
      .execute();
    return costsForCapacity(
      rows.map((r) => ({ capacity: r.Capacity, fromLocationId: r.FromLocationId, toLocationId: r.ToLocationId, stopLocationId: r.StopLocationId, costTypeId: r.CostTypeId, price: r.Price ?? 0 })),
      capacity,
    ).map(({ capacity: _c, ...c }) => c);
  }

  /** Báo giá đã duyệt còn hiệu lực tại ngày: điều kiện chung của các danh sách chọn ở màn Chuyến */
  private activeRoutes(date: string) {
    return this.db
      .selectFrom('RateCardRoute as r')
      .innerJoin('RateCard as c', 'c.Id', 'r.RateCardId')
      .where('c.Status', '=', RateCardStatus.APPROVED)
      .where('c.ValidFrom', '<=', date)
      .where((eb) => eb.or([eb('c.ValidTo', 'is', null), eb('c.ValidTo', '>=', date)]));
  }

  /** Nhà cung cấp (đang dùng) có báo giá đã duyệt còn hiệu lực tại ngày; có nơi đi, nơi đến thì chỉ nhà cung cấp có tuyến đó */
  async carriersFor(date: string, fromId?: number, toId?: number) {
    let qb = this.activeRoutes(date).innerJoin('Carrier as ca', 'ca.Id', 'c.CarrierId').select(['ca.Id', 'ca.Name']).distinct().where('ca.IsActive', '=', true);
    if (fromId) qb = qb.where('r.FromLocationId', '=', fromId);
    if (toId) qb = qb.where('r.ToLocationId', '=', toId);
    const rows = await qb.orderBy('ca.Name').execute();
    return rows.map((r) => ({ id: r.Id, name: r.Name }));
  }

  /** Các tuyến (nơi đi → nơi đến) trong báo giá đã duyệt còn hiệu lực tại ngày của nhà cung cấp: chọn tuyến cho chuyến */
  async routesOfCarrier(carrierId: number, date: string) {
    const rows = await this.activeRoutes(date)
      .innerJoin('Location as lf', 'lf.Id', 'r.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'r.ToLocationId')
      .select(['r.FromLocationId', 'lf.Name as FromName', 'r.ToLocationId', 'lt.Name as ToName'])
      .distinct()
      .where('c.CarrierId', '=', carrierId)
      .orderBy('lf.Name')
      .orderBy('lt.Name')
      .execute();
    return rows.map((r) => ({ fromLocationId: r.FromLocationId, fromName: r.FromName, toLocationId: r.ToLocationId, toName: r.ToName }));
  }

  private async usedTrips(db: DbOrTrx, id: number) {
    const r = await db.selectFrom('Trip').select((eb) => eb.fn.countAll<number>().as('n')).where('RateCardId', '=', id).executeTakeFirst();
    return Number(r?.n ?? 0);
  }

  /** Báo giá phải còn là Nháp, đúng phiên bản đang sửa */
  private async lockDraft(trx: Trx, id: number, version: number) {
    const card = await trx.selectFrom('RateCard').select(['Id', 'Status', 'Version']).where('Id', '=', id).executeTakeFirst();
    if (!card) throw Errors.notFound('Báo giá');
    if (card.Version !== version) throw Errors.stale();
    if (card.Status === RateCardStatus.APPROVED) {
      throw Errors.conflict('RATE_APPROVED', 'Báo giá đã duyệt không sửa được. Muốn đổi giá: Sao chép thành báo giá mới có "hiệu lực từ" sau báo giá này.');
    }
  }

  /**
   * Duyệt: với mỗi tuyến + tải trọng, "hiệu lực từ" phải sau mọi báo giá đã duyệt khác của cùng nhà cung cấp có tuyến + tải trọng đó
   * (đổi giá thì lập báo giá mới có ngày hiệu lực sau báo giá cũ).
   */
  private async approveIn(trx: Trx, id: number, user: AuthUser) {
    const card = await trx.selectFrom('RateCard').select(['CarrierId', 'ValidFrom']).where('Id', '=', id).executeTakeFirstOrThrow();
    const from = ymd(card.ValidFrom)!;
    const mine = (await trx.selectFrom('RateCardRoute').select(['FromLocationId', 'ToLocationId', 'Capacity']).where('RateCardId', '=', id).execute()).map((r) => ({
      fromLocationId: r.FromLocationId,
      toLocationId: r.ToLocationId,
      capacity: r.Capacity,
    }));
    const others = await trx
      .selectFrom('RateCardRoute as r')
      .innerJoin('RateCard as c', 'c.Id', 'r.RateCardId')
      .innerJoin('Location as lf', 'lf.Id', 'r.FromLocationId')
      .innerJoin('Location as lt', 'lt.Id', 'r.ToLocationId')
      .select(['r.FromLocationId', 'r.ToLocationId', 'r.Capacity', 'lf.Name as FromName', 'lt.Name as ToName', 'c.ValidFrom'])
      .where('c.CarrierId', '=', card.CarrierId)
      .where('c.Status', '=', RateCardStatus.APPROVED)
      .where('c.Id', '<>', id)
      .where('c.ValidFrom', '>=', from)
      .execute();
    const clash = findNotNewer(
      mine,
      from,
      others.map((o) => ({ fromLocationId: o.FromLocationId, toLocationId: o.ToLocationId, capacity: o.Capacity, validFrom: ymd(o.ValidFrom)!, fromName: o.FromName, toName: o.ToName })),
    );
    if (clash) {
      throw Errors.conflict(
        'RATE_NOT_NEWER',
        `Tuyến ${clash.fromName} → ${clash.toName} (${clash.capacity}) đã có báo giá duyệt hiệu lực từ ${dmy(clash.validFrom)}. Báo giá mới phải có "hiệu lực từ" sau ngày đó.`,
      );
    }
    await trx
      .updateTable('RateCard')
      .set((eb) => ({ Status: RateCardStatus.APPROVED, ApprovedBy: user.username, ApprovedAt: new Date(), UpdatedBy: user.username, UpdatedAt: new Date(), Version: eb('Version', '+', 1) }))
      .where('Id', '=', id)
      .execute();
  }

  private async validate(trx: Trx, dto: RateCardDto) {
    if (dto.validTo && dto.validFrom > dto.validTo) throw Errors.invalid('"Hiệu lực từ" phải trước hoặc bằng "đến ngày".');
    const carrier = await trx.selectFrom('Carrier').select(['Id', 'IsActive']).where('Id', '=', dto.carrierId).executeTakeFirst();
    if (!carrier) throw Errors.invalid('Nhà cung cấp không tồn tại.');
    const locIds = [...new Set([...dto.routes.flatMap((r) => [r.fromLocationId, r.toLocationId]), ...dto.costs.flatMap((c) => [c.fromLocationId, c.toLocationId, ...(c.stopLocationId ? [c.stopLocationId] : [])])])];
    const found = await trx.selectFrom('Location').select('Id').where('Id', 'in', locIds).execute();
    if (found.length !== locIds.length) throw Errors.invalid('Có địa điểm không tồn tại.');
    const typeIds = [...new Set(dto.costs.map((c) => c.costTypeId))];
    if (typeIds.length) {
      const types = await trx.selectFrom('CostType').select('Id').where('Id', 'in', typeIds).execute();
      if (types.length !== typeIds.length) throw Errors.invalid('Có loại chi phí không tồn tại.');
    }
    const keys = new Set<string>();
    dto.routes.forEach((r, i) => {
      if (r.fromLocationId === r.toLocationId) throw Errors.invalid(`Tuyến dòng ${i + 1}: nơi đi và nơi đến phải khác nhau.`);
      const k = routeKey(r.fromLocationId, r.toLocationId, r.capacity);
      if (keys.has(k)) throw Errors.invalid(`Tuyến dòng ${i + 1} trùng nơi đi, nơi đến, tải trọng với dòng trước.`);
      keys.add(k);
    });
    // Chi phí ghi tải trọng phải trùng một tuyến cùng chặng của báo giá, nếu không chuyến sẽ không bao giờ nạp được
    dto.costs.forEach((c, i) => {
      if (c.capacity && !keys.has(routeKey(c.fromLocationId, c.toLocationId, c.capacity))) {
        throw Errors.invalid(`Chi phí dòng ${i + 1}: báo giá không có tuyến cùng nơi đi, nơi đến với tải trọng "${c.capacity}". Để trống tải trọng nếu chi phí áp mọi tải trọng.`);
      }
    });
  }

  private async writeLines(trx: Trx, rateCardId: number, dto: RateCardDto) {
    for (const [i, r] of dto.routes.entries()) {
      await trx
        .insertInto('RateCardRoute')
        .values({ RateCardId: rateCardId, LineNo: i + 1, FromLocationId: r.fromLocationId, ToLocationId: r.toLocationId, Km: r.km, Capacity: r.capacity, Price: r.price })
        .execute();
    }
    for (const [i, c] of dto.costs.entries()) {
      await trx
        .insertInto('RateCardCost')
        .values({
          RateCardId: rateCardId,
          LineNo: i + 1,
          FromLocationId: c.fromLocationId,
          ToLocationId: c.toLocationId,
          StopLocationId: c.stopLocationId ?? null,
          CostTypeId: c.costTypeId,
          Price: c.price ?? null,
          Capacity: c.capacity?.trim() || null,
        })
        .execute();
    }
  }
}
