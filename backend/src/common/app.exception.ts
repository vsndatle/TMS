import { HttpException } from '@nestjs/common';

/** Lỗi nghiệp vụ trả về client dạng { error: { code, message, details } } */
export class AppException extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status = 400,
    readonly details: unknown = null,
  ) {
    super({ error: { code, message, details } }, status);
  }
}

export const Errors = {
  unauthenticated: (msg = 'Bạn chưa đăng nhập hoặc phiên đã hết hạn.') => new AppException('UNAUTHENTICATED', msg, 401),
  tokenExpired: () => new AppException('TOKEN_EXPIRED', 'Phiên làm việc đã hết hạn.', 401),
  invalidCredentials: () => new AppException('INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng.', 401),
  accountLocked: (until: Date) =>
    new AppException('ACCOUNT_LOCKED', `Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần. Thử lại sau ${Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000))} phút.`, 423),
  forbidden: (msg = 'Bạn không có quyền thực hiện thao tác này.') => new AppException('FORBIDDEN', msg, 403),
  notFound: (what = 'Dữ liệu') => new AppException('NOT_FOUND', `${what} không tồn tại hoặc đã bị xóa.`, 404),
  conflict: (code: string, msg: string, details: unknown = null) => new AppException(code, msg, 409, details),
  invalid: (msg: string, details: unknown = null) => new AppException('INVALID', msg, 422, details),
  stale: () => new AppException('STALE_VERSION', 'Dữ liệu đã được người khác cập nhật. Tải lại để xem bản mới nhất rồi làm lại.', 409),
};
