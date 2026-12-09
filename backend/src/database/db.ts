import { Kysely, MssqlDialect, sql, type Transaction } from 'kysely';
import * as Tarn from 'tarn';
import * as Tedious from 'tedious';
import { env } from '../config/env';
import type { Database } from './schema';

export type Db = Kysely<Database>;
export type Trx = Transaction<Database>;
export type DbOrTrx = Db | Trx;

export interface DbOptions {
  /** Báo lỗi ngay khi không mở được kết nối (mặc định tarn thử lại 30 giây) */
  failFast?: boolean;
  poolMax?: number;
}

function connection(database: string): Tedious.Connection {
  return new Tedious.Connection({
    server: env.db.host,
    authentication: { type: 'default', options: { userName: env.db.user, password: env.db.password } },
    options: {
      ...(env.db.instance ? { instanceName: env.db.instance } : { port: env.db.port }),
      database,
      encrypt: env.db.encrypt,
      trustServerCertificate: env.db.trustServerCertificate,
      rowCollectionOnRequestCompletion: true,
    },
  });
}

export function createDb<T = Database>(database = env.db.name, opts: DbOptions = {}): Kysely<T> {
  return new Kysely<T>({
    dialect: new MssqlDialect({
      tarn: { ...Tarn, options: { min: 0, max: opts.poolMax ?? 10, ...(opts.failFast ? { propagateCreateError: true } : {}) } },
      tedious: { ...Tedious, connectionFactory: () => connection(database) },
    }),
  });
}

/**
 * Lấy số tiếp theo của bộ đếm `name` (tạo mới bắt đầu từ 1). MERGE + HOLDLOCK: hai giao dịch cùng lúc không lấy trùng số.
 * Gọi trong giao dịch để số không bị "cháy" khi lưu chứng từ lỗi.
 */
export async function nextSequence(db: DbOrTrx, name: string): Promise<number> {
  const r = await sql<{ LastNo: number }>`
    MERGE dbo.SysSequence WITH (HOLDLOCK) AS t
    USING (SELECT ${name} AS Name) AS s ON t.Name = s.Name
    WHEN MATCHED THEN UPDATE SET LastNo = t.LastNo + 1
    WHEN NOT MATCHED THEN INSERT (Name, LastNo) VALUES (s.Name, 1)
    OUTPUT inserted.LastNo;`.execute(db);
  return r.rows[0].LastNo;
}

/** Mã chứng từ theo tháng: YC202610-001 (mã tháng lấy từ ngày chứng từ) */
export async function nextDocCode(db: DbOrTrx, prefix: string, docDate: string): Promise<string> {
  const ym = docDate.slice(0, 4) + docDate.slice(5, 7);
  const no = await nextSequence(db, `${prefix}${ym}`);
  return `${prefix}${ym}-${String(no).padStart(3, '0')}`;
}

/** Mã danh mục: DD0001, NCC0001... Bỏ qua mã đã có (người dùng có thể đã nhập tay hoặc nạp từ nơi khác) */
export async function nextCatalogCode(db: DbOrTrx, prefix: string, exists: (code: string) => Promise<boolean>): Promise<string> {
  for (let i = 0; i < 1000; i++) {
    const code = `${prefix}${String(await nextSequence(db, `CAT_${prefix}`)).padStart(4, '0')}`;
    if (!(await exists(code))) return code;
  }
  throw new Error(`Không sinh được mã mới cho tiền tố ${prefix}.`);
}
