# Kế hoạch điều chỉnh theo phản hồi BA, đợt 1

Nguồn: `BA_ISSUE.txt`, phản hồi của BA sau khi dùng thử bản trên máy chủ 10.0.0.136 (11/12/2026). Mỗi mục ghi hiện trạng, việc phải làm, chỗ còn cần BA chốt. Ước lượng tính bằng ngày công của một người, chỉ để xếp lịch.

## Hiện trạng (11/12/2026)

- Người dùng đã trả lời C1–C10 (ghi ngay dưới từng câu ở cuối tài liệu).
- **Bản 1 và bản 2 đã làm xong trong code**, gộp thành một lần triển khai vì cùng có migration `0003_phan-hoi-ba-dot-1.sql`. Đã qua typecheck, lint, test Jest, build frontend; migration chạy thử trên SQL Server trong giao dịch rồi hủy, dữ liệu mẫu đổi đúng trạng thái. **Chưa chạy thử backend với database thật.**
- **Bản 3 (đồng bộ BRAVO) chưa làm**: người dùng tự xây phần lấy dữ liệu (C8).
- Quy tắc nghiệp vụ sau khi làm ghi ở `docs/NGHIEP-VU.md` (đánh dấu "BA đợt 1", mục 7).

## Tóm tắt

| # | Phản hồi | Hiện trạng | Việc phải làm | Cần chốt | Ước lượng |
|---|---|---|---|---|---|
| 1.1 | Ưu tiên: header đổ xuống dòng, dòng chọn lại được | Chỉ dòng **mới thêm** lấy theo header; đổi ưu tiên header thì các dòng đã có không đổi | Đổi header thì dòng đang theo giá trị header cũ (hoặc trống) đổi theo; dòng đã chọn khác giữ nguyên | Không | 0,5 |
| 1.2 | Trạng thái yêu cầu mới: Tạo mới → Chờ xác nhận → Xác nhận booking 1 phần / toàn phần → Hoàn thành 1 phần / Hoàn thành | 5 trạng thái: Tạo mới, Chờ xác nhận, Đang booking, Đã nhận hàng, Hủy | Bộ trạng thái mới cho header và dòng, quy tắc tính header, migration đổi dữ liệu | Có (C1–C4) | 2–3 |
| 1.3 | Bộ lọc: "từ ngày" và "đến ngày" bị tách hai dòng | Hai ô ngày riêng trong một hàng tự xuống dòng | Gộp mỗi cặp từ–đến thành một cụm không tách, ở mọi màn có khoảng ngày | Không | 0,5 |
| 2.1 | Chuyến: chọn nhà cung cấp (từ báo giá) → nơi đi, nơi đến → tải trọng → giá cước | Nơi đi, nơi đến lấy từ các dòng yêu cầu; nhà cung cấp lọc theo tuyến đó | Đảo luồng: tuyến của chuyến chọn từ báo giá của nhà cung cấp | Có (C5) | 1,5–2 |
| 2.2 | Lấy dữ liệu: không ràng buộc nơi đi, nơi đến; lấy dòng đang Chờ xác nhận | Chỉ cho ghép dòng cùng tuyến (cả màn hình lẫn máy chủ) | Bỏ ràng buộc cùng tuyến; dòng trong chuyến Tạo mới khác vẫn lấy được (C2) | Có (C2) | 0,5 |
| 2.3 | Chi phí theo nhà cung cấp + nơi đi, nơi đến + "trọng lượng" | Chi phí cấu hình theo báo giá + chặng, **chưa** theo tải trọng | Thêm cột Tải trọng (không bắt buộc) cho chi phí trong báo giá; lấy chi phí theo tải trọng đã chọn | Có (C6) | 1 |
| 2.4 | Thêm "Công ty xuất hóa đơn" | Chưa có | Thêm trường ở chuyến; hiện ở danh sách, báo cáo nếu cần | Có (C7) | 0,5–1 |
| 2.5 | Ẩn nút Tính toán | Nút chỉ báo lại tổng tiền (tiền đã tự tính khi sửa) | Bỏ nút | Không | ~0 |
| 3 | Khách hàng, đơn vị hạch toán, nhà cung cấp lấy từ BRAVO | Nhập tay; khách hàng và đơn vị hạch toán đã có cột `Source` chờ giá trị `BRAVO`, nhà cung cấp chưa có | Đồng bộ từ database trung gian BRAVO như MES; ba danh mục chỉ xem | Có (C8–C10) | 3–4, sau khi IT có view |

Tổng khoảng 10–13 ngày công, chưa tính thời gian chờ BA, IT trả lời.

## Thứ tự phát hành đề xuất

1. **Bản 1: sửa nhỏ, không đổi database** (1.1, 1.3, 2.5). Làm ngay, khoảng 1 ngày. Không có migration nên khi triển khai web không dừng.
2. **Bản 2: trạng thái mới + luồng chuyến mới** (1.2, 2.1–2.4), migration `0003`. Gộp một bản vì cùng sửa phần xếp chuyến và trạng thái dòng; làm sau khi BA chốt C1–C7. Có migration nên khi triển khai phải sao lưu, web dừng ít giây.
3. **Bản 3: đồng bộ BRAVO** (3), migration `0004`. Phụ thuộc IT cung cấp view và tài khoản đọc. Làm song song phần chuẩn bị với bản 2.

## Chi tiết

### 1.1 Mức độ ưu tiên

- Màn Yêu cầu book xe: đổi ưu tiên ở header thì các dòng đang có ưu tiên bằng giá trị header cũ, hoặc đang trống, đổi theo. Dòng đã chọn khác giữ nguyên. Đây là cùng cách đang làm với ngày nhận, ngày hạ ở màn Chuyến.
- Dòng mới thêm lấy ưu tiên của header. Hiện dòng mới lấy theo dòng phía trên.

### 1.2 Trạng thái yêu cầu book xe

**Trạng thái dòng chi tiết** (hệ thống cập nhật theo chuyến):

| Trạng thái dòng | Khi nào |
|---|---|
| Tạo mới, Chờ xác nhận | Theo header lúc người yêu cầu lưu, như hiện nay |
| Xác nhận booking | Chuyến chứa dòng chuyển sang **Đang booking** |
| Đã nhận hàng | Chuyến chứa dòng chuyển sang **Đã nhận hàng** |
| Chờ xác nhận (trở lại) | Dòng bị gỡ khỏi chuyến, chuyến bị xóa, hoặc chuyến lùi về Tạo mới |

Khác hiện nay: chuyến ở **Tạo mới** thì dòng vẫn là *Chờ xác nhận*, không còn chuyển ngay sang Đang booking. Theo C2, dòng đó vẫn hiện ở *Lấy dữ liệu* của chuyến khác: một dòng nằm được trong nhiều chuyến Tạo mới, nhưng chỉ một chuyến được chuyển sang Đang booking với dòng đó (chuyến sau báo lỗi `LINE_TAKEN`).

**Trạng thái header** (tính lại từ các dòng mỗi khi chuyến đổi; bỏ dòng hủy). Xét theo thứ tự, gặp điều kiện đầu tiên thì dừng:

1. Mọi dòng *Đã nhận hàng* → **Hoàn thành**
2. Có dòng *Đã nhận hàng*, còn dòng khác → **Hoàn thành 1 phần**
3. Mọi dòng *Xác nhận booking* → **Xác nhận booking toàn phần**
4. Có dòng *Xác nhận booking*, còn dòng *Chờ xác nhận* → **Xác nhận booking 1 phần**
5. Không dòng nào qua bước xác nhận → giữ trạng thái người dùng chọn (*Tạo mới*, *Chờ xác nhận*)

Việc phải làm:

- Backend: bộ mã trạng thái mới; tách phần tính trạng thái header thành hàm thuần, có test cho từng trường hợp; sửa chỗ xếp, gỡ chuyến, xóa chuyến, đổi trạng thái chuyến.
- Migration `0003`: đổi ràng buộc CHECK của `BookingRequest.Status`, `BookingRequestLine.Status`; chuyển dữ liệu đang có (dòng *Đang booking* → *Xác nhận booking* nếu chuyến đang ở Đang booking, → *Chờ xác nhận* nếu chuyến ở Tạo mới); tính lại header.
- Màn hình: badge, bộ lọc trạng thái ở Danh sách yêu cầu; trạng thái người dùng được chọn ở màn sửa yêu cầu; trang chủ (số liệu theo trạng thái); Báo cáo chi tiết yêu cầu book xe (bộ lọc, cột, Excel).
- Tài liệu: `docs/NGHIEP-VU.md` mục 3, 4.

### 1.3 Bộ lọc khoảng ngày

Gộp "từ" và "đến" thành một cụm luôn nằm cùng dòng. Áp dụng ở: Danh sách yêu cầu book xe, Chuyến vận chuyển, Báo cáo chi tiết yêu cầu book xe, Báo cáo vận chuyển, cửa sổ Lấy dữ liệu (hai cặp ngày).

### 2.1 Luồng chọn giá của chuyến

1. **Nhà cung cấp**: chỉ những nhà cung cấp có báo giá đã duyệt còn hiệu lực tại Ngày lập.
2. **Nơi đi, Nơi đến**: các tuyến trong báo giá của nhà cung cấp đó. Chọn nơi đi thì danh sách nơi đến chỉ còn các điểm có tuyến từ nơi đi.
3. **Tải trọng**: các tải trọng của tuyến; chọn xong thì ra số km, giá cước và chi phí (mục 2.3).

- Nơi đi, nơi đến của chuyến lấy từ lựa chọn này, không lấy từ các dòng yêu cầu nữa. Máy chủ nhận thêm nơi đi, nơi đến trong dữ liệu lưu chuyến.
- Giữ cơ chế đã chốt ở Q06: chuyến lưu giá, chỉ lấy lại khi bấm *Lấy báo giá* hoặc đổi nhà cung cấp, tuyến, tải trọng.
- Đổi nhà cung cấp thì giữ nơi đi, nơi đến (để so giá các nhà cung cấp cùng tuyến), xóa tải trọng và giá đã chọn. Khi làm đã đổi từ "xóa cả tuyến" sang cách này.

### 2.2 Lấy dữ liệu

- Hiện các dòng *Chờ xác nhận*, mọi tuyến, kể cả dòng đang nằm trong chuyến Tạo mới khác (cột *Đang trong chuyến nháp*, C2). Nơi đi, nơi đến còn là bộ lọc tùy chọn, không khóa theo tuyến của chuyến.
- Bỏ kiểm "chỉ ghép các yêu cầu cùng nơi đi và nơi đến" ở máy chủ.
- Báo cáo chi tiết yêu cầu book xe: mỗi dòng vẫn hiện nơi đi, nơi đến của **dòng**; không thêm cột tuyến của chuyến (C5). Dòng nằm trong nhiều chuyến lấy chuyến đang giữ dòng, chưa có thì chuyến Tạo mới lập sau cùng.

### 2.3 Chi phí theo tải trọng

- Báo giá, phần Chi phí: thêm cột **Tải trọng**, không bắt buộc (trống = áp dụng mọi tải trọng). Migration thêm cột `RateCardCost.Capacity`, dữ liệu cũ để trống.
- Chuyến: chọn tải trọng thì nạp chi phí của báo giá theo nhà cung cấp + chặng + (tải trọng đó hoặc chi phí không ghi tải trọng).

### 2.4 Công ty xuất hóa đơn

Theo C7: danh mục mới *Công ty xuất hóa đơn* (bảng `InvoiceCompany`: mã theo BRAVO, tên, mã số thuế, cột `Source`), nhập tay theo danh sách người dùng cung cấp. Header chuyến có ô chọn, không bắt buộc; danh sách chuyến thêm cột Công ty xuất hóa đơn và Số hóa đơn; không lên báo cáo.

### 2.5 Nút Tính toán

Bỏ nút. Tổng tiền vẫn tự tính lại ngay khi sửa giá, chi phí, giá dầu; máy chủ tính lại khi lưu. Sửa luôn phần hướng dẫn quy trình ở trang chủ (đang nhắc "bấm Tính toán", "ghép các yêu cầu cùng tuyến"; bản 2 sửa tiếp phần trạng thái).

### 3. Đồng bộ danh mục từ BRAVO

**Hoãn**: người dùng tự xây phần lấy dữ liệu (C8). Sau khi đồng bộ, danh mục không sửa tay (C9). Phần dưới là cách làm đã đề xuất, để tham khảo.

Cách làm giống MES: đọc view **chỉ đọc** trong database trung gian của BRAVO qua kết nối riêng (`DB_TRUNGGIAN_HOST`, `_NAME`, `_USER`, `_PASSWORD` trong `shared/.env`), không dùng linked server.

- MES đã đọc khách hàng từ view `vDM_KHACHHANG` (mã `MaKhachHang_Bravo`, tên `TenTat_OSM`, cờ `NgungSuDung_KD`) và chi nhánh từ `vDM_CHINHANH`. Nhà cung cấp vận chuyển và đơn vị hạch toán **chưa có view**: IT tạo thêm (C8).
- Migration `0004`: thêm cột `Source` cho `Carrier` (khách hàng, đơn vị hạch toán đã có). Bỏ ràng buộc tên nhà cung cấp không trùng (`UX_Carrier_Name`) nếu trên BRAVO có tên trùng; mã vẫn không trùng.
- Đồng bộ: thêm hoặc cập nhật theo mã BRAVO, ghi `Source = 'BRAVO'`. BRAVO ngừng dùng hoặc mất khỏi view thì chuyển *Không sử dụng*, không xóa: chứng từ cũ vẫn hiện tên. Chạy tự động định kỳ, có nút *Đồng bộ ngay* và thời điểm đồng bộ gần nhất cho Quản trị.
- Ba danh mục chuyển sang chỉ xem (không thêm, sửa, xóa tay), trừ khi BA muốn giữ nhập tay (C9).
- Dữ liệu đang có: ghép với BRAVO theo mã số thuế hoặc tên, hoặc làm lại database chạy thử (C10).
- Cập nhật `install-linux.sh`, `deploy/huong-dan.html` mục 3 (các dòng `DB_TRUNGGIAN_...`), `docs/TRIEN-KHAI.md`.

## Câu hỏi đã chốt

**Trạng thái yêu cầu (bản 2)**

- **C1.** Còn trạng thái **Hủy booking** không (cả header lẫn dòng)? Phản hồi không nhắc tới.
  - **Trả lời:** còn trạng thái Hủy.
- **C2.** Dòng đã xếp vào chuyến đang **Tạo mới** vẫn mang trạng thái *Chờ xác nhận*, nhưng không cho chuyến khác lấy nữa: đúng ý BA không?
  - **Trả lời:** chuyến khác vẫn lấy bình thường. Đã làm: một dòng nằm được trong nhiều chuyến Tạo mới, chỉ một chuyến xác nhận.
- **C3.** Yêu cầu có dòng *Đã nhận hàng* và dòng còn *Chờ xác nhận* (chưa vào chuyến nào): header là **Hoàn thành 1 phần** (theo thứ tự ở mục 1.2)?
  - **Trả lời:** đồng ý.
- **C4.** Chuyến lùi trạng thái (Đã nhận hàng → Đang booking) thì dòng và header lùi theo, như hiện nay?
  - **Trả lời:** lùi theo.

**Chuyến vận chuyển (bản 2)**

- **C5.** Bỏ ràng buộc tuyến thì một chuyến được chở các dòng có nơi đi, nơi đến khác tuyến của chuyến (ví dụ ghép hàng dọc đường). Có cần cảnh báo khi khác tuyến, và báo cáo chi tiết có cần thêm cột tuyến của chuyến không?
  - **Trả lời:** không cần cả hai.
- **C6.** "Trọng lượng" ở mục chi phí là **Tải trọng** (5T, 8T...) của báo giá, đúng không?
  - **Trả lời:** đúng.
- **C7.** Công ty xuất hóa đơn chọn từ danh mục nào (đơn vị hạch toán, danh sách công ty hoặc chi nhánh trên BRAVO, hay nhập tay)? Bắt buộc không? Có lên báo cáo, file Excel không?
  - **Trả lời:** người dùng cung cấp danh sách, map với thông tin trên BRAVO. Bắt buộc và báo cáo không được nói tới: đang để không bắt buộc, không lên báo cáo.

**Đồng bộ BRAVO (bản 3), hỏi IT và BA**

- **C8.** Tên view và cột cho **nhà cung cấp vận chuyển** và **đơn vị hạch toán**. Khách hàng dùng `vDM_KHACHHANG` như MES được không? Nhà cung cấp lấy toàn bộ hay chỉ nhóm nhà vận chuyển?
  - **Trả lời:** người dùng tự xây phần lấy dữ liệu đồng bộ sau.
- **C9.** Sau khi đồng bộ còn cho thêm tay không (ví dụ nhà xe mới chưa kịp tạo trên BRAVO)?
  - **Trả lời:** không; muốn chỉnh gì thì phải lấy từ BRAVO.
- **C10.** Dữ liệu BA đang chạy thử trên máy chủ: giữ (ghép với BRAVO) hay làm lại database trước bản 3?
  - **Trả lời:** giữ lại. Migration `0003` đổi trạng thái dữ liệu cũ theo quy tắc mới.

## Kiểm thử

- Mỗi bản: typecheck, lint, test Jest (thêm test cho quy tắc trạng thái header và cho chọn chi phí theo tải trọng); chạy thử migration trên SQL Server trong giao dịch rồi hủy.
- Bản 2 đổi nhiều luồng dữ liệu nên cần chạy thử với database thật trước khi đưa BA: tạo login `tms_dev` trên máy dev (README, mục Chạy trên máy dev), hoặc thử trên máy chủ với dữ liệu mẫu rồi mới đưa BA.
- Sau mỗi bản: cập nhật `docs/NGHIEP-VU.md`; gửi BA danh sách thay đổi để kiểm lại đúng các mục trong `BA_ISSUE.txt`.
