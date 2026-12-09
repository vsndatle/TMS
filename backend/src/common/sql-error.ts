/**
 * Lỗi từ SQL Server qua Kysely (MssqlDialect + tedious). SQL Server trả nhiều lỗi cho một lệnh (ví dụ lỗi cú pháp ở
 * nhiều chỗ, hoặc "... / Could not create constraint or index") thì tedious gói thành AggregateError và Kysely ném
 * thẳng mảng `errors`, không phải Error: `e.message` là undefined. Mọi chỗ đọc lỗi SQL đi qua đây.
 */
export function sqlErrors(e: unknown): unknown[] {
  if (Array.isArray(e)) return e;
  if (e instanceof AggregateError) return e.errors;
  return [e];
}

/** Mã lỗi SQL Server (Msg ...) của lỗi đầu tiên có mã */
export function sqlErrorNumber(e: unknown): number | undefined {
  for (const x of sqlErrors(e)) {
    const n = (x as { number?: unknown } | null)?.number;
    if (typeof n === 'number') return n;
  }
  return undefined;
}

/** Thông báo đọc được: mỗi lỗi một dòng, kèm mã SQL Server và số dòng trong batch nếu có; nối cả nguyên nhân (cause) */
export function describeError(e: unknown): string {
  const lines = sqlErrors(e).map((x) => {
    if (!(x instanceof Error)) return String(x);
    const { number, lineNumber } = x as Error & { number?: number; lineNumber?: number };
    const head = typeof number === 'number' ? `Msg ${number}${lineNumber ? `, dòng ${lineNumber}` : ''}: ` : '';
    const cause = x.cause !== undefined && x.cause !== x ? `\n  Nguyên nhân: ${describeError(x.cause).replace(/\n/g, '\n  ')}` : '';
    return `${head}${x.message}${cause}`;
  });
  return lines.join('\n') || String(e);
}
