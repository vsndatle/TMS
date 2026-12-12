# Triển khai TMS lên máy chủ

TMS triển khai giống MES: **một lệnh** `node deploy/deploy.cjs --root <thư mục triển khai>` tự lấy code mới (git), cài thư viện, build, kiểm database, chạy migration rồi chuyển bản bằng pm2 mà không hạ web. Các lệnh phụ: `--status`, `--rollback`, `--sync-env`.

Bản từng bước cho người vận hành, có nút chép lệnh (lần đầu, có code mới, quay về bản cũ, sự cố): mở file [deploy/huong-dan.html](../deploy/huong-dan.html) bằng trình duyệt.

Máy chủ đã chốt (09/12/2026): **Linux, địa chỉ `10.0.0.136`, cổng `8088`**. Tài liệu viết cho máy Ubuntu đã có SQL Server 2022, Node.js 22, pm2 (giống máy chạy MES). Máy còn thiếu thì làm thêm bước 0.

## Cần biết trước

| Mục | Giá trị của TMS | Ghi chú |
|---|---|---|
| Máy chủ | `10.0.0.136` (Linux) | Người dùng vào `http://10.0.0.136:8088` trong mạng nội bộ |
| Cổng web + API | `8088` | MES dùng `3000`, nếu chạy chung máy cũng không đụng nhau |
| Database | `TMS_VSN` | Một database duy nhất. Migration nằm ở `backend/migrations/TMS/*.sql` |
| Login SQL Server | `tms_app` | Chỉ là `db_owner` của `TMS_VSN`, không dùng `sa` |
| Tài khoản Linux | `tms` | Chạy pm2 riêng, tách khỏi tài khoản `mes` |
| Thư mục | `/opt/tms/src` (mã nguồn), `/opt/tms/run` (bản chạy) | Giống `/opt/mes/src`, `/opt/mes/run` |
| App pm2 | `tms` (cluster) | Log: `/opt/tms/run/logs/tms-out.log`, `tms-error.log` |
| Kiểm sống | `GET /api/v1/health` → `{"status":"ok"}` | deploy.cjs gọi sau mỗi lần chuyển bản |

- **deploy.cjs build từ commit git**, không từ file đang sửa dở: muốn lên máy chủ thì phải commit và push. `/opt/tms/src` phải là bản `git clone`.
- Mật khẩu, chuỗi bí mật chỉ điền trực tiếp tại máy chủ (file `shared/.env`, quyền 600). Không gửi qua chat, không đưa vào tài liệu, không commit.
- Ứng dụng kết nối SQL Server bằng `tedious` (JavaScript thuần), không cần ODBC driver.

## Bước 0. Chỉ làm khi máy chủ chưa có SQL Server, Node.js, pm2

Làm theo tài liệu triển khai MES trên Linux, các bước: chuẩn bị hệ điều hành (múi giờ `Asia/Ho_Chi_Minh`), cài SQL Server 2022 và `sqlcmd`, cài Node.js 22 và pm2:

```bash
sudo timedatectl set-timezone Asia/Ho_Chi_Minh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git
sudo npm install -g pm2@7.0.4
node -v && pm2 -v
```

## Bước 1. Tạo database và login (một lần)

Ghi đoạn dưới vào file `create-tms.sql`, thay `<mật khẩu>` tại máy chủ:

```sql
CREATE LOGIN tms_app WITH PASSWORD = N'<mật khẩu>', CHECK_POLICY = ON;
GO
IF DB_ID(N'TMS_VSN') IS NULL CREATE DATABASE TMS_VSN;
GO
USE TMS_VSN;
CREATE USER tms_app FOR LOGIN tms_app;
ALTER ROLE db_owner ADD MEMBER tms_app;
GO
```

Chạy (lệnh hỏi mật khẩu `sa`), chạy xong thì xóa file:

```bash
sqlcmd -S 127.0.0.1 -U sa -C -i create-tms.sql
rm create-tms.sql
```

Nên tạo database cùng collation với các database MES (xem `SELECT name, collation_name FROM sys.databases`). Các cột chữ của TMS đều là `NVARCHAR` nên tiếng Việt lưu đúng với mọi collation.

## Bước 2. Tài khoản Linux và mã nguồn

```bash
sudo adduser --disabled-password --gecos "" tms
sudo mkdir -p /opt/tms && sudo chown tms:tms /opt/tms
sudo -iu tms
ssh-keygen -t ed25519 -N "" -C "tms@10.0.0.136" -f ~/.ssh/id_ed25519   # thêm ~/.ssh/id_ed25519.pub ở github.com/vsndatle/TMS/settings/keys (chỉ đọc)
ssh -T git@github.com                                                  # lần đầu gõ yes; thấy "successfully authenticated"
git clone git@github.com:vsndatle/TMS.git /opt/tms/src                     # repo riêng tư: địa chỉ SSH, nhánh main
```

Các bước sau chạy bằng tài khoản `tms`.

## Bước 3. Chuẩn bị `shared/.env` và triển khai lần đầu

```bash
cd /opt/tms/src
bash deploy/install-linux.sh --root /opt/tms/run --deploy
```

Script `install-linux.sh`:

- kiểm Node.js ≥ 22, npm, git, pm2;
- tạo `/opt/tms/run/shared/.env` từ `backend/.env.example` (quyền 600, thư mục 700);
- đặt `NODE_ENV=production`, `SEED_SAMPLE_DATA=false`, `PORT=8088`, tự sinh `JWT_SECRET`;
- hỏi login SQL Server (`tms_app`), mật khẩu, mật khẩu ban đầu của `admin` (gõ ẩn);
- với `--deploy`: chạy luôn `node deploy/deploy.cjs --root /opt/tms/run`.

Chạy lại script an toàn: giá trị đã có trong `.env` giữ nguyên. Cần sửa giá trị khác (ví dụ `DB_INSTANCE`, `HOST`, `COOKIE_SECURE`) thì `nano /opt/tms/run/shared/.env`.

`deploy.cjs` không hỏi thêm (câu hỏi sao lưu trong script đã tắt), rồi:

1. lấy commit mới (`git fetch` + `merge --ff-only`), xuất ra `/opt/tms/run/releases/<thời điểm>`;
2. `npm ci --include=dev`, `npm run build` (backend + frontend);
3. `npm run migrate -- --check` (database có và login đủ quyền) rồi `npm run migrate` (chạy file `.sql` mới, tạo `admin` khi chưa có);
4. chuyển liên kết `current` sang bản mới, `pm2 reload tms` (cluster, không hạ web), kiểm `/api/v1/health`; bản mới không chạy ổn định mà không có migration mới thì tự quay về bản cũ, có migration thì dừng lại và in hướng dẫn `--rollback`;
5. `pm2 save`, giữ lại 3 bản gần nhất.

Muốn có dữ liệu mẫu để chạy thử (UAT): đặt `SEED_SAMPLE_DATA=true` trước lần triển khai đầu. Dữ liệu mẫu chỉ nạp khi database còn trống, kèm tài khoản `dieuphoi`, `yeucau`, `yeucau2` dùng chung mật khẩu với `admin`. Máy chạy thật thì để `false`.

## Bước 4. Tự chạy lại khi khởi động máy

```bash
pm2 startup systemd -u tms --hp /home/tms   # pm2 in ra một lệnh sudo: chép và chạy lệnh đó (bằng tài khoản quản trị)
pm2 save
pm2 install pm2-logrotate                   # pm2 không tự cắt log
```

Mỗi tài khoản Linux có pm2 riêng: lệnh trên tạo dịch vụ `pm2-tms`, không ảnh hưởng dịch vụ `pm2-mes` của MES.

## Bước 5. Mở truy cập

- **HTTP trực tiếp trong mạng nội bộ:** `sudo ufw allow 8088/tcp`, giữ `HOST=` (trống = 0.0.0.0) và `COOKIE_SECURE=false`. Người dùng vào `http://10.0.0.136:8088`.
- **HTTPS qua Nginx (nên dùng):** trong `shared/.env` đặt `HOST=127.0.0.1`, `TRUST_PROXY=loopback`, `COOKIE_SECURE=true`, rồi `node deploy/deploy.cjs --root /opt/tms/run --sync-env`. Cấu hình tối thiểu:

```nginx
server {
    listen 443 ssl;
    server_name tms.<tên miền>;
    ssl_certificate     /etc/ssl/tms/fullchain.pem;
    ssl_certificate_key /etc/ssl/tms/privkey.pem;
    client_max_body_size 5m;
    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Bước 6. Kiểm tra sau khi cài

```bash
curl http://127.0.0.1:8088/api/v1/health                      # {"status":"ok"}
pm2 ls                                                        # tms: cluster, online
node /opt/tms/src/deploy/deploy.cjs --root /opt/tms/run --status
```

- Từ máy khác mở web, đăng nhập `admin` bằng mật khẩu đã nhập ở bước 3, đổi mật khẩu ngay (menu tài khoản › Đổi mật khẩu), tải lại trang mà vẫn còn phiên.
- Vào **Quản trị › Người dùng** tạo tài khoản: vai trò *Điều phối vận chuyển* cho bộ phận điều phối, *Người yêu cầu* cho người tạo yêu cầu book xe. Nên có ít nhất hai tài khoản *Quản trị*.
- Nhập danh mục: Địa điểm, Loại chi phí, Nhà vận chuyển, Khách hàng, Đơn vị hạch toán; sau đó Tuyến và giá cước. Báo giá phải được duyệt (nút *Lưu và duyệt*) thì chuyến mới lấy được giá.

## Bước 7. Sao lưu

- Sao lưu database `TMS_VSN` cùng lịch với các database MES (SQL Server Agent, hoặc `cron` + `sqlcmd` với bản Express):

  ```bash
  sqlcmd -S 127.0.0.1 -U <login sao lưu> -C -Q "BACKUP DATABASE [TMS_VSN] TO DISK = N'/var/opt/mssql/backup/TMS_VSN.bak' WITH INIT"
  ```

- Sao lưu cả `/opt/tms/run/shared/.env`. TMS không lưu file đính kèm nên không có thư mục dữ liệu nào khác.
- Chép bản sao lưu sang máy khác và thử phục hồi ít nhất một lần.

## Cập nhật bản mới về sau

Máy dev: commit, push lên nhánh `main`. Máy chủ (tài khoản `tms`):

```bash
cd /opt/tms/src
node deploy/deploy.cjs --root /opt/tms/run              # lấy code mới, build, migrate, chuyển bản không hạ web
node deploy/deploy.cjs --root /opt/tms/run --status     # bản đang chạy, các bản còn giữ, pm2, kiểm sống
node deploy/deploy.cjs --root /opt/tms/run --rollback   # quay về bản trước (không migrate)
node deploy/deploy.cjs --root /opt/tms/run --sync-env   # đã sửa shared/.env: chép vào bản đang chạy rồi pm2 reload
```

Có thể gọi qua npm: `npm run deploy -- --root /opt/tms/run`. Xem mọi tùy chọn: `node deploy/deploy.cjs --help`.

- Bản mới có migration: sao lưu database **trước khi chạy lệnh** (script không hỏi lại). Xem trước: `git fetch` rồi `git diff --name-only HEAD origin/main -- backend/migrations` trong `/opt/tms/src`. Migration chỉ thêm, không sửa file `.sql` đã chạy; muốn đổi cấu trúc thì thêm file số kế tiếp (ví dụ `0004_...sql`).
- `--rollback` không đảo ngược migration: migration phải tương thích ngược với bản trước (thêm cột cho phép NULL, không xóa cột đang dùng).

## Máy chủ Windows

Cùng lệnh, đường dẫn Windows: `node deploy\deploy.cjs --root F:\App\TMS-run` (tạo `F:\App\TMS-run\shared\.env` từ `backend\.env.example` trước, sửa giống bước 3). Liên kết `current` là junction. pm2 trên Windows không có `startup`: dùng cách đang dùng cho MES để pm2 tự chạy khi khởi động máy.

## Sự cố thường gặp

| Hiện tượng | Nguyên nhân, cách xử lý |
|---|---|
| `migrate --check` báo chưa có database và không có quyền tạo | Làm bước 1, hoặc kiểm `DB_NAME`, `DB_USER` trong `shared/.env` |
| `Login failed for user 'tms_app'` | Sai mật khẩu trong `shared/.env`, hoặc SQL Server chưa bật xác thực SQL (Mixed mode) |
| Kết nối được bằng `sqlcmd -C` nhưng app báo lỗi chứng chỉ | Đặt `DB_ENCRYPT=` (trống) hoặc `DB_TRUST_CERT=true` |
| Đăng nhập xong tải lại trang bị đăng xuất | Chạy HTTP mà `COOKIE_SECURE=true`: đổi `false` rồi `--sync-env` |
| `JWT_SECRET là bắt buộc...` hoặc `...ít nhất 32 ký tự` khi khởi động | `shared/.env` thiếu `JWT_SECRET`: chạy lại `bash deploy/install-linux.sh --root /opt/tms/run` |
| App không `online` sau khi khởi động lại máy | SQL Server lên chậm hơn app: pm2 tự chạy lại; xem `pm2 logs tms` |
