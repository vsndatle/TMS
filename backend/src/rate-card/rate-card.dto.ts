import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsPositive, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { EmptyToNull, IsYmd, Trim } from '../common/validators';

export class RateRouteDto {
  @IsInt() @IsPositive() fromLocationId: number;
  @IsInt() @IsPositive() toLocationId: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100000) km: number;
  @Trim() @IsString() @MinLength(1, { message: 'Tải trọng không được để trống.' }) @MaxLength(50) capacity: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1e13) price: number;
}

export class RateCostDto {
  @IsInt() @IsPositive() fromLocationId: number;
  @IsInt() @IsPositive() toLocationId: number;
  @IsOptional() @IsInt() @IsPositive() stopLocationId: number | null;
  @IsInt() @IsPositive() costTypeId: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1e13) price: number | null;
  /** Tải trọng áp dụng (phải có trong tuyến cùng chặng của báo giá); trống: mọi tải trọng */
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(50) capacity: string | null;
}

export class RateCardDto {
  @IsInt() @IsPositive() carrierId: number;
  @IsYmd() validFrom: string;
  /** Trống: áp dụng đến khi có báo giá mới hơn */
  @EmptyToNull() @IsOptional() @IsYmd() validTo: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(500) note: string | null;
  @IsArray() @ArrayMinSize(1, { message: 'Cần ít nhất một tuyến.' }) @ValidateNested({ each: true }) @Type(() => RateRouteDto) routes: RateRouteDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => RateCostDto) costs: RateCostDto[];
  /** Phiên bản đang sửa (bắt buộc khi cập nhật) */
  @IsOptional() @IsInt() version?: number;
  /** Lưu xong duyệt luôn */
  @IsOptional() @IsBoolean() approve?: boolean;
}

export class RateCardVersionDto {
  @IsInt() version: number;
}
