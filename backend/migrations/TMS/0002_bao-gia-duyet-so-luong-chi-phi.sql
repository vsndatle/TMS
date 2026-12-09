-- Theo câu trả lời ngày 09/12/2026 (docs/CAU-HOI-XAC-NHAN.html, docs/NGHIEP-VU.md mục 6):
--   Q06, Q08: báo giá (RateCard) có bước duyệt; báo giá đã duyệt không sửa, đổi giá thì lập báo giá mới có ngày hiệu lực sau.
--             Nhiều báo giá được chồng hiệu lực: chuyến lấy báo giá đã duyệt có "hiệu lực từ" mới nhất tại Ngày lập.
--             "Đến ngày" không bắt buộc (trống: áp dụng đến khi có báo giá mới).
--   Q04:      chi phí phát sinh của chuyến có Số lượng: Thành tiền = Giá × Số lượng.

-- ========== Báo giá: trạng thái duyệt ==========
ALTER TABLE dbo.RateCard ADD
  -- 1 Nháp (sửa, xóa được; chuyến không dùng), 2 Đã duyệt (không sửa; chuyến dùng)
  Status      TINYINT NOT NULL CONSTRAINT DF_RateCard_Status DEFAULT 1 CONSTRAINT CK_RateCard_Status CHECK (Status IN (1, 2)),
  ApprovedBy  NVARCHAR(50) NULL,
  ApprovedAt  DATETIME2(3) NULL;
GO

-- Báo giá có từ trước khi có bước duyệt đang được chuyến dùng: coi như đã duyệt
UPDATE dbo.RateCard SET Status = 2, ApprovedBy = UpdatedBy, ApprovedAt = UpdatedAt;
GO

-- "Đến ngày" cho phép trống: bỏ chỉ mục, ràng buộc đang dùng cột rồi đổi kiểu
DROP INDEX IX_RateCard_Carrier ON dbo.RateCard;
ALTER TABLE dbo.RateCard DROP CONSTRAINT CK_RateCard_Range;
ALTER TABLE dbo.RateCard ALTER COLUMN ValidTo DATE NULL;
GO
ALTER TABLE dbo.RateCard ADD CONSTRAINT CK_RateCard_Range CHECK (ValidTo IS NULL OR ValidFrom <= ValidTo);
CREATE INDEX IX_RateCard_Carrier ON dbo.RateCard (CarrierId, Status, ValidFrom) INCLUDE (ValidTo);
GO

-- ========== Chuyến giữ báo giá đã dùng ==========
-- Báo giá đã duyệt không xóa được khi còn chuyến dùng (bỏ duyệt cũng bị chặn ở ứng dụng)
UPDATE t SET RateCardId = NULL
FROM dbo.Trip t
WHERE t.RateCardId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.RateCard c WHERE c.Id = t.RateCardId);
ALTER TABLE dbo.Trip ADD CONSTRAINT FK_Trip_RateCard FOREIGN KEY (RateCardId) REFERENCES dbo.RateCard (Id);
CREATE INDEX IX_Trip_RateCard ON dbo.Trip (RateCardId) WHERE RateCardId IS NOT NULL;
GO

-- ========== Chi phí chuyến: số lượng ==========
ALTER TABLE dbo.TripCost ADD
  Quantity DECIMAL(18,3) NOT NULL CONSTRAINT DF_TripCost_Quantity DEFAULT 1 CONSTRAINT CK_TripCost_Quantity CHECK (Quantity > 0);
GO
