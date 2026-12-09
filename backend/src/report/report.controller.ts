import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, DispatcherOnly } from '../auth/decorators';
import { today } from '../common/util';
import { bookingDetailWorkbook, transportWorkbook } from './report.excel';
import { ReportService, type DetailFilter } from './report.service';

const int = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function detailFilter(q: Record<string, string | undefined>): DetailFilter {
  return {
    requestFrom: date(q.requestFrom),
    requestTo: date(q.requestTo),
    readyFrom: date(q.readyFrom),
    readyTo: date(q.readyTo),
    expectedFrom: date(q.expectedFrom),
    expectedTo: date(q.expectedTo),
    carrierId: int(q.carrierId),
    status: int(q.status),
    requester: q.requester,
    customer: q.customer,
    from: q.from,
    to: q.to,
    driverPhone: q.driverPhone,
    plateNo: q.plateNo,
    page: int(q.page),
    pageSize: int(q.pageSize),
  };
}

function sendXlsx(res: Response, buf: Buffer, name: string) {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(buf);
}

@Controller('reports')
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.reports.dashboard(user);
  }

  @Get('booking-detail')
  bookingDetail(@Query() q: Record<string, string | undefined>) {
    return this.reports.bookingDetail(detailFilter(q));
  }

  @Get('booking-detail/export')
  async bookingDetailExport(@Query() q: Record<string, string | undefined>, @Res() res: Response) {
    const data = await this.reports.bookingDetail(detailFilter(q), true);
    sendXlsx(res, await bookingDetailWorkbook(data.items, 'BÁO CÁO CHI TIẾT YÊU CẦU BOOK XE'), `Bao-cao-chi-tiet-YC-book-xe-${today()}.xlsx`);
  }

  @Get('transport')
  @DispatcherOnly()
  transport(@Query('from') from?: string, @Query('to') to?: string, @Query('unitId') unitId?: string) {
    return this.reports.transport(date(from), date(to), int(unitId));
  }

  @Get('transport/export')
  @DispatcherOnly()
  async transportExport(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @Query('unitId') unitId: string | undefined, @Res() res: Response) {
    const data = await this.reports.transport(date(from), date(to), int(unitId));
    sendXlsx(res, await transportWorkbook(data), `Bao-cao-van-chuyen-${data.from}-${data.to}.xlsx`);
  }
}
