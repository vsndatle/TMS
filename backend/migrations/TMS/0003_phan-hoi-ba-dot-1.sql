-- Theo phản hồi BA đợt 1 (BA_ISSUE.txt, trả lời ngày 11/12/2026; docs/KE-HOACH-DIEU-CHINH-BA-01.md, docs/NGHIEP-VU.md mục 7):
--   1. Trạng thái yêu cầu book xe mới. Header: 1 Tạo mới, 2 Chờ xác nhận, 3 Xác nhận booking 1 phần,
--      4 Xác nhận booking toàn phần, 5 Hoàn thành 1 phần, 6 Hoàn thành, 7 Hủy booking.
--      Dòng chi tiết: 1 Tạo mới, 2 Chờ xác nhận, 3 Xác nhận booking, 4 Đã nhận hàng, 7 Hủy booking.
--      Dòng theo chuyến: chuyến Tạo mới → Chờ xác nhận; Đang booking → Xác nhận booking; Đã nhận hàng → Đã nhận hàng.
--   2. Dòng đang trong chuyến Tạo mới vẫn được chuyến khác lấy: một dòng nằm được trong nhiều chuyến,
--      nhưng chỉ một chuyến Đang booking / Đã nhận hàng (ứng dụng kiểm khi lưu chuyến).
--   3. Chi phí của báo giá theo tải trọng (trống: mọi tải trọng).
--   4. Công ty xuất hóa đơn của chuyến: danh mục map với BRAVO, giai đoạn đầu nhập tay.
-- Dữ liệu đang có được giữ và đổi sang trạng thái mới.

-- ========== 1. Trạng thái yêu cầu book xe ==========
ALTER TABLE dbo.BookingRequest DROP CONSTRAINT CK_BookingRequest_Status;
ALTER TABLE dbo.BookingRequestLine DROP CONSTRAINT CK_BookingRequestLine_Status;
GO

-- Dòng đang trong chuyến (trước bản này mỗi dòng chỉ thuộc một chuyến): trạng thái theo chuyến
UPDATE l SET Status = CASE t.Status WHEN 1 THEN 2 WHEN 2 THEN 3 ELSE 4 END
FROM dbo.BookingRequestLine l
JOIN dbo.TripBooking tb ON tb.BookingLineId = l.Id
JOIN dbo.Trip t ON t.Id = tb.TripId;

-- Dòng không thuộc chuyến nào: Hủy booking 5 → 7; Đang booking, Đã nhận hàng (không lẽ có) → Chờ xác nhận
UPDATE l SET Status = CASE l.Status WHEN 5 THEN 7 ELSE 2 END
FROM dbo.BookingRequestLine l
WHERE l.Status IN (3, 4, 5)
  AND NOT EXISTS (SELECT 1 FROM dbo.TripBooking tb WHERE tb.BookingLineId = l.Id);
GO

UPDATE dbo.BookingRequest SET Status = 7 WHERE Status = 5;

-- Header tính lại từ các dòng (bỏ dòng hủy), cùng quy tắc với bookingHeaderStatus() trong backend/src/booking/booking-status.ts.
-- b.Status ở đây vẫn là mã cũ: 3 Đang booking, 4 Đã nhận hàng không còn dòng nào trong chuyến thì về Chờ xác nhận.
UPDATE b SET Status = CASE
    WHEN s.Active > 0 AND s.Received = s.Active THEN 6
    WHEN s.Received > 0 THEN 5
    WHEN s.Active > 0 AND s.Confirmed = s.Active THEN 4
    WHEN s.Confirmed > 0 THEN 3
    WHEN b.Status IN (3, 4) THEN 2
    ELSE b.Status
  END
FROM dbo.BookingRequest b
CROSS APPLY (
  SELECT
    ISNULL(SUM(CASE WHEN l.Status <> 7 THEN 1 ELSE 0 END), 0) AS Active,
    ISNULL(SUM(CASE WHEN l.Status = 4 THEN 1 ELSE 0 END), 0) AS Received,
    ISNULL(SUM(CASE WHEN l.Status = 3 THEN 1 ELSE 0 END), 0) AS Confirmed
  FROM dbo.BookingRequestLine l
  WHERE l.BookingRequestId = b.Id
) s
WHERE b.Status <> 7;
GO

ALTER TABLE dbo.BookingRequest ADD CONSTRAINT CK_BookingRequest_Status CHECK (Status BETWEEN 1 AND 7);
ALTER TABLE dbo.BookingRequestLine ADD CONSTRAINT CK_BookingRequestLine_Status CHECK (Status IN (1, 2, 3, 4, 7));
GO

-- ========== 2. Một dòng nằm được trong nhiều chuyến Tạo mới ==========
DROP INDEX UX_TripBooking_Line ON dbo.TripBooking;
CREATE UNIQUE INDEX UX_TripBooking_TripLine ON dbo.TripBooking (TripId, BookingLineId);
CREATE INDEX IX_TripBooking_Line ON dbo.TripBooking (BookingLineId) INCLUDE (TripId);
GO

-- ========== 3. Chi phí báo giá theo tải trọng ==========
ALTER TABLE dbo.RateCardCost ADD Capacity NVARCHAR(50) NULL;
GO

-- ========== 4. Công ty xuất hóa đơn ==========
CREATE TABLE dbo.InvoiceCompany (
  Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_InvoiceCompany PRIMARY KEY,
  -- Mã theo BRAVO
  Code       NVARCHAR(30)  NOT NULL,
  Name       NVARCHAR(200) NOT NULL,
  TaxCode    NVARCHAR(30)  NULL,
  IsActive   BIT NOT NULL CONSTRAINT DF_InvoiceCompany_IsActive DEFAULT 1,
  Source     VARCHAR(10) NOT NULL CONSTRAINT DF_InvoiceCompany_Source DEFAULT 'MANUAL',
  CreatedBy  NVARCHAR(50) NULL,
  CreatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_InvoiceCompany_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedBy  NVARCHAR(50) NULL,
  UpdatedAt  DATETIME2(3) NOT NULL CONSTRAINT DF_InvoiceCompany_UpdatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_InvoiceCompany_Code ON dbo.InvoiceCompany (Code);

ALTER TABLE dbo.Trip ADD InvoiceCompanyId INT NULL CONSTRAINT FK_Trip_InvoiceCompany REFERENCES dbo.InvoiceCompany (Id);
GO
