import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser, Role } from './auth.types';

export const IS_PUBLIC = 'tms:public';
export const ROLES_KEY = 'tms:roles';

/** Không cần đăng nhập */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Chỉ các vai trò này được gọi (không đặt: mọi người đã đăng nhập) */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
/** Vai trò điều phối vận chuyển: ADMIN, DISPATCHER */
export const DispatcherOnly = () => Roles('ADMIN', 'DISPATCHER');

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);
