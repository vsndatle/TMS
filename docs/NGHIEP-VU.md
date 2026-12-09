# Quy tắc nghiệp vụ đã chốt khi viết code

Căn cứ: bản demo `TMS_HQ5_VSN_v15` (Blueprint), `[HQ5_VSN]  Tài liệu TMS (1).docx`, `Báo cáo vận chuyển.docx`, file Excel `Bao Cao Van Chuyen 2026 New (1).xlsm`. Mục nào tài liệu chưa nói rõ thì ghi **[Giả định]**. Ngày 09/12/2026 BA đã trả lời đủ 31 câu hỏi xác nhận: các giả định không bị đổi thì giữ nguyên; mục đổi theo câu trả lời ghi **(đã chốt Qnn)**. Danh sách ở mục 6.

## 1. Danh mục master data

| Danh mục | Mã | Ghi chú |
|---|---|---|
| Khách hàng | Nhập tay | Danh mục BRAVO; giai đoạn đầu nhập tay, cột *Nguồn* = Nhập tay (`MANUAL`; dữ liệu đồng bộ sau này là `BRAVO`) |
| Địa điểm | Tự sinh `DD0001` | Tên không trùng |
| Loại chi phí | Tự sinh `CP0001` | Tên không trùng |
| Nhà vận chuyển | Tự sinh `NCC0001` | Có mã số thuế (không bắt buộc). Tên không trùng |
| Đơn vị hạch toán | Nhập tay | **[Bổ sung]** Blueprint ghi "Cty hạch toán chi phí nội bộ: lấy từ danh mục đơn vị hạch toán trên BRAVO" nhưng chưa có màn danh mục; thêm màn nhập tay để chạy được trước khi đồng bộ |

- Trạng thái *Còn sử dụng / Không sử dụng*: mục ngừng dùng không chọn được cho chứng từ mới, chứng từ cũ vẫn hiện tên.
- Xóa chỉ được khi chưa chứng từ nào dùng (database chặn bằng khóa ngoại, báo "đang được sử dụng").

## 2. Tuyến và giá cước (báo giá)

- Một **báo giá** = nhà cung cấp + hiệu lực từ ngày (đến ngày: không bắt buộc), gồm nhiều **tuyến** (nơi đi, nơi đến, số km, tải trọng, giá cước) và **chi phí** (địa điểm đi, đến, dừng, loại chi phí, giá).
- Màn danh sách hiện từng tuyến kèm trạng thái báo giá; bấm dòng mở cả báo giá. Lọc được theo nhà cung cấp, tuyến, tải trọng, ngày hiệu lực, trạng thái.
- **Duyệt báo giá** (đã chốt Q06): báo giá có hai trạng thái *Nháp* và *Đã duyệt*.
  - *Nháp*: sửa, xóa được; chuyến không dùng. Lưu bằng nút *Lưu nháp* hoặc *Lưu và duyệt*.
  - *Đã duyệt*: không sửa, không xóa, chỉ xem. *Bỏ duyệt* (về Nháp) chỉ được khi chưa chuyến nào dùng báo giá.
  - Người duyệt: điều phối, quản trị. **[Giả định]**: câu trả lời không nói ai duyệt; đây là hai vai trò đang quản lý báo giá.
  - Báo giá có sẵn trước khi nâng cấp (migration `0002`) được coi là đã duyệt.
- **Đổi giá:** báo giá đã duyệt giữ nguyên. Bấm *Sao chép thành báo giá mới* (tạo Nháp, "hiệu lực từ" gợi ý là hôm nay), sửa giá rồi duyệt. Khi duyệt, "hiệu lực từ" phải **sau** "hiệu lực từ" của mọi báo giá đã duyệt khác cùng nhà cung cấp có trùng tuyến + tải trọng; sai thì báo `RATE_NOT_NEWER`.
- **Cho chồng hiệu lực** (đã chốt Q08): không phải sửa "đến ngày" của báo giá cũ. Tại một ngày, mỗi tuyến + tải trọng lấy báo giá đã duyệt có **"hiệu lực từ" mới nhất** còn hiệu lực ("hiệu lực từ" ≤ ngày; "đến ngày" trống hoặc ≥ ngày). "Đến ngày" chỉ cần khi muốn ngừng hẳn một giá.
- Trong một báo giá, cùng tuyến có thể có nhiều tải trọng (5T, 8T...): lập chuyến thì chọn tải trọng. Demo tự lấy khi chỉ có một giá, báo lỗi khi có nhiều; bản này cho chọn trong danh sách (chỉ có một tải trọng thì tự chọn).
- *Địa điểm dừng* của chi phí **không bắt buộc** (Blueprint ghi bắt buộc nhưng nhiều chi phí như phí cầu đường không gắn điểm dừng). *Giá* chi phí không bắt buộc (trống = 0, nhập ở chuyến).

## 3. Yêu cầu book xe

- Mã `YC<yyyyMM>-<số thứ tự 3 chữ số>`, ví dụ `YC202612-001`, đánh số lại mỗi tháng theo *Ngày yêu cầu*.
- Người yêu cầu lấy theo tài khoản đăng nhập; SĐT mặc định lấy từ tài khoản.
- Người dùng chọn được trạng thái **1 Tạo mới, 2 Chờ xác nhận book xe, 5 Hủy booking**. **3 Đang booking, 4 Đã nhận hàng** do hệ thống cập nhật theo chuyến. Nút *Gửi điều phối* = lưu + chuyển trạng thái 2.
- Trạng thái dòng chi tiết giao nhận theo trạng thái header khi người dùng lưu; khi dòng vào chuyến thì theo chuyến (mục 4).
- Mức độ ưu tiên dòng mặc định theo header, cho chọn lại.
- **Khóa khi đã xếp chuyến:** yêu cầu có ít nhất một dòng nằm trong chuyến thì không sửa chi tiết giao nhận, không đổi trạng thái, không xóa; chỉ sửa ưu tiên, SĐT, ghi chú. Muốn sửa thì điều phối gỡ dòng khỏi chuyến trước.
- Người yêu cầu chỉ sửa, xóa yêu cầu của mình; điều phối, quản trị sửa được mọi yêu cầu.

## 4. Chuyến vận chuyển

- Mã `VC<yyyyMM>-<số>`, đánh số theo *Ngày lập*. Ngày lập mặc định hôm nay, cho sửa; **báo giá lấy theo Ngày lập**: báo giá đã duyệt mới nhất tại ngày đó (mục 2).
- **Lấy dữ liệu:** chọn các dòng giao nhận đang *Chờ xác nhận book xe* và chưa thuộc chuyến nào. **Một chuyến chỉ ghép các dòng cùng nơi đi, nơi đến** (nơi đi, nơi đến của chuyến lấy từ các dòng này).
- Chọn nhà cung cấp (danh sách chỉ gồm nhà cung cấp có báo giá đã duyệt cho tuyến) → hệ thống lấy báo giá → chọn tải trọng → giá cước, số km lấy từ báo giá; chi phí cấu hình trong báo giá cho đúng chặng được tự điền (cột *Nguồn* = Báo giá), người dùng thêm chi phí *Nhập tay*.
- Ngày nhận hàng, ngày hạ hàng của từng dòng lấy theo header, cho sửa; đổi ngày ở header thì dòng nào đang theo ngày cũ đổi theo.
- **Giá chuyến chỉ đổi khi bấm *Lấy báo giá*** (đã chốt Q06):
  - Chuyến lưu báo giá đã dùng (`Trip.RateCardId`) và bản chụp tải trọng, số km, giá cước. Mở chuyến cũ ra sửa rồi lưu vẫn giữ giá đã lưu, kể cả khi đã có báo giá mới hay đổi Ngày lập (màn hình nhắc bấm *Lấy báo giá* nếu muốn áp giá theo ngày mới).
  - Nút *Lấy báo giá* lấy báo giá đã duyệt mới nhất tại Ngày lập cho tải trọng đang chọn, nạp lại giá cước, số km và chi phí theo báo giá (giữ số lượng, ngày, ghi chú đã nhập của dòng cùng loại, cùng chặng; giữ chi phí nhập tay). Đổi nhà cung cấp hoặc tải trọng cũng là lấy báo giá mới.
  - Lưu: máy chủ giữ giá đã lưu khi báo giá, nhà cung cấp, tuyến, tải trọng không đổi; còn lại báo giá gửi lên phải đúng là báo giá mới nhất tại Ngày lập, nếu không báo `RATE_CHANGED` ("bấm Lấy báo giá rồi lưu lại").
  - Nút *Tính toán* chỉ tính lại tiền, không lấy lại báo giá. Tiền luôn do máy chủ tính lại khi lưu; màn hình chỉ xem trước.
- Trạng thái dòng yêu cầu theo chuyến: chuyến *Tạo mới* hoặc *Đang booking* → dòng **3 Đang booking**; chuyến *Đã nhận hàng* → dòng **4 Đã nhận hàng**. Gỡ dòng khỏi chuyến hoặc xóa chuyến → dòng về **2 Chờ xác nhận book xe**.
- Trạng thái header yêu cầu tính lại từ các dòng (bỏ dòng đã hủy): mọi dòng *Đã nhận hàng* → *Đã nhận hàng*; còn ít nhất một dòng trong chuyến → *Đang booking* (ví dụ một dòng đã nhận hàng, một dòng còn chờ xếp chuyến); không còn dòng nào trong chuyến → về *Chờ xác nhận book xe*.

### Công thức tiền

Theo Blueprint mục Chuyến vận chuyển:

```
Định mức báo giá theo tuyến   = Số lít tiêu hao × Dầu báo giá
% biên độ tăng                = (Giá dầu theo ngày − Dầu báo giá) / Dầu báo giá
Thành tiền tăng cộng vào cước = Định mức báo giá theo tuyến × % biên độ tăng
Thành tiền chi phí            = Giá × Số lượng (mỗi dòng chi phí)
Tổng tiền                     = Giá cước + Σ thành tiền chi phí + Σ thành tiền tăng cộng vào cước
```

- Số lượng chi phí (đã chốt Q04): mặc định 1, phải lớn hơn 0, tối đa 3 chữ số thập phân. Chi phí đã lưu trước khi nâng cấp có số lượng 1.

- Chưa nhập giá dầu theo ngày (hoặc dầu báo giá = 0) thì % biên độ tăng = 0, không coi là giảm 100%.
- Giá dầu giảm thì % biên độ âm, thành tiền tăng âm (cước giảm theo). **[Giả định]**: tài liệu không nói chặn ở 0.
- Tiền làm tròn 2 chữ số thập phân.

### Phân bổ chi phí về từng dòng (cho Báo cáo vận chuyển)

```
Chi phí phân bổ của dòng = (Giá cước + Σ chi phí) × m³ của dòng / Σ m³ của chuyến + Thành tiền tăng của chính dòng
```

- Cách chia theo m³ lấy theo file Excel đang dùng (sheet *MTV TD*): ví dụ chuyến 5.000.000 đ chở hai lô 31,5 m³ và 12,6 m³ → 3.571.428,57 đ và 1.428.571,43 đ (có trong test `backend/test/trip-calc.spec.ts`).
- Chuyến không có m³ thì chia theo kg; không có cả kg thì chia đều.
- Dòng cuối nhận phần lẻ do làm tròn, để tổng phân bổ luôn bằng tổng tiền chuyến.

## 5. Báo cáo

**Báo cáo chi tiết yêu cầu book xe:** mỗi dòng chi tiết giao nhận một dòng báo cáo, kèm thông tin chuyến nếu đã xếp (nhà cung cấp, mã chuyến, tài xế, biển số, tải trọng, số km), đơn vị hạch toán và *Thành tiền* = chi phí đã phân bổ về dòng. Lọc theo ngày yêu cầu, ngày xong hàng, ngày mong muốn hàng về, nhà cung cấp, trạng thái, người yêu cầu, khách hàng, nơi đi, nơi đến, SĐT tài xế, biển số. Xuất Excel theo đúng bộ lọc.

**Báo cáo vận chuyển** (chỉ điều phối, quản trị): bảng *Đơn vị hạch toán × Tháng*, mỗi tháng hai cột *Số chuyến/lô* và *Chi phí*, cột tổng cộng, dòng tổng cộng.

- Tháng tính theo **Ngày lập** của chuyến. Mặc định cả năm hiện tại, tối đa 24 tháng.
- *Số chuyến/lô* của đơn vị = số chuyến có ít nhất một dòng của đơn vị. Dòng *Tổng cộng* đếm mỗi chuyến một lần (chuyến chở hàng của hai đơn vị không bị đếm hai lần).
- *Chi phí* = tổng chi phí phân bổ của các dòng thuộc đơn vị.
- Dòng chưa chọn đơn vị hạch toán gom vào *Chưa xác định*.
- Chỉ tính chuyến **Đang booking** và **Đã nhận hàng** (đã chốt Q20); chuyến *Tạo mới* chưa tính.

## 6. Câu hỏi xác nhận đã chốt (09/12/2026)

BA trả lời đủ 31 câu trong [CAU-HOI-XAC-NHAN.html](CAU-HOI-XAC-NHAN.html).

**Đổi hoặc làm thêm:**

| Câu | Nội dung | Đã làm |
|---|---|---|
| Q04 | Thành tiền chi phí = Giá × Số lượng | Thêm cột Số lượng ở chi phí của chuyến (mục 4) |
| Q06 | Báo giá đã duyệt giữ nguyên; đổi giá thì duyệt báo giá mới có hiệu lực sau báo giá cũ. Chuyến lấy báo giá mới nhất theo ngày lập, lưu lại, chỉ lấy lại giá khi bấm *Lấy báo giá* | Luồng Nháp → Duyệt (mục 2), nút *Lấy báo giá* và giữ giá đã lưu (mục 4) |
| Q08 | Cho chồng hiệu lực; báo giá có "hiệu lực từ" mới hơn được ưu tiên | Bỏ kiểm `RATE_OVERLAP`, "đến ngày" không bắt buộc (mục 2) |
| Q20 | Báo cáo vận chuyển chỉ tính chuyến Đang booking, Đã nhận hàng | Mục 5 |
| Q30 | Máy chủ Linux `10.0.0.136`, cổng `8088` | Cổng mặc định đổi thành 8088; xem [TRIEN-KHAI.md](TRIEN-KHAI.md) |
| Q31 | Claude chạy `git init` và commit lần đầu; người dùng tự tạo repo và push | Đã khởi tạo kho git nhánh `main` |

**Giữ như hiện tại:** Q01–Q03, Q05, Q07, Q09–Q19, Q21–Q29. Ví dụ: phân bổ theo m³ (Q01), giá dầu giảm thì trừ vào cước (Q03), báo giá lấy theo Ngày lập (Q07), người yêu cầu xem được yêu cầu của người khác (Q11), hủy yêu cầu đã xếp chuyến phải gỡ khỏi chuyến trước (Q12), đồng bộ BRAVO để giai đoạn sau (Q25).
