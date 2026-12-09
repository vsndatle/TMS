import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { Errors } from '../common/app.exception';
import { env } from '../config/env';
import { DB } from '../database/database.module';
import type { Db } from '../database/db';
import type { AuthUser, JwtClaims, Role } from './auth.types';
import { IS_PUBLIC, ROLES_KEY } from './decorators';

/** Guard toàn cục: kiểm access token (Bearer), phiên chưa thu hồi, tài khoản còn hoạt động, rồi kiểm vai trò */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @Inject(DB) private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw Errors.unauthenticated();

    let claims: JwtClaims;
    try {
      claims = await this.jwt.verifyAsync<JwtClaims>(token, { secret: env.jwtSecret });
    } catch (e) {
      throw (e as Error)?.name === 'TokenExpiredError' ? Errors.tokenExpired() : Errors.unauthenticated();
    }
    if (claims.typ !== 'access' || !claims.sid) throw Errors.unauthenticated();

    // Phiên bị thu hồi (đăng xuất, đổi mật khẩu, khóa tài khoản) thì token còn hạn cũng không dùng được
    const row = await this.db
      .selectFrom('SysUserSession as s')
      .innerJoin('SysUser as u', 'u.Id', 's.UserId')
      .select(['u.Id', 'u.Username', 'u.FullName', 'u.Phone', 'u.Role', 'u.IsActive'])
      .where('s.Id', '=', claims.sid)
      .where('s.UserId', '=', Number(claims.sub))
      .where('s.RevokedAt', 'is', null)
      .executeTakeFirst();
    if (!row) throw Errors.unauthenticated('Phiên đăng nhập đã kết thúc. Hãy đăng nhập lại.');
    if (!row.IsActive) throw Errors.unauthenticated('Tài khoản đã bị vô hiệu hóa.');

    req.user = { id: row.Id, username: row.Username, fullName: row.FullName, phone: row.Phone, role: row.Role, sessionId: claims.sid };

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    if (roles?.length && !roles.includes(row.Role)) throw Errors.forbidden();
    return true;
  }
}
