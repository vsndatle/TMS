import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AppException } from './app.exception';
import { describeError, sqlErrorNumber } from './sql-error';

/** Lỗi SQL Server hay gặp: đổi thành thông báo dễ hiểu thay vì lỗi 500 (lỗi có thể là mảng: xem sql-error.ts) */
function sqlError(e: unknown): AppException | null {
  const n = sqlErrorNumber(e);
  const msg = n === undefined ? '' : describeError(e);
  // 2601, 2627: trùng khóa duy nhất
  if (n === 2601 || n === 2627) return new AppException('DUPLICATE', 'Dữ liệu bị trùng với bản ghi đã có (mã hoặc tên).', 409, { sql: msg.slice(0, 300) });
  // 547: vướng khóa ngoại (đang được dùng ở chỗ khác) hoặc CHECK
  if (n === 547) {
    if (/DELETE/i.test(msg)) return new AppException('IN_USE', 'Dữ liệu đang được sử dụng ở chứng từ khác nên không xóa được. Hãy chuyển sang "Không sử dụng".', 409);
    return new AppException('CONSTRAINT', 'Dữ liệu không hợp lệ (vi phạm ràng buộc).', 422, { sql: msg.slice(0, 300) });
  }
  return null;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (exception instanceof AppException) return res.status(status).json(body);
      const message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      return res.status(status).json({ error: { code: `HTTP_${status}`, message: Array.isArray(message) ? message.join('; ') : message, details: null } });
    }
    const mapped = sqlError(exception) ?? sqlError((exception as { cause?: unknown })?.cause);
    if (mapped) return res.status(mapped.getStatus()).json(mapped.getResponse());
    this.log.error(exception instanceof Error ? (exception.stack ?? exception.message) : describeError(exception));
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Lỗi hệ thống. Vui lòng thử lại hoặc báo bộ phận IT.', details: null } });
  }
}
