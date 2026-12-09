import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { Errors } from '../common/app.exception';
import { env } from '../config/env';
import { DB } from '../database/database.module';
import type { Db } from '../database/db';
import type { AuthUser, JwtClaims } from './auth.types';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export interface SessionResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  user: { id: number; username: string; fullName: string; phone: string | null; role: string };
}

export const MIN_PASSWORD = 8;

export function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id });
}

@Injectable()
export class AuthService {
  private dummy: Promise<string> | null = null;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly jwt: JwtService,
  ) {}

  async login(username: string, password: string, ctx: RequestContext): Promise<SessionResult> {
    const user = await this.db.selectFrom('SysUser').selectAll().where('Username', '=', username).executeTakeFirst();
    const now = new Date();
    if (!user || !user.IsActive) {
      // Vẫn băm một lần: thời gian phản hồi không lộ tài khoản có tồn tại hay không
      await this.verify(await (this.dummy ??= hashPassword(randomBytes(16).toString('hex'))), password);
      throw Errors.invalidCredentials();
    }
    if (user.LockedUntilAt && user.LockedUntilAt > now) throw Errors.accountLocked(user.LockedUntilAt);

    if (!(await this.verify(user.PasswordHash, password))) {
      const counted = await this.db
        .updateTable('SysUser')
        .set((eb) => ({ FailedLoginCount: eb('FailedLoginCount', '+', 1) }))
        .output('inserted.FailedLoginCount')
        .where('Id', '=', user.Id)
        .executeTakeFirstOrThrow();
      if (counted.FailedLoginCount >= env.loginMaxFailed) {
        const until = new Date(now.getTime() + env.loginLockMinutes * 60_000);
        await this.db.updateTable('SysUser').set({ FailedLoginCount: 0, LockedUntilAt: until }).where('Id', '=', user.Id).execute();
        throw Errors.accountLocked(until);
      }
      throw Errors.invalidCredentials();
    }

    await this.db.updateTable('SysUser').set({ FailedLoginCount: 0, LockedUntilAt: null, LastLoginAt: now }).where('Id', '=', user.Id).execute();

    const refreshToken = randomBytes(32).toString('base64url');
    const sessionId = randomUUID();
    await this.db
      .insertInto('SysUserSession')
      .values({
        Id: sessionId,
        UserId: user.Id,
        TokenHash: sha256(refreshToken),
        ExpiresAt: new Date(now.getTime() + env.refreshTtlDays * 86_400_000),
        RevokedAt: null,
        Ip: ctx.ip,
        UserAgent: ctx.userAgent?.slice(0, 300) ?? null,
      })
      .execute();
    return this.issue(user, sessionId, refreshToken);
  }

  /** Đổi refresh token (xoay vòng) và cấp access token mới */
  async refresh(token: string): Promise<SessionResult> {
    const now = new Date();
    const row = await this.db
      .selectFrom('SysUserSession as s')
      .innerJoin('SysUser as u', 'u.Id', 's.UserId')
      .select(['s.Id as SessionId', 's.ExpiresAt', 'u.Id', 'u.Username', 'u.FullName', 'u.Phone', 'u.Role', 'u.IsActive'])
      .where('s.TokenHash', '=', sha256(token))
      .where('s.RevokedAt', 'is', null)
      .executeTakeFirst();
    if (!row || row.ExpiresAt <= now || !row.IsActive) throw Errors.unauthenticated('Phiên đăng nhập đã kết thúc. Hãy đăng nhập lại.');
    const next = randomBytes(32).toString('base64url');
    const updated = await this.db
      .updateTable('SysUserSession')
      .set({ TokenHash: sha256(next), ExpiresAt: new Date(now.getTime() + env.refreshTtlDays * 86_400_000) })
      .where('Id', '=', row.SessionId)
      .where('TokenHash', '=', sha256(token))
      .where('RevokedAt', 'is', null)
      .executeTakeFirst();
    // Hai tab cùng refresh một lúc: tab chậm hơn thua, đăng nhập lại
    if (Number(updated.numUpdatedRows) === 0) throw Errors.unauthenticated('Phiên đăng nhập đã đổi ở tab khác. Hãy tải lại trang.');
    return this.issue({ Id: row.Id, Username: row.Username, FullName: row.FullName, Phone: row.Phone, Role: row.Role }, row.SessionId, next);
  }

  async logout(token: string | undefined) {
    if (!token) return;
    await this.db.updateTable('SysUserSession').set({ RevokedAt: new Date() }).where('TokenHash', '=', sha256(token)).where('RevokedAt', 'is', null).execute();
  }

  async changePassword(user: AuthUser, current: string, next: string) {
    if (next.length < MIN_PASSWORD) throw Errors.invalid(`Mật khẩu mới phải có ít nhất ${MIN_PASSWORD} ký tự.`);
    const row = await this.db.selectFrom('SysUser').select('PasswordHash').where('Id', '=', user.id).executeTakeFirstOrThrow();
    if (!(await this.verify(row.PasswordHash, current))) throw Errors.invalid('Mật khẩu hiện tại không đúng.');
    await this.db.updateTable('SysUser').set({ PasswordHash: await hashPassword(next), UpdatedAt: new Date() }).where('Id', '=', user.id).execute();
    // Thu hồi các phiên khác, giữ phiên đang dùng
    await this.db.updateTable('SysUserSession').set({ RevokedAt: new Date() }).where('UserId', '=', user.id).where('Id', '<>', user.sessionId).where('RevokedAt', 'is', null).execute();
  }

  private async issue(
    user: { Id: number; Username: string; FullName: string; Phone: string | null; Role: string },
    sessionId: string,
    refreshToken: string,
  ): Promise<SessionResult> {
    const accessToken = await this.jwt.signAsync({ sub: user.Id, usr: user.Username, sid: sessionId, typ: 'access' } satisfies JwtClaims, {
      secret: env.jwtSecret,
      expiresIn: env.accessTtlSeconds,
    });
    return {
      accessToken,
      expiresIn: env.accessTtlSeconds,
      refreshToken,
      user: { id: user.Id, username: user.Username, fullName: user.FullName, phone: user.Phone, role: user.Role },
    };
  }

  private async verify(hash: string, password: string) {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }
}
