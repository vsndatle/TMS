// Chạy migration .sql: backend/migrations/TMS/NNNN_ten.sql vào database DB_NAME, mỗi file một lần, trong một giao dịch.
// Dùng: npm run migrate            (tạo database nếu chưa có, chạy migration, tạo tài khoản admin, nạp dữ liệu mẫu nếu bật)
//       npm run migrate -- --check (chỉ kiểm database đã có hoặc tạo được, đã được cấp quyền; deploy.cjs gọi trước khi dừng bản cũ)
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { sql, type Kysely } from 'kysely';
import { hashPassword } from '../src/auth/auth.service';
import { describeError } from '../src/common/sql-error';
import { env } from '../src/config/env';
import { createDb } from '../src/database/db';
import type { Database } from '../src/database/schema';
import { runSeed } from './seed';

const FOLDER = resolve(__dirname, '../migrations/TMS');
const name = env.db.name;

const splitBatches = (text: string) =>
  text
    .split(/^\s*GO\s*$/gim)
    .map((b) => b.trim())
    .filter(Boolean);

async function withMaster<T>(fn: (db: Kysely<any>) => Promise<T>): Promise<T> {
  const master = createDb<any>('master', { failFast: true, poolMax: 1 });
  try {
    return await fn(master);
  } finally {
    await master.destroy();
  }
}

async function databaseExists() {
  return withMaster(async (m) => (await sql<{ id: number | null }>`SELECT DB_ID(${name}) AS id`.execute(m)).rows[0]?.id !== null);
}

async function check() {
  const exists = await databaseExists();
  await withMaster(async (m) => {
    if (!exists) {
      const r = await sql<{ ok: number | null }>`SELECT HAS_PERMS_BY_NAME(NULL, NULL, 'CREATE ANY DATABASE') AS ok`.execute(m);
      if (r.rows[0]?.ok !== 1) throw new Error(`Chưa có database ${name} và tài khoản trong .env không có quyền tạo. Nhờ quản trị CSDL tạo database, cấp db_owner cho tài khoản ứng dụng.`);
      console.log(`Database ${name} chưa có, tài khoản tạo được: lần migrate tới sẽ tạo.`);
      return;
    }
    const r = await sql<{ ok: number | null }>`SELECT HAS_DBACCESS(${name}) AS ok`.execute(m);
    if (r.rows[0]?.ok !== 1) throw new Error(`Tài khoản trong .env chưa được cấp quyền vào database ${name}.`);
    console.log(`Database ${name}: có, tài khoản truy cập được.`);
  });
}

async function ensureDatabase() {
  if (await databaseExists()) return;
  try {
    await withMaster((m) => sql.raw(`CREATE DATABASE [${name}]`).execute(m));
    console.log(`Đã tạo database ${name}.`);
  } catch (e) {
    throw new Error(`Chưa có database ${name} và không tạo được. Nhờ quản trị CSDL tạo database ${name}, cấp db_owner cho tài khoản ứng dụng, rồi chạy lại.`, { cause: e });
  }
}

async function migrate(db: Kysely<any>) {
  await sql
    .raw(
      `IF OBJECT_ID(N'dbo.__MigrationHistory') IS NULL
         CREATE TABLE dbo.__MigrationHistory (FileName NVARCHAR(200) NOT NULL PRIMARY KEY, AppliedAt DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME())`,
    )
    .execute(db);
  const applied = new Set((await sql<{ FileName: string }>`SELECT FileName FROM dbo.__MigrationHistory`.execute(db)).rows.map((r) => r.FileName));
  const files = readdirSync(FOLDER)
    .filter((f) => f.toLowerCase().endsWith('.sql'))
    .sort();
  let ran = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const batches = splitBatches(readFileSync(resolve(FOLDER, file), 'utf8'));
    await db.transaction().execute(async (trx) => {
      for (const [i, b] of batches.entries()) {
        try {
          await sql.raw(b).execute(trx);
        } catch (e) {
          // Số dòng SQL Server báo là dòng trong batch: in dòng đầu của batch để tìm trong file
          const first = b.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('--')) ?? '';
          throw new Error(`${file}, batch ${i + 1}/${batches.length} (bắt đầu bằng: ${first.trim().slice(0, 100)}). Cả file đã được hoàn tác.`, { cause: e });
        }
      }
      await sql`INSERT INTO dbo.__MigrationHistory (FileName) VALUES (${file})`.execute(trx);
    });
    console.log(`  + ${file}`);
    ran++;
  }
  console.log(ran ? `Đã chạy ${ran} migration.` : 'Không có migration mới.');
}

/** Chưa có tài khoản quản trị nào thì tạo admin với ADMIN_PASSWORD */
async function ensureAdmin(db: Kysely<Database>) {
  const admin = await db.selectFrom('SysUser').select('Id').where('Role', '=', 'ADMIN').executeTakeFirst();
  if (admin) return;
  let password = env.adminPassword;
  if (password.length < 8) {
    if (env.isProd) throw new Error('Chưa có tài khoản quản trị: đặt ADMIN_PASSWORD (ít nhất 8 ký tự) trong .env rồi chạy lại migrate.');
    password = 'Admin@123';
    console.warn('Cảnh báo: ADMIN_PASSWORD chưa đặt (máy dev): mật khẩu admin là Admin@123.');
  }
  await db
    .insertInto('SysUser')
    .values({ Username: 'admin', FullName: 'Quản trị hệ thống', Phone: null, Department: 'IT', Role: 'ADMIN', IsActive: true, PasswordHash: await hashPassword(password) })
    .execute();
  console.log('Đã tạo tài khoản admin.');
}

async function main() {
  console.log(`SQL Server ${env.db.host}${env.db.instance ? `\\${env.db.instance}` : `:${env.db.port}`}, database ${name}`);
  if (process.argv.includes('--check')) return check();
  await ensureDatabase();
  const db = createDb<Database>(name, { failFast: true });
  try {
    await migrate(db as unknown as Kysely<any>);
    await ensureAdmin(db);
    if (env.seedSampleData) await runSeed(db);
  } finally {
    await db.destroy();
  }
}

main().catch((e) => {
  console.error(`Lỗi migrate: ${describeError(e)}`);
  process.exit(1);
});
