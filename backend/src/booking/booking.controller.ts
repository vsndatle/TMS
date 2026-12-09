import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, DispatcherOnly } from '../auth/decorators';
import { BookingDto } from './booking.dto';
import { BookingService } from './booking.service';

const int = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

@Controller('bookings')
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  @Get()
  list(@Query() q: Record<string, string | undefined>, @CurrentUser() user: AuthUser) {
    return this.bookings.list(
      {
        q: q.q,
        requester: q.requester,
        phone: q.phone,
        note: q.note,
        status: int(q.status),
        carrierId: int(q.carrierId),
        dateFrom: date(q.dateFrom),
        dateTo: date(q.dateTo),
        mine: q.mine === 'true',
        page: int(q.page),
        pageSize: int(q.pageSize),
      },
      user,
    );
  }

  @Get('pending-lines')
  @DispatcherOnly()
  pending(@Query() q: Record<string, string | undefined>) {
    return this.bookings.pendingLines({
      fromId: int(q.fromId),
      toId: int(q.toId),
      priority: int(q.priority),
      requestFrom: date(q.requestFrom),
      requestTo: date(q.requestTo),
      expectedFrom: date(q.expectedFrom),
      expectedTo: date(q.expectedTo),
    });
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.bookings.get(id, user);
  }

  @Post()
  create(@Body() dto: BookingDto, @CurrentUser() user: AuthUser) {
    return this.bookings.create(dto, user);
  }

  @Put(':id')
  @HttpCode(204)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: BookingDto, @CurrentUser() user: AuthUser) {
    return this.bookings.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.bookings.remove(id, user);
  }
}
