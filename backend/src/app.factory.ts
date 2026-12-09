import { INestApplication, ValidationError, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppException } from './common/app.exception';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { env } from './config/env';

/** Gom lỗi của DTO lồng nhau (lines[0].weightKg...) thành danh sách phẳng */
function flatten(errors: ValidationError[], prefix = ''): { field: string; messages: string[] }[] {
  return errors.flatMap((e) => {
    const field = prefix ? `${prefix}.${e.property}` : e.property;
    const own = e.constraints ? [{ field, messages: Object.values(e.constraints) }] : [];
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

/** Cấu hình dùng chung cho main.ts và test */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  (app as NestExpressApplication).useBodyParser('json', { limit: '2mb' });
  app.use(
    helmet({
      // Chạy HTTP trong mạng nội bộ: không ép trình duyệt chuyển HTTPS
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: env.cookieSecure ? [] : null } },
      hsts: env.cookieSecure,
    }),
  );
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[]) => {
        const details = flatten(errors);
        const first = details[0]?.messages[0];
        return new AppException('VALIDATION_FAILED', first ? `Dữ liệu không hợp lệ: ${first}` : 'Dữ liệu không hợp lệ.', 422, details);
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
}
