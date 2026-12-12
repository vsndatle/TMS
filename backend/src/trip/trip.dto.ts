import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { EmptyToNull, IsYmd, Trim } from '../common/validators';

export class TripBookingDto {
  @IsInt() @IsPositive() bookingLineId: number;
  @IsYmd() pickupDate: string;
  @IsYmd() dropDate: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1e9) dailyFuelPrice: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1e9) quotedFuelPrice: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(1e9) fuelLiters: number | null;
  @IsOptional() @IsInt() @IsPositive() accountingUnitId: number | null;
}

export class TripCostDto {
  @IsInt() @IsPositive() fromLocationId: number;
  @IsInt() @IsPositive() toLocationId: number;
  @IsOptional() @IsInt() @IsPositive() stopLocationId: number | null;
  @IsInt() @IsPositive() costTypeId: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1e13) price: number;
  /** Thành tiền = Giá × Số lượng */
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001, { message: 'Số lượng chi phí phải lớn hơn 0.' }) @Max(1_000_000) quantity: number;
  @EmptyToNull() @IsOptional() @IsYmd() pickupDate: string | null;
  @EmptyToNull() @IsOptional() @IsYmd() dropDate: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(500) note: string | null;
  @IsBoolean() isManual: boolean;
}

export class TripDto {
  @IsYmd() tripDate: string;
  @IsIn([1, 2, 3]) status: number;
  @IsInt() @IsPositive() carrierId: number;
  /** Tuyến của chuyến: chọn trong các tuyến của báo giá nhà cung cấp (phản hồi BA đợt 1); dòng yêu cầu không cần cùng tuyến */
  @IsInt({ message: 'Chưa chọn nơi đi.' }) @IsPositive({ message: 'Chưa chọn nơi đi.' }) fromLocationId: number;
  @IsInt({ message: 'Chưa chọn nơi đến.' }) @IsPositive({ message: 'Chưa chọn nơi đến.' }) toLocationId: number;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(150) driverName: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(30) driverPhone: string | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(30) plateNo: string | null;
  @Trim() @IsString() @MinLength(1, { message: 'Chưa chọn tải trọng.' }) @MaxLength(50) capacity: string;
  /** Báo giá đã lấy (nút Lấy báo giá); giữ nguyên báo giá cũ thì giá cước của chuyến giữ nguyên */
  @IsInt({ message: 'Chưa lấy báo giá.' }) @IsPositive({ message: 'Chưa lấy báo giá.' }) rateCardId: number;
  @IsYmd() pickupDate: string;
  @IsYmd() dropDate: string;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(50) invoiceNo: string | null;
  @IsOptional() @IsInt() @IsPositive() invoiceCompanyId: number | null;
  @EmptyToNull() @IsOptional() @IsString() @MaxLength(1000) note: string | null;
  @IsArray()
  @ArrayMinSize(1, { message: 'Chuyến cần ít nhất một yêu cầu book xe (bấm Lấy dữ liệu).' })
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => TripBookingDto)
  bookings: TripBookingDto[];
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => TripCostDto) costs: TripCostDto[];
  @IsOptional() @IsInt() version?: number;
}
