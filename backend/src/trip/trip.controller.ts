import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, DispatcherOnly } from '../auth/decorators';
import { TripDto } from './trip.dto';
import { TripService } from './trip.service';

const int = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

@Controller('trips')
@DispatcherOnly()
export class TripController {
  constructor(private readonly trips: TripService) {}

  @Get()
  list(@Query() q: Record<string, string | undefined>) {
    return this.trips.list({
      q: q.q,
      carrierId: int(q.carrierId),
      status: int(q.status),
      fromId: int(q.fromId),
      toId: int(q.toId),
      dateFrom: date(q.dateFrom),
      dateTo: date(q.dateTo),
      page: int(q.page),
      pageSize: int(q.pageSize),
    });
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.trips.get(id);
  }

  @Post()
  create(@Body() dto: TripDto, @CurrentUser() user: AuthUser) {
    return this.trips.create(dto, user);
  }

  @Put(':id')
  @HttpCode(204)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: TripDto, @CurrentUser() user: AuthUser) {
    return this.trips.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.trips.remove(id);
  }
}
