#!/usr/bin/env bash
# Chuẩn bị thư mục triển khai TMS lần đầu trên Linux, rồi (tùy chọn) triển khai luôn.
# Chạy bằng tài khoản chạy ứng dụng (ví dụ tms), không cần sudo. Chạy lại an toàn: giá trị đã điền trong shared/.env giữ nguyên.
#
#   bash deploy/install-linux.sh                         thư mục triển khai mặc định /opt/tms/run
#   bash deploy/install-linux.sh --root /opt/tms/run     chỉ định thư mục triển khai
#   bash deploy/install-linux.sh --deploy                chuẩn bị xong thì chạy luôn node deploy/deploy.cjs
#
# Việc script làm: kiểm Node.js >= 22, npm, git, pm2; tạo <root>/shared/.env từ backend/.env.example (quyền 600);
# đặt NODE_ENV=production, SEED_SAMPLE_DATA=false nếu chưa đặt; tự sinh JWT_SECRET; hỏi thông tin SQL Server và mật khẩu
# admin ban đầu (gõ ẩn, không in ra màn hình, không ghi vào log). Không tạo database: xem docs/TRIEN-KHAI.md bước 1.
set -euo pipefail

ROOT=/opt/tms/run
RUN_DEPLOY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --root) ROOT="${2:?Thiếu giá trị cho --root}"; shift 2 ;;
    --deploy) RUN_DEPLOY=1; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Không hiểu tham số $1 (xem: bash $0 --help)" >&2; exit 1 ;;
  esac
done

SRC="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/shared/.env"

say() { printf '\n== %s\n' "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }

# ---------- 1. Công cụ cần có ----------
say "Kiểm công cụ"
command -v node >/dev/null || die "Chưa có Node.js 22 (xem docs/TRIEN-KHAI.md bước 0)."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || die "Cần Node.js >= 22, máy đang có $(node -v)."
command -v npm >/dev/null || die "Chưa có npm."
command -v git >/dev/null || die "Chưa có git."
command -v pm2 >/dev/null || die "Chưa có pm2 (sudo npm install -g pm2)."
git -C "$SRC" rev-parse --verify HEAD >/dev/null 2>&1 || die "$SRC chưa phải git repo có commit: deploy.cjs build từ commit, hãy git clone mã nguồn."
echo "Node $(node -v), npm $(npm -v), pm2 $(pm2 -v 2>/dev/null | tail -1), mã nguồn: $SRC"

# ---------- 2. Thư mục triển khai và file .env ----------
say "Thư mục triển khai $ROOT"
mkdir -p "$ROOT/shared"
chmod 700 "$ROOT"
if [ ! -f "$ENV_FILE" ]; then
  cp "$SRC/backend/.env.example" "$ENV_FILE"
  echo "Đã tạo $ENV_FILE từ backend/.env.example"
else
  echo "Đã có $ENV_FILE: chỉ bổ sung giá trị còn trống"
fi
chmod 600 "$ENV_FILE"

# Đọc giá trị KEY (bỏ nháy bao quanh); dòng đang bị chú thích (# KEY=) coi như trống
get_env() {
  local v
  v="$(grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true)"
  v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
  printf '%s' "$v"
}

# Ghi KEY=VALUE: thay dòng KEY= (hoặc dòng chú thích # KEY=) đầu tiên, không có thì thêm cuối file.
# Giá trị đi qua biến môi trường của awk nên ký tự đặc biệt trong mật khẩu không bị hiểu sai.
set_env() {
  local key="$1" val="$2" tmp
  case "$val" in
    *"'"*) case "$val" in *'"'*) die "Giá trị của $key chứa cả nháy đơn và nháy kép: hãy sửa tay trong $ENV_FILE." ;; *) val="\"$val\"" ;; esac ;;
    *[[:space:]#\"]*) val="'$val'" ;;
  esac
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  K="$key" V="$val" awk 'BEGIN { k = ENVIRON["K"]; v = ENVIRON["V"]; done = 0 }
    { if (!done && (index($0, k "=") == 1 || $0 ~ ("^#[ ]*" k "="))) { print k "=" v; done = 1 } else print }
    END { if (!done) print k "=" v }' "$ENV_FILE" > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$ENV_FILE"
}

ask() { # ask KEY "Câu hỏi" mặc_định
  local cur ans
  cur="$(get_env "$1")"
  [ -n "$cur" ] && return 0
  read -r -p "$2${3:+ [$3]}: " ans
  ans="${ans:-${3:-}}"
  [ -n "$ans" ] || die "$1 không được để trống."
  set_env "$1" "$ans"
}

ask_secret() { # ask_secret KEY "Câu hỏi" độ_dài_tối_thiểu
  local cur a b
  cur="$(get_env "$1")"
  [ -n "$cur" ] && return 0
  while :; do
    read -r -s -p "$2: " a; echo
    [ "${#a}" -ge "$3" ] || { echo "Cần ít nhất $3 ký tự."; continue; }
    read -r -s -p "Nhập lại: " b; echo
    [ "$a" = "$b" ] && break
    echo "Hai lần nhập không khớp."
  done
  set_env "$1" "$a"
}

say "Cấu hình ứng dụng (giá trị đã có thì bỏ qua)"
[ "$(get_env NODE_ENV)" = "production" ] || set_env NODE_ENV production
[ -n "$(get_env SEED_SAMPLE_DATA)" ] || set_env SEED_SAMPLE_DATA false
if [ -z "$(get_env JWT_SECRET)" ]; then
  set_env JWT_SECRET "$(node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64'))")"
  echo "Đã sinh JWT_SECRET."
fi
[ -n "$(get_env PORT)" ] || set_env PORT 8088

ask DB_HOST "Máy chủ SQL Server" "127.0.0.1"
ask DB_USER "Login SQL Server của TMS" "tms_app"
ask_secret DB_PASSWORD "Mật khẩu login SQL Server" 1
ask_secret ADMIN_PASSWORD "Mật khẩu ban đầu của tài khoản admin (>= 8 ký tự)" 8

say "Tóm tắt (không hiện mật khẩu)"
for k in NODE_ENV PORT HOST DB_HOST DB_PORT DB_INSTANCE DB_NAME DB_USER SEED_SAMPLE_DATA COOKIE_SECURE TRUST_PROXY; do
  printf '  %-17s %s\n' "$k" "$(get_env "$k")"
done
for k in DB_PASSWORD JWT_SECRET ADMIN_PASSWORD; do
  if [ -n "$(get_env "$k")" ]; then printf '  %-17s (đã đặt)\n' "$k"; else printf '  %-17s (TRỐNG)\n' "$k"; fi
done
echo "Sửa thêm: nano $ENV_FILE"

DEPLOY_CMD="node $SRC/deploy/deploy.cjs --root $ROOT"
if [ "$RUN_DEPLOY" = 1 ]; then
  say "Triển khai: $DEPLOY_CMD"
  cd "$SRC"
  exec node deploy/deploy.cjs --root "$ROOT"
fi
say "Xong phần chuẩn bị. Bước tiếp theo:"
echo "  cd $SRC && node deploy/deploy.cjs --root $ROOT"
