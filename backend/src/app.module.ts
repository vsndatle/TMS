import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { BookingController } from './booking/booking.controller';
import { BookingService } from './booking/booking.service';
import { CatalogController } from './catalog/catalog.controller';
import { DatabaseModule } from './database/database.module';
import { RateCardController } from './rate-card/rate-card.controller';
import { RateCardService } from './rate-card/rate-card.service';
import { ReportController } from './report/report.controller';
import { ReportService } from './report/report.service';
import { TripController } from './trip/trip.controller';
import { TripService } from './trip/trip.service';
import { UsersController } from './users/users.controller';

/** Kiểm sống: deploy.cjs đợi endpoint này trả {"status":"ok"} trước khi coi bản mới chạy ổn định */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [HealthController, UsersController, CatalogController, RateCardController, BookingController, TripController, ReportController],
  providers: [RateCardService, BookingService, TripService, ReportService],
})
export class AppModule {}
