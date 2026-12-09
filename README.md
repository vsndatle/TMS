# TMS – Quản lý booking vận chuyển (HQ5_VSN)

Ứng dụng web cho quy trình: người yêu cầu tạo **Yêu cầu book xe** → bộ phận điều phối ghép yêu cầu thành **Chuyến vận chuyển**, giá cước lấy từ **Tuyến và giá cước**, nhập chi phí phát sinh, giá dầu → **Báo cáo chi tiết yêu cầu book xe** và **Báo cáo vận chuyển** (chi phí theo đơn vị hạch toán × tháng, xuất Excel).

Căn cứ: `TMS_HQ5_VSN_v15.md` / `.html` (bản demo của BA), `[HQ5_VSN]  Tài liệu TMS (1).docx`, `Báo cáo vận chuyển.docx`, `Bao Cao Van Chuyen 2026 New (1).xlsm`. Quy tắc nghiệp vụ đã chốt khi viết code: [docs/NGHIEP-VU.md](docs/NGHIEP-VU.md).

## Công nghệ

Cùng bộ với MES để dùng chung cách vận hành:

- **Backend:** Node.js 22, NestJS 11, Kysely + `tedious` (SQL Server 2019/2022), JWT (access token 15 phút trong bộ nhớ + refresh token cookie httpOnly xoay vòng), argon2id, exceljs.
- **Frontend:** React 19, Vite, Mantine 9, TanStack Query, zustand.
- **Triển khai:** pm2 cluster, thư mục `releases/` + liên kết `current`, một lệnh `node deploy/deploy.cjs` (xem [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md); hướng dẫn từng bước có nút chép lệnh: [deploy/huong-dan.html](deploy/huong-dan.html)).

```
backend/
  migrations/TMS/*.sql           cấu trúc database theo thứ tự 0001, 0002... (chạy bằng npm run migrate)
  scripts/migrate.ts, seed.ts    migration, tài khoản admin, dữ liệu mẫu
  src/auth, users                đăng nhập, phiên, người dùng, vai trò
  src/catalog                    5 danh mục master data (một controller dùng chung)
  src/rate-card                  báo giá (tuyến, giá cước, chi phí cấu hình), duyệt, tra báo giá mới nhất
  src/booking                    yêu cầu book xe, dòng chờ xếp chuyến
  src/trip                       chuyến vận chuyển, công thức tiền (trip-calc.ts)
  src/report                     báo cáo + xuất Excel, số liệu trang chủ
frontend/src/pages               các màn hình
deploy/                          deploy.cjs, install-linux.sh, ecosystem.config.cjs
```

## Chạy trên máy dev

Cần Node.js ≥ 22 và SQL Server (Express được) đã bật xác thực SQL.

1. Tạo login cho dev (SSMS hoặc `sqlcmd -S .\SQLEXPRESS -E -C`), mật khẩu tự đặt:

   ```sql
   CREATE LOGIN tms_dev WITH PASSWORD = N'<mật khẩu>';
   ALTER SERVER ROLE dbcreator ADD MEMBER tms_dev;   -- để npm run migrate tự tạo database TMS_VSN
   ```

2. Cài thư viện, tạo file cấu hình:

   ```bash
   npm ci
   cp backend/.env.example backend/.env
   ```

   Sửa `backend/.env`: `DB_USER=tms_dev`, `DB_PASSWORD=...`; SQL Server Express đặt `DB_INSTANCE=SQLEXPRESS` (cần dịch vụ SQL Server Browser) hoặc bật TCP cổng 1433 rồi giữ `DB_PORT=1433`.

3. Tạo database, tài khoản admin, dữ liệu mẫu:

   ```bash
   npm run migrate
   ```

   Máy dev không đặt `ADMIN_PASSWORD` thì mật khẩu `admin` là `Admin@123` (có cảnh báo). Dữ liệu mẫu (máy dev mặc định bật) có thêm `dieuphoi` (điều phối), `yeucau`, `yeucau2` (người yêu cầu), cùng mật khẩu với `admin`.

4. Chạy:

   ```bash
   npm run dev:backend      # API http://localhost:8088/api/v1
   npm run dev:frontend     # giao diện http://localhost:5173 (proxy /api sang 8088)
   ```

   Hoặc chạy giống máy chủ, một cổng: `npm run demo` rồi mở http://localhost:8088.

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `npm run typecheck` | Kiểm kiểu backend + frontend |
| `npm run lint` | ESLint backend + frontend |
| `npm test` | Test công thức tiền, quy tắc chọn báo giá (Jest) + test script triển khai |
| `npm run build` | Build backend (`backend/dist`) + frontend (`frontend/dist`) |
| `npm run migrate` | Chạy migration mới, tạo admin khi chưa có, nạp dữ liệu mẫu khi bật và database trống |
| `npm run seed` | Nạp dữ liệu mẫu riêng (chỉ khi chưa có địa điểm nào) |
| `npm run deploy -- --root <thư mục>` | Triển khai lên máy chủ |

## Vai trò

| Vai trò | Được làm |
|---|---|
| Quản trị (`ADMIN`) | Mọi thứ, gồm Quản trị › Người dùng |
| Điều phối vận chuyển (`DISPATCHER`) | Danh mục, Tuyến và giá cước, mọi yêu cầu book xe, Chuyến vận chuyển, hai báo cáo |
| Người yêu cầu (`REQUESTER`) | Tạo, sửa, xóa yêu cầu book xe của mình; xem danh sách yêu cầu, Báo cáo chi tiết yêu cầu book xe |

Quyền kiểm ở API (guard toàn cục), menu chỉ ẩn bớt mục không dùng được.
