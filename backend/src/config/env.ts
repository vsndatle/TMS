import { config } from 'dotenv';
import { randomBytes } from 'crypto';
import { resolve } from 'path';

// .env nằm cạnh thư mục dist/src của backend (deploy.cjs chép shared/.env vào từng bản), không theo thư mục làm việc
config({ path: resolve(__dirname, '../../.env'), quiet: true });

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) ? n : d;
};

/** Cờ true/false: trống thì lấy mặc định; giá trị khác báo lỗi thay vì đoán */
const flag = (name: string, d: boolean) => {
  const v = process.env[name]?.trim().toLowerCase();
  if (!v) return d;
  if (v === 'true' || v === 'false') return v === 'true';
  throw new Error(`${name} chỉ nhận true hoặc false (đang là "${process.env[name]}").`);
};

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) throw new Error('JWT_SECRET là bắt buộc ở môi trường production.');

export const env = {
  isProd,
  port: num(process.env.PORT, 8088),
  host: process.env.HOST?.trim() || '0.0.0.0',
  db: {
    host: process.env.DB_HOST?.trim() || 'localhost',
    port: num(process.env.DB_PORT, 1433),
    instance: process.env.DB_INSTANCE?.trim() || undefined,
    user: process.env.DB_USER?.trim() ?? '',
    password: process.env.DB_PASSWORD ?? '',
    name: process.env.DB_NAME?.trim() || 'TMS_VSN',
    encrypt: process.env.DB_ENCRYPT?.trim() === 'true',
    trustServerCertificate: process.env.DB_TRUST_CERT?.trim() !== 'false',
  },
  // Máy dev không đặt JWT_SECRET: khóa tạm theo tiến trình (khởi động lại thì phải đăng nhập lại)
  jwtSecret: process.env.JWT_SECRET || randomBytes(32).toString('hex'),
  accessTtlSeconds: num(process.env.JWT_ACCESS_TTL, 15 * 60),
  refreshTtlDays: num(process.env.REFRESH_TTL_DAYS, 7),
  loginMaxFailed: num(process.env.LOGIN_MAX_FAILED, 5),
  loginLockMinutes: num(process.env.LOGIN_LOCK_MINUTES, 15),
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  seedSampleData: flag('SEED_SAMPLE_DATA', !isProd),
  cookieSecure: process.env.COOKIE_SECURE?.trim() ? process.env.COOKIE_SECURE.trim() === 'true' : isProd,
  trustProxy: process.env.TRUST_PROXY?.trim() || false,
};

if (isProd && env.jwtSecret.length < 32) throw new Error('JWT_SECRET phải dài ít nhất 32 ký tự ở môi trường production.');
if (!/^[A-Za-z0-9_]{1,100}$/.test(env.db.name)) throw new Error(`DB_NAME chỉ gồm chữ, số, dấu gạch dưới (đang là "${env.db.name}").`);
