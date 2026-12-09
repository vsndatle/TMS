-- TMS HQ5_VSN: lược đồ ban đầu theo tài liệu Blueprint phân hệ TMS (version 010/2026) và demo v15.
-- Quy ước: tiền VND DECIMAL(18,2); ngày nghiệp vụ DATE; thời điểm hệ thống DATETIME2(3) giờ UTC.
-- Mỗi file migration chạy một lần, trong một giao dịch (scripts/migrate.ts). Không sửa file đã chạy: thêm file mới.
-- LINENO là từ khóa dành riêng của T-SQL: tên cột LineNo phải viết [LineNo] trong SQL viết tay (Kysely tự bọc).

-- ========== Người dùng, phiên đăng nhập ==========
CREATE TABLE dbo.SysUser (
  Id                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SysUser PRIMARY KEY,
  Username          NVARCHAR(50)  NOT NULL,
  FullName          NVARCHAR(150) NOT NULL,
  Phone             NVARCHAR(30)  NULL,
  Department        NVARCHAR(150) NULL,
  -- ADMIN: toàn quyền, quản trị người dùng; DISPATCHER: điều phối vận chuyển (danh mục, giá cước, chuyến, báo cáo);
  -- REQUESTER: phòng ban tạo yêu cầu book xe
  Role              VARCHAR(20)   NOT NULL CONSTRAINT CK_SysUser_Role CHECK (Role IN ('ADMIN', 'DISPATCHER', 'REQUESTER')),
  PasswordHash      NVARCHAR(255) NOT NULL,
  IsActive          BIT NOT NULL CONSTRAINT DF_SysUser_IsActive DEFAULT 1,
  FailedLoginCount  INT NOT NULL CONSTRAINT DF_SysUser_Failed DEFAULT 0,
  LockedUntilAt     DATETIME2(3) NULL,
  LastLoginAt       DATETIME2(3) NULL,
  CreatedAt         DATETIME2(3) NOT NULL CONSTRAINT DF_SysUser_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedAt         DATETIME2(3) NOT NULL CONSTRAINT DF_SysUser_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_SysUser_Username ON dbo.SysUser (Username);

CREATE TABLE dbo.SysUserSession (
  Id          UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_SysUserSession PRIMARY KEY,
  UserId      INT NOT NULL CONSTRAINT FK_SysUserSession_User REFERENCES dbo.SysUser (Id),
  -- SHA-256 của refresh token; token gốc chỉ nằm trong cookie httpOnly
  TokenHash   CHAR(64) NOT NULL,
  ExpiresAt   DATETIME2(3) NOT NULL,
  RevokedAt   DATETIME2(3) NULL,
  Ip          NVARCHAR(45)  NULL,
  UserAgent   NVARCHAR(300) NULL,
  CreatedAt   DATETIME2(3) NOT NULL CONSTRAINT DF_SysUserSession_CreatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_SysUserSession_Token ON dbo.SysUserSession (TokenHash);
CREATE INDEX IX_SysUserSession_User ON dbo.SysUserSession (UserId, RevokedAt);

-- Bộ đếm sinh mã chứng từ, mã danh mục (DD0001, YC202610-001...): tăng trong giao dịch, khóa dòng
CREATE TABLE dbo.SysSequence (
  Name    VARCHAR(30) NOT NULL CONSTRAINT PK_SysSequence PRIMARY KEY,
  LastNo  INT NOT NULL
);

-- ========== Danh mục master data ==========
-- Khách hàng: mã nhập tay (đồng bộ BRAVO ở giai đoạn sau: Source = 'BRAVO')
CREATE TABLE dbo.Customer (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Customer PRIMARY KEY,
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_Customer_IsActive DEFAULT 1,
  Source     VARCHAR(10) NOT NULL CONSTRAINT DF_Customer_Source DEFAULT 'MANUAL',
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Customer_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Customer_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_Customer_Code ON dbo.Customer (Code);

-- Địa điểm: điểm đi, điểm đến, điểm dừng. Mã tự sinh DD0001
CREATE TABLE dbo.Location (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Location PRIMARY KEY,
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_Location_IsActive DEFAULT 1,
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Location_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Location_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_Location_Code ON dbo.Location (Code);
-- Tên không trùng (không phân biệt hoa thường theo collation): tránh "ghi sai chữ" làm lệch báo cáo
CREATE UNIQUE INDEX UX_Location_Name ON dbo.Location (Name);

-- Loại chi phí. Mã tự sinh CP0001
CREATE TABLE dbo.CostType (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CostType PRIMARY KEY,
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_CostType_IsActive DEFAULT 1,
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_CostType_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_CostType_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_CostType_Code ON dbo.CostType (Code);
CREATE UNIQUE INDEX UX_CostType_Name ON dbo.CostType (Name);

-- Nhà vận chuyển (nhà cung cấp). Mã tự sinh NCC0001
CREATE TABLE dbo.Carrier (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Carrier PRIMARY KEY,
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  TaxCode    NVARCHAR(30)  NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_Carrier_IsActive DEFAULT 1,
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Carrier_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_Carrier_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_Carrier_Code ON dbo.Carrier (Code);
CREATE UNIQUE INDEX UX_Carrier_Name ON dbo.Carrier (Name);

-- Đơn vị hạch toán chi phí nội bộ (Cty hạch toán): danh mục trên BRAVO, giai đoạn đầu nhập tay
CREATE TABLE dbo.AccountingUnit (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AccountingUnit PRIMARY KEY,
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_AccountingUnit_IsActive DEFAULT 1,
  Source     VARCHAR(10) NOT NULL CONSTRAINT DF_AccountingUnit_Source DEFAULT 'MANUAL',
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_AccountingUnit_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_AccountingUnit_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_AccountingUnit_Code ON dbo.AccountingUnit (Code);

-- ========== Tuyến và giá cước ==========
CREATE TABLE dbo.RateCard (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RateCard PRIMARY KEY,
  CarrierId  INT NOT NULL CONSTRAINT FK_RateCard_Carrier REFERENCES dbo.Carrier (Id),
  ValidFrom  DATE NOT NULL,
  ValidTo    DATE NOT NULL,
  Note       NVARCHAR(500) NULL,
  Version    INT NOT NULL CONSTRAINT DF_RateCard_Version DEFAULT 1,
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_RateCard_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_RateCard_UpdatedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_RateCard_Range CHECK (ValidFrom <= ValidTo)
);
CREATE INDEX IX_RateCard_Carrier ON dbo.RateCard (CarrierId, ValidFrom, ValidTo);

-- Thông tin tuyến: nơi đi, nơi đến, số km, tải trọng, giá cước
CREATE TABLE dbo.RateCardRoute (
  Id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RateCardRoute PRIMARY KEY,
  RateCardId      INT NOT NULL CONSTRAINT FK_RateCardRoute_Card REFERENCES dbo.RateCard (Id) ON DELETE CASCADE,
  [LineNo]        INT NOT NULL,
  FromLocationId  INT NOT NULL CONSTRAINT FK_RateCardRoute_From REFERENCES dbo.Location (Id),
  ToLocationId    INT NOT NULL CONSTRAINT FK_RateCardRoute_To REFERENCES dbo.Location (Id),
  Km              DECIMAL(10,2) NOT NULL,
  -- Tải trọng / loại xe, loại cont: "5 tấn", "40FT", "Ghép"...
  Capacity        NVARCHAR(50) NOT NULL,
  Price           DECIMAL(18,2) NOT NULL,
  CONSTRAINT CK_RateCardRoute_Values CHECK (Km >= 0 AND Price >= 0)
);
CREATE INDEX IX_RateCardRoute_Lookup ON dbo.RateCardRoute (FromLocationId, ToLocationId) INCLUDE (RateCardId, Capacity, Price, Km);
CREATE INDEX IX_RateCardRoute_Card ON dbo.RateCardRoute (RateCardId);

-- Chi phí theo chặng của bảng giá
CREATE TABLE dbo.RateCardCost (
  Id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RateCardCost PRIMARY KEY,
  RateCardId      INT NOT NULL CONSTRAINT FK_RateCardCost_Card REFERENCES dbo.RateCard (Id) ON DELETE CASCADE,
  [LineNo]        INT NOT NULL,
  FromLocationId  INT NOT NULL CONSTRAINT FK_RateCardCost_From REFERENCES dbo.Location (Id),
  ToLocationId    INT NOT NULL CONSTRAINT FK_RateCardCost_To REFERENCES dbo.Location (Id),
  StopLocationId  INT NULL CONSTRAINT FK_RateCardCost_Stop REFERENCES dbo.Location (Id),
  CostTypeId      INT NOT NULL CONSTRAINT FK_RateCardCost_Type REFERENCES dbo.CostType (Id),
  Price           DECIMAL(18,2) NULL,
  CONSTRAINT CK_RateCardCost_Price CHECK (Price IS NULL OR Price >= 0)
);
CREATE INDEX IX_RateCardCost_Card ON dbo.RateCardCost (RateCardId);

-- ========== Yêu cầu book xe ==========
-- Trạng thái: 1 Tạo mới, 2 Chờ xác nhận book xe, 3 Đang booking, 4 Đã nhận hàng, 5 Hủy booking
-- Độ ưu tiên: 1 Cao, 2 Trung bình, 3 Thấp
CREATE TABLE dbo.BookingRequest (
  Id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_BookingRequest PRIMARY KEY,
  Code           VARCHAR(20) NOT NULL,
  RequesterId    INT NOT NULL CONSTRAINT FK_BookingRequest_User REFERENCES dbo.SysUser (Id),
  RequesterName  NVARCHAR(150) NOT NULL,
  RequestDate    DATE NOT NULL,
  Priority       TINYINT NULL CONSTRAINT CK_BookingRequest_Priority CHECK (Priority BETWEEN 1 AND 3),
  Status         TINYINT NOT NULL CONSTRAINT CK_BookingRequest_Status CHECK (Status BETWEEN 1 AND 5),
  Phone          NVARCHAR(30) NULL,
  Note           NVARCHAR(1000) NULL,
  Version        INT NOT NULL CONSTRAINT DF_BookingRequest_Version DEFAULT 1,
  CreatedBy      NVARCHAR(50) NULL,
  CreatedAt      DATETIME2(3) NOT NULL CONSTRAINT DF_BookingRequest_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy      NVARCHAR(50) NULL,
  UpdatedAt      DATETIME2(3) NOT NULL CONSTRAINT DF_BookingRequest_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_BookingRequest_Code ON dbo.BookingRequest (Code);
CREATE INDEX IX_BookingRequest_Date ON dbo.BookingRequest (RequestDate DESC, Id DESC);

-- Chi tiết giao nhận
CREATE TABLE dbo.BookingRequestLine (
  Id                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_BookingRequestLine PRIMARY KEY,
  BookingRequestId  INT NOT NULL CONSTRAINT FK_BookingRequestLine_Request REFERENCES dbo.BookingRequest (Id) ON DELETE CASCADE,
  [LineNo]          INT NOT NULL,
  FromLocationId    INT NOT NULL CONSTRAINT FK_BookingRequestLine_From REFERENCES dbo.Location (Id),
  ToLocationId      INT NOT NULL CONSTRAINT FK_BookingRequestLine_To REFERENCES dbo.Location (Id),
  Packages          INT NOT NULL,
  WeightKg          DECIMAL(18,3) NOT NULL,
  VolumeM3          DECIMAL(18,3) NOT NULL,
  CustomerId        INT NOT NULL CONSTRAINT FK_BookingRequestLine_Customer REFERENCES dbo.Customer (Id),
  Priority          TINYINT NULL CONSTRAINT CK_BookingRequestLine_Priority CHECK (Priority BETWEEN 1 AND 3),
  ReadyDate         DATE NULL,
  ExpectedDate      DATE NULL,
  ReceiverName      NVARCHAR(150) NULL,
  ReceiverPhone     NVARCHAR(30) NULL,
  Status            TINYINT NOT NULL CONSTRAINT CK_BookingRequestLine_Status CHECK (Status BETWEEN 1 AND 5),
  CONSTRAINT CK_BookingRequestLine_Values CHECK (Packages >= 0 AND WeightKg >= 0 AND VolumeM3 >= 0)
);
CREATE INDEX IX_BookingRequestLine_Request ON dbo.BookingRequestLine (BookingRequestId);
CREATE INDEX IX_BookingRequestLine_Pending ON dbo.BookingRequestLine (Status, FromLocationId, ToLocationId);

-- ========== Chuyến vận chuyển ==========
-- Trạng thái: 1 Tạo mới, 2 Đang booking, 3 Đã nhận hàng
CREATE TABLE dbo.Trip (
  Id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Trip PRIMARY KEY,
  Code            VARCHAR(20) NOT NULL,
  CreatorId       INT NOT NULL CONSTRAINT FK_Trip_User REFERENCES dbo.SysUser (Id),
  CreatorName     NVARCHAR(150) NOT NULL,
  TripDate        DATE NOT NULL,
  Status          TINYINT NOT NULL CONSTRAINT CK_Trip_Status CHECK (Status BETWEEN 1 AND 3),
  CarrierId       INT NOT NULL CONSTRAINT FK_Trip_Carrier REFERENCES dbo.Carrier (Id),
  DriverName      NVARCHAR(150) NULL,
  DriverPhone     NVARCHAR(30) NULL,
  PlateNo         NVARCHAR(30) NULL,
  FromLocationId  INT NOT NULL CONSTRAINT FK_Trip_From REFERENCES dbo.Location (Id),
  ToLocationId    INT NOT NULL CONSTRAINT FK_Trip_To REFERENCES dbo.Location (Id),
  -- Tải trọng, số km, giá cước: chụp từ bảng giá hiệu lực tại Ngày lập lúc lưu (bảng giá đổi sau không làm đổi chuyến đã lưu)
  Capacity        NVARCHAR(50) NOT NULL,
  Km              DECIMAL(10,2) NULL,
  FreightPrice    DECIMAL(18,2) NOT NULL,
  RateCardId      INT NULL,
  PickupDate      DATE NOT NULL,
  DropDate        DATE NOT NULL,
  InvoiceNo       NVARCHAR(50) NULL,
  Note            NVARCHAR(1000) NULL,
  -- Tổng chi phí phát sinh, tổng thành tiền tăng (phụ thu dầu), tổng tiền = cước + chi phí + tăng
  CostTotal       DECIMAL(18,2) NOT NULL CONSTRAINT DF_Trip_CostTotal DEFAULT 0,
  SurchargeTotal  DECIMAL(18,2) NOT NULL CONSTRAINT DF_Trip_SurchargeTotal DEFAULT 0,
  TotalAmount     DECIMAL(18,2) NOT NULL,
  Version         INT NOT NULL CONSTRAINT DF_Trip_Version DEFAULT 1,
  CreatedBy       NVARCHAR(50) NULL,
  CreatedAt       DATETIME2(3) NOT NULL CONSTRAINT DF_Trip_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy       NVARCHAR(50) NULL,
  UpdatedAt       DATETIME2(3) NOT NULL CONSTRAINT DF_Trip_UpdatedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_Trip_Dates CHECK (PickupDate <= DropDate)
);
CREATE UNIQUE INDEX UX_Trip_Code ON dbo.Trip (Code);
CREATE INDEX IX_Trip_Date ON dbo.Trip (TripDate DESC, Id DESC);

-- Thông tin yêu cầu book xe trong chuyến: mỗi dòng chi tiết giao nhận chỉ thuộc một chuyến
CREATE TABLE dbo.TripBooking (
  Id                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TripBooking PRIMARY KEY,
  TripId            INT NOT NULL CONSTRAINT FK_TripBooking_Trip REFERENCES dbo.Trip (Id) ON DELETE CASCADE,
  BookingLineId     INT NOT NULL CONSTRAINT FK_TripBooking_Line REFERENCES dbo.BookingRequestLine (Id),
  [LineNo]          INT NOT NULL,
  PickupDate        DATE NOT NULL,
  DropDate          DATE NOT NULL,
  DailyFuelPrice    DECIMAL(18,2) NULL,
  QuotedFuelPrice   DECIMAL(18,2) NULL,
  FuelLiters        DECIMAL(18,3) NULL,
  -- Định mức báo giá theo tuyến = Số lít tiêu hao × Dầu báo giá
  RouteQuota        DECIMAL(18,2) NOT NULL CONSTRAINT DF_TripBooking_Quota DEFAULT 0,
  -- % biên độ tăng = (Giá dầu theo ngày - Dầu báo giá) / Dầu báo giá
  IncreaseRate      DECIMAL(18,6) NOT NULL CONSTRAINT DF_TripBooking_Rate DEFAULT 0,
  -- Thành tiền tăng cộng vào cước = Định mức báo giá theo tuyến × % biên độ tăng
  SurchargeAmount   DECIMAL(18,2) NOT NULL CONSTRAINT DF_TripBooking_Surcharge DEFAULT 0,
  AccountingUnitId  INT NULL CONSTRAINT FK_TripBooking_Unit REFERENCES dbo.AccountingUnit (Id),
  -- Phần tiền của chuyến phân về dòng này (cước + chi phí chia theo m³, cộng thành tiền tăng của chính dòng): nguồn của các báo cáo
  AllocatedAmount   DECIMAL(18,2) NOT NULL CONSTRAINT DF_TripBooking_Allocated DEFAULT 0
);
CREATE UNIQUE INDEX UX_TripBooking_Line ON dbo.TripBooking (BookingLineId);
CREATE INDEX IX_TripBooking_Trip ON dbo.TripBooking (TripId);

-- Chi phí của chuyến: nạp từ bảng giá (IsManual = 0) hoặc thêm tay (IsManual = 1)
CREATE TABLE dbo.TripCost (
  Id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TripCost PRIMARY KEY,
  TripId          INT NOT NULL CONSTRAINT FK_TripCost_Trip REFERENCES dbo.Trip (Id) ON DELETE CASCADE,
  [LineNo]        INT NOT NULL,
  FromLocationId  INT NOT NULL CONSTRAINT FK_TripCost_From REFERENCES dbo.Location (Id),
  ToLocationId    INT NOT NULL CONSTRAINT FK_TripCost_To REFERENCES dbo.Location (Id),
  StopLocationId  INT NULL CONSTRAINT FK_TripCost_Stop REFERENCES dbo.Location (Id),
  CostTypeId      INT NOT NULL CONSTRAINT FK_TripCost_Type REFERENCES dbo.CostType (Id),
  Price           DECIMAL(18,2) NOT NULL,
  PickupDate      DATE NULL,
  DropDate        DATE NULL,
  Amount          DECIMAL(18,2) NOT NULL,
  Note            NVARCHAR(500) NULL,
  IsManual        BIT NOT NULL CONSTRAINT DF_TripCost_IsManual DEFAULT 1,
  CONSTRAINT CK_TripCost_Values CHECK (Price >= 0 AND Amount >= 0)
);
CREATE INDEX IX_TripCost_Trip ON dbo.TripCost (TripId);
