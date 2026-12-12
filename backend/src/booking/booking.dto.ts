import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { EmptyToNull, IsYmd } from '../common/validators';

export class BookingLineDto {
  /** Có Id: dòng đã lưu; không có: dòng mới */
  @IsOptional() @IsInt() @IsPositive() id?: number;
  @IsInt() @IsPositive() fromLocationId: number;
  @IsInt() @IsPositive() toLocationId: number;
  @IsInt() @Min(0) @Max(1_000_000) packages: number;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(1e9) weightKg: number;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(1e9) volumeM3: number;
  @IsInt() @IsPositive() customerId: number;
  @IsOptional() @IsIn([1, 2, 3, null]) priority: number | null;
  @EmptyToNull() @IsOptional() @IsYmd() readyDate: string | null;
  @EmptyToNull() @IsOptional() @IsYmd() expectedDate: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(150) receiverName: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(30) receiverPhone: string | null;
}

export class BookingDto {
  @IsYmd() requestDate: string;
  @IsOptional() @IsIn([1, 2, 3, null]) priority: number | null;
  /** Người dùng chỉ chọn Tạo mới, Chờ xác nhận, Hủy booking (BOOKING_USER_STATUSES); các trạng thái xác nhận, hoàn thành do hệ thống tính */
  @IsIn([1, 2, 7]) status: number;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(30) phone: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(1000) note: string | null;
  @IsArray()
  @ArrayMinSize(1, { message: 'Vui lòng thêm chi tiết giao nhận.' })
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BookingLineDto)
  lines: BookingLineDto[];
  @IsOptional() @IsInt() version?: number;
}
