import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Kysely } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, DispatcherOnly } from '../auth/decorators';
import { Errors } from '../common/app.exception';
import { clampPage, clampPageSize, likeText, type Paged } from '../common/util';
import { DB } from '../database/database.module';
import { nextCatalogCode, type Db } from '../database/db';

/**
 * Cấu hình từng danh mục. autoPrefix: mã do hệ thống tự sinh (DD0001...); không có: người dùng nhập mã.
 * Khách hàng, đơn vị hạch toán, công ty xuất hóa đơn là danh mục của BRAVO (đồng bộ ở giai đoạn sau), giai đoạn đầu nhập tay.
 */
const KINDS = {
  customers: { table: 'Customer', label: 'Khách hàng', autoPrefix: null, taxCode: false, source: true },
  locations: { table: 'Location', label: 'Địa điểm', autoPrefix: 'DD', taxCode: false, source: false },
  'cost-types': { table: 'CostType', label: 'Loại chi phí', autoPrefix: 'CP', taxCode: false, source: false },
  carriers: { table: 'Carrier', label: 'Nhà vận chuyển', autoPrefix: 'NCC', taxCode: true, source: false },
  'accounting-units': { table: 'AccountingUnit', label: 'Đơn vị hạch toán', autoPrefix: null, taxCode: false, source: true },
  'invoice-companies': { table: 'InvoiceCompany', label: 'Công ty xuất hóa đơn', autoPrefix: null, taxCode: true, source: true },
} as const;
type Kind = keyof typeof KINDS;
type KindConfig = (typeof KINDS)[Kind];

const emptyToNull = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class CatalogDto {
  @emptyToNull() @IsOptional() @IsString() @MaxLength(30) code?: string | null;
  @trim() @IsString() @MinLength(1, { message: 'Tên không được để trống.' }) @MaxLength(200) name: string;
  @IsBoolean() isActive: boolean;
  @emptyToNull() @IsOptional() @IsString() @MaxLength(30) taxCode?: string | null;
}

export interface CatalogItem {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  taxCode?: string | null;
  source?: string;
}

@Controller('catalogs/:kind')
export class CatalogController {
  constructor(@Inject(DB) private readonly typed: Db) {}

  /** Bảng danh mục chọn theo tham số đường dẫn nên truy vấn dùng Kysely<any> (tên bảng đã kiểm qua KINDS) */
  private get db() {
    return this.typed as unknown as Kysely<any>;
  }

  private config(kind: string): KindConfig {
    const c = KINDS[kind as Kind];
    if (!c) throw Errors.notFound('Danh mục');
    return c;
  }

  private columns(c: KindConfig) {
    return ['Id', 'Code', 'Name', 'IsActive', ...(c.taxCode ? ['TaxCode'] : []), ...(c.source ? ['Source'] : [])];
  }

  private map(r: any): CatalogItem {
    return { id: r.Id, code: r.Code, name: r.Name, isActive: !!r.IsActive, taxCode: r.TaxCode, source: r.Source };
  }

  @Get()
  async list(
    @Param('kind') kind: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<Paged<CatalogItem>> {
    const c = this.config(kind);
    let qb = this.db.selectFrom(c.table);
    if (q?.trim()) qb = qb.where((eb: any) => eb.or([eb('Code', 'like', likeText(q)), eb('Name', 'like', likeText(q)), ...(c.taxCode ? [eb('TaxCode', 'like', likeText(q))] : [])]));
    if (status === 'active') qb = qb.where('IsActive', '=', true);
    if (status === 'inactive') qb = qb.where('IsActive', '=', false);
    const count: { n?: number } | undefined = await qb.select((eb: any) => eb.fn.countAll().as('n')).executeTakeFirst();
    const total = Number(count?.n ?? 0);
    const p = clampPage(Number(page));
    const size = clampPageSize(Number(pageSize));
    const rows = await qb
      .select(this.columns(c))
      .orderBy('Code')
      .offset((p - 1) * size)
      .fetch(size)
      .execute();
    return { items: rows.map((r: any) => this.map(r)), total, page: p, pageSize: size };
  }

  /** Dữ liệu cho ô chọn: cả mục đã ngừng dùng (để hiện tên ở chứng từ cũ); giao diện chỉ cho chọn mục còn dùng */
  @Get('options')
  async options(@Param('kind') kind: string) {
    const c = this.config(kind);
    const rows = await this.db.selectFrom(c.table).select(this.columns(c)).orderBy('Name').execute();
    return rows.map((r: any) => this.map(r));
  }

  @Post()
  @DispatcherOnly()
  async create(@Param('kind') kind: string, @Body() dto: CatalogDto, @CurrentUser() user: AuthUser) {
    const c = this.config(kind);
    await this.assertUnique(c, dto, null);
    return this.typed.transaction().execute(async (trx) => {
      const tdb = trx as unknown as Kysely<any>;
      let code = dto.code ?? '';
      if (c.autoPrefix) {
        code = await nextCatalogCode(trx, c.autoPrefix, async (x) => !!(await tdb.selectFrom(c.table).select('Id').where('Code', '=', x).executeTakeFirst()));
      } else if (!code) {
        throw Errors.invalid(`Mã ${c.label.toLowerCase()} không được để trống.`);
      }
      const r = await tdb
        .insertInto(c.table)
        .values({ Code: code, Name: dto.name, IsActive: dto.isActive, CreatedBy: user.username, UpdatedBy: user.username, ...(c.taxCode ? { TaxCode: dto.taxCode ?? null } : {}) })
        .output(['inserted.Id', 'inserted.Code'])
        .executeTakeFirstOrThrow();
      return { id: r.Id, code: r.Code };
    });
  }

  @Put(':id')
  @DispatcherOnly()
  @HttpCode(204)
  async update(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number, @Body() dto: CatalogDto, @CurrentUser() user: AuthUser) {
    const c = this.config(kind);
    await this.assertUnique(c, dto, id);
    const set: Record<string, unknown> = { Name: dto.name, IsActive: dto.isActive, UpdatedBy: user.username, UpdatedAt: new Date() };
    if (!c.autoPrefix) {
      if (!dto.code) throw Errors.invalid(`Mã ${c.label.toLowerCase()} không được để trống.`);
      set.Code = dto.code;
    }
    if (c.taxCode) set.TaxCode = dto.taxCode ?? null;
    const r = await this.db.updateTable(c.table).set(set).where('Id', '=', id).executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw Errors.notFound(c.label);
  }

  /** Xóa hẳn: chỉ được khi chưa có chứng từ nào dùng (khóa ngoại chặn → báo "đang được sử dụng") */
  @Delete(':id')
  @DispatcherOnly()
  @HttpCode(204)
  async remove(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    const c = this.config(kind);
    const r = await this.db.deleteFrom(c.table).where('Id', '=', id).executeTakeFirst();
    if (Number(r.numDeletedRows) === 0) throw Errors.notFound(c.label);
  }

  private async assertUnique(c: KindConfig, dto: CatalogDto, id: number | null) {
    const exclude = (qb: any) => (id ? qb.where('Id', '<>', id) : qb);
    if (!c.autoPrefix && dto.code) {
      const dup = await exclude(this.db.selectFrom(c.table).select('Id').where('Code', '=', dto.code)).executeTakeFirst();
      if (dup) throw Errors.conflict('DUPLICATE', `Mã ${dto.code} đã tồn tại.`);
    }
    // Danh mục nhập mã (khách hàng, đơn vị hạch toán, công ty xuất hóa đơn) có thể trùng tên; danh mục mã tự sinh thì tên là khóa nhận diện
    if (c.autoPrefix) {
      const dup = await exclude(this.db.selectFrom(c.table).select('Id').where('Name', '=', dto.name)).executeTakeFirst();
      if (dup) throw Errors.conflict('DUPLICATE', `${c.label} "${dto.name}" đã tồn tại.`);
    }
  }
}
