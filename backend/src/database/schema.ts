import type { ColumnType, Generated } from 'kysely';

/**
 * Cột ngày (DATE): tedious đọc ra Date (nửa đêm UTC), ghi và so sánh bằng chuỗi 'YYYY-MM-DD'.
 * Kiểu đọc khai Date | string để where() nhận chuỗi; đọc ra luôn đi qua ymd()
 */
type DateCol = ColumnType<Date | string, string, string>;
type DateColNull = ColumnType<Date | string | null, string | null | undefined, string | null>;
/** Thời điểm hệ thống (DATETIME2): có mặc định ở DB */
type Stamp = ColumnType<Date, Date | undefined, Date>;

interface Audit {
  CreatedBy: string | null;
  CreatedAt: Stamp;
  UpdatedBy: string | null;
  UpdatedAt: Stamp;
}

export interface SysUserTable {
  Id: Generated<number>;
  Username: string;
  FullName: string;
  Phone: string | null;
  Department: string | null;
  Role: 'ADMIN' | 'DISPATCHER' | 'REQUESTER';
  PasswordHash: string;
  IsActive: ColumnType<boolean, boolean | undefined, boolean>;
  FailedLoginCount: ColumnType<number, number | undefined, number>;
  LockedUntilAt: Date | null;
  LastLoginAt: Date | null;
  CreatedAt: Stamp;
  UpdatedAt: Stamp;
}

export interface SysUserSessionTable {
  Id: string;
  UserId: number;
  TokenHash: string;
  ExpiresAt: Date;
  RevokedAt: Date | null;
  Ip: string | null;
  UserAgent: string | null;
  CreatedAt: Stamp;
}

export interface SysSequenceTable {
  Name: string;
  LastNo: number;
}

export interface CatalogTable extends Audit {
  Id: Generated<number>;
  Code: string;
  Name: string;
  IsActive: ColumnType<boolean, boolean | undefined, boolean>;
}

export interface CustomerTable extends CatalogTable {
  Source: ColumnType<string, string | undefined, string>;
}
export interface CarrierTable extends CatalogTable {
  TaxCode: string | null;
}
export interface AccountingUnitTable extends CatalogTable {
  Source: ColumnType<string, string | undefined, string>;
}
/** Công ty xuất hóa đơn của chuyến: mã theo BRAVO */
export interface InvoiceCompanyTable extends CatalogTable {
  TaxCode: string | null;
  Source: ColumnType<string, string | undefined, string>;
}

export interface RateCardTable extends Audit {
  Id: Generated<number>;
  CarrierId: number;
  ValidFrom: DateCol;
  /** Trống: áp dụng đến khi có báo giá mới hơn */
  ValidTo: DateColNull;
  Note: string | null;
  /** 1 Nháp, 2 Đã duyệt (RateCardStatus) */
  Status: ColumnType<number, number | undefined, number>;
  ApprovedBy: string | null;
  ApprovedAt: Date | null;
  Version: ColumnType<number, number | undefined, number>;
}

export interface RateCardRouteTable {
  Id: Generated<number>;
  RateCardId: number;
  LineNo: number;
  FromLocationId: number;
  ToLocationId: number;
  Km: number;
  Capacity: string;
  Price: number;
}

export interface RateCardCostTable {
  Id: Generated<number>;
  RateCardId: number;
  LineNo: number;
  FromLocationId: number;
  ToLocationId: number;
  StopLocationId: number | null;
  CostTypeId: number;
  Price: number | null;
  /** Tải trọng áp dụng; trống: mọi tải trọng của tuyến */
  Capacity: ColumnType<string | null, string | null | undefined, string | null>;
}

export interface BookingRequestTable extends Audit {
  Id: Generated<number>;
  Code: string;
  RequesterId: number;
  RequesterName: string;
  RequestDate: DateCol;
  Priority: number | null;
  Status: number;
  Phone: string | null;
  Note: string | null;
  Version: ColumnType<number, number | undefined, number>;
}

export interface BookingRequestLineTable {
  Id: Generated<number>;
  BookingRequestId: number;
  LineNo: number;
  FromLocationId: number;
  ToLocationId: number;
  Packages: number;
  WeightKg: number;
  VolumeM3: number;
  CustomerId: number;
  Priority: number | null;
  ReadyDate: DateColNull;
  ExpectedDate: DateColNull;
  ReceiverName: string | null;
  ReceiverPhone: string | null;
  Status: number;
}

export interface TripTable extends Audit {
  Id: Generated<number>;
  Code: string;
  CreatorId: number;
  CreatorName: string;
  TripDate: DateCol;
  Status: number;
  CarrierId: number;
  DriverName: string | null;
  DriverPhone: string | null;
  PlateNo: string | null;
  FromLocationId: number;
  ToLocationId: number;
  Capacity: string;
  Km: number | null;
  FreightPrice: number;
  RateCardId: number | null;
  PickupDate: DateCol;
  DropDate: DateCol;
  InvoiceNo: string | null;
  InvoiceCompanyId: ColumnType<number | null, number | null | undefined, number | null>;
  Note: string | null;
  CostTotal: number;
  SurchargeTotal: number;
  TotalAmount: number;
  Version: ColumnType<number, number | undefined, number>;
}

export interface TripBookingTable {
  Id: Generated<number>;
  TripId: number;
  BookingLineId: number;
  LineNo: number;
  PickupDate: DateCol;
  DropDate: DateCol;
  DailyFuelPrice: number | null;
  QuotedFuelPrice: number | null;
  FuelLiters: number | null;
  RouteQuota: number;
  IncreaseRate: number;
  SurchargeAmount: number;
  AccountingUnitId: number | null;
  AllocatedAmount: number;
}

export interface TripCostTable {
  Id: Generated<number>;
  TripId: number;
  LineNo: number;
  FromLocationId: number;
  ToLocationId: number;
  StopLocationId: number | null;
  CostTypeId: number;
  Price: number;
  /** Thành tiền = Giá × Số lượng */
  Quantity: ColumnType<number, number | undefined, number>;
  PickupDate: DateColNull;
  DropDate: DateColNull;
  Amount: number;
  Note: string | null;
  IsManual: boolean;
}

export interface Database {
  SysUser: SysUserTable;
  SysUserSession: SysUserSessionTable;
  SysSequence: SysSequenceTable;
  Customer: CustomerTable;
  Location: CatalogTable;
  CostType: CatalogTable;
  Carrier: CarrierTable;
  AccountingUnit: AccountingUnitTable;
  InvoiceCompany: InvoiceCompanyTable;
  RateCard: RateCardTable;
  RateCardRoute: RateCardRouteTable;
  RateCardCost: RateCardCostTable;
  BookingRequest: BookingRequestTable;
  BookingRequestLine: BookingRequestLineTable;
  Trip: TripTable;
  TripBooking: TripBookingTable;
  TripCost: TripCostTable;
}
