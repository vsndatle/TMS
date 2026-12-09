import { Body, Controller, Get, HttpCode, HttpException, Post, Req, Res } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { isIP } from 'net';
import { Errors } from '../common/app.exception';
import { env } from '../config/env';
import { AuthService, MIN_PASSWORD, type RequestContext, type SessionResult } from './auth.service';
import type { AuthUser } from './auth.types';
import { CurrentUser, Public } from './decorators';

const COOKIE = 'tms_rt';
const COOKIE_PATH = '/api/v1/auth';

class LoginDto {
  @IsString() @MinLength(1) @MaxLength(50) username: string;
  @IsString() @MinLength(1) @MaxLength(200) password: string;
}

class ChangePasswordDto {
  @IsString() @MaxLength(200) currentPassword: string;
  @IsString() @MinLength(MIN_PASSWORD) @MaxLength(200) newPassword: string;
}

const ctxOf = (req: Request): RequestContext => ({
  ip: req.ip && isIP(req.ip) ? req.ip : null,
  userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
});

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(dto.username.trim(), dto.password, ctxOf(req)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[COOKIE];
    if (!token) throw Errors.unauthenticated();
    try {
      return this.respond(res, await this.auth.refresh(token));
    } catch (e) {
      // Lỗi máy chủ (5xx) thì giữ cookie để thử lại; chỉ xóa khi phiên thật sự không dùng được
      if (e instanceof HttpException && e.getStatus() < 500) res.clearCookie(COOKIE, { path: COOKIE_PATH });
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    await this.auth.logout(req.cookies?.[COOKIE]);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return { id: user.id, username: user.username, fullName: user.fullName, phone: user.phone, role: user.role };
  }

  @Post('change-password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
  }

  private respond(res: Response, r: SessionResult) {
    res.cookie(COOKIE, r.refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: env.cookieSecure,
      path: COOKIE_PATH,
      maxAge: env.refreshTtlDays * 86_400_000,
    });
    return { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user };
  }
}
