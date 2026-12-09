import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDateString, Matches } from 'class-validator';

/** Ngày dạng 'YYYY-MM-DD' và là ngày có thật */
export const IsYmd = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property phải là ngày dạng YYYY-MM-DD.' }),
    IsDateString({ strict: true }, { message: '$property không phải ngày hợp lệ.' }),
  );

/** Chuỗi rỗng → null (ô nhập bỏ trống) */
export const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));
export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
