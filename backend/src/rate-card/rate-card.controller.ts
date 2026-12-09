import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, DispatcherOnly } from '../auth/decorators';
import { Errors } from '../common/app.exception';
import { DB } from '../database/database.module';
import type { Db } from '../database/db';
import { RateCardDto, RateCardVersionDto } from './rate-card.dto';
import { RateCardService } from './rate-card.service';

const int = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

@Controller('rate-cards')
@DispatcherOnly()
export class RateCardController {
  constructor(
    private readonly rates: RateCardService,
    @Inject(DB) private readonly db: Db,
  ) {}

  @Get('routes')
  routes(
    @Query('carrierId') carrierId?: string,
    @Query('fromId') fromId?: string,
    @Query('toId') toId?: string,
    @Query('capacity') capacity?: string,
    @Query('activeOn') activeOn?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.rates.listRoutes({
      carrierId: int(carrierId),
      fromId: int(fromId),
      toId: int(toId),
      capacity: capacity?.trim() || undefined,
      activeOn: date(activeOn),
      status: int(status),
      page: int(page),
      pageSize: int(pageSize),
    });
  }

  @Get('capacities')
  capacities() {
    return this.rates.capacities();
  }

  /** Lấy báo giá cho chuyến: mỗi tải trọng lấy báo giá đã duyệt mới nhất tại ngày; kèm chi phí cấu hình của báo giá đó */
  @Get('lookup')
  async lookup(@Query('carrierId') carrierId?: string, @Query('fromId') fromId?: string, @Query('toId') toId?: string, @Query('date') day?: string) {
    const c = int(carrierId), f = int(fromId), t = int(toId), d = date(day);
    if (!c || !f || !t || !d) throw Errors.invalid('Cần nhà cung cấp, nơi đi, nơi đến và ngày.');
    const routes = await this.rates.findRoutes(this.db, c, f, t, d);
    const costs = await Promise.all(routes.map(async (r) => ({ capacity: r.capacity, items: await this.rates.findCosts(this.db, r.rateCardId, f, t) })));
    return { routes, costs };
  }

  @Get('carriers')
  carriers(@Query('fromId') fromId?: string, @Query('toId') toId?: string, @Query('date') day?: string) {
    const f = int(fromId), t = int(toId), d = date(day);
    if (!f || !t || !d) throw Errors.invalid('Cần nơi đi, nơi đến và ngày.');
    return this.rates.carriersFor(f, t, d);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.rates.get(id);
  }

  @Post()
  create(@Body() dto: RateCardDto, @CurrentUser() user: AuthUser) {
    return this.rates.create(dto, user);
  }

  @Put(':id')
  @HttpCode(204)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: RateCardDto, @CurrentUser() user: AuthUser) {
    return this.rates.update(id, dto, user);
  }

  @Post(':id/approve')
  @HttpCode(204)
  approve(@Param('id', ParseIntPipe) id: number, @Body() dto: RateCardVersionDto, @CurrentUser() user: AuthUser) {
    return this.rates.approve(id, dto.version, user);
  }

  @Post(':id/unapprove')
  @HttpCode(204)
  unapprove(@Param('id', ParseIntPipe) id: number, @Body() dto: RateCardVersionDto, @CurrentUser() user: AuthUser) {
    return this.rates.unapprove(id, dto.version, user);
  }

  @Delete('routes/:routeId')
  @HttpCode(204)
  removeRoute(@Param('routeId', ParseIntPipe) routeId: number) {
    return this.rates.removeRoute(routeId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.rates.remove(id);
  }
}
