import { Body, Controller, Get, HttpCode, Inject, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { MIN_PASSWORD, hashPassword } from '../auth/auth.service';
import { ROLES, type AuthUser, type Role } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { Errors } from '../common/app.exception';
import { likeText } from '../common/util';
import { DB } from '../database/database.module';
import type { Db } from '../database/db';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const emptyToNull = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

class UserBaseDto {
  @trim() @IsString() @MinLength(1) @MaxLength(150) fullName: string;
  @emptyToNull() @IsOptional() @IsString() @MaxLength(30) phone: string | null;
  @emptyToNull() @IsOptional() @IsString() @MaxLength(150) department: string | null;
  @IsIn(ROLES) role: Role;
  @IsBoolean() isActive: boolean;
}

class CreateUserDto extends UserBaseDto {
  @trim() @IsString() @Matches(/^[A-Za-z0-9._-]{3,50}$/, { message: 'Tên đăng nhập 3–50 ký tự: chữ không dấu, số, dấu chấm, gạch.' }) username: string;
  @IsString() @MinLength(MIN_PASSWORD) @MaxLength(200) password: string;
}

class ResetPasswordDto {
  @IsString() @MinLength(MIN_PASSWORD) @MaxLength(200) password: string;
}

@Controller('users')
@Roles('ADMIN')
export class UsersController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@Query('q') q?: string) {
    let qb = this.db.selectFrom('SysUser').select(['Id', 'Username', 'FullName', 'Phone', 'Department', 'Role', 'IsActive', 'LastLoginAt', 'LockedUntilAt']);
    if (q?.trim()) qb = qb.where((eb) => eb.or([eb('Username', 'like', likeText(q)), eb('FullName', 'like', likeText(q))]));
    const rows = await qb.orderBy('Username').execute();
    return rows.map((r) => ({
      id: r.Id,
      username: r.Username,
      fullName: r.FullName,
      phone: r.Phone,
      department: r.Department,
      role: r.Role,
      isActive: r.IsActive,
      lastLoginAt: r.LastLoginAt,
      locked: !!r.LockedUntilAt && r.LockedUntilAt > new Date(),
    }));
  }

  @Post()
  async create(@Body() dto: CreateUserDto) {
    const exists = await this.db.selectFrom('SysUser').select('Id').where('Username', '=', dto.username).executeTakeFirst();
    if (exists) throw Errors.conflict('DUPLICATE', `Tên đăng nhập ${dto.username} đã tồn tại.`);
    const r = await this.db
      .insertInto('SysUser')
      .values({
        Username: dto.username,
        FullName: dto.fullName,
        Phone: dto.phone ?? null,
        Department: dto.department ?? null,
        Role: dto.role,
        IsActive: dto.isActive,
        PasswordHash: await hashPassword(dto.password),
      })
      .output('inserted.Id')
      .executeTakeFirstOrThrow();
    return { id: r.Id };
  }

  @Put(':id')
  @HttpCode(204)
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UserBaseDto, @CurrentUser() me: AuthUser) {
    if (id === me.id && (!dto.isActive || dto.role !== 'ADMIN')) throw Errors.invalid('Không tự bỏ quyền quản trị hoặc tự khóa tài khoản đang đăng nhập.');
    const r = await this.db
      .updateTable('SysUser')
      .set({ FullName: dto.fullName, Phone: dto.phone ?? null, Department: dto.department ?? null, Role: dto.role, IsActive: dto.isActive, UpdatedAt: new Date() })
      .where('Id', '=', id)
      .executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw Errors.notFound('Người dùng');
    if (!dto.isActive) await this.revokeSessions(id);
  }

  /** Đặt lại mật khẩu (quên mật khẩu): mở khóa, thu hồi mọi phiên của người đó */
  @Post(':id/reset-password')
  @HttpCode(204)
  async resetPassword(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    const r = await this.db
      .updateTable('SysUser')
      .set({ PasswordHash: await hashPassword(dto.password), FailedLoginCount: 0, LockedUntilAt: null, UpdatedAt: new Date() })
      .where('Id', '=', id)
      .executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw Errors.notFound('Người dùng');
    await this.revokeSessions(id);
  }

  private async revokeSessions(userId: number) {
    await this.db.updateTable('SysUserSession').set({ RevokedAt: new Date() }).where('UserId', '=', userId).where('RevokedAt', 'is', null).execute();
  }
}
