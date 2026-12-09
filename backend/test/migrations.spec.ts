import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { describeError, sqlErrorNumber } from '../src/common/sql-error';

/**
 * Từ khóa dành riêng của T-SQL (learn.microsoft.com, "Reserved keywords (Transact-SQL)"). Dùng làm tên cột mà không bọc
 * [ ] thì SQL Server báo "Incorrect syntax near the keyword" và cả file migration không chạy (đã gặp: cột LineNo).
 */
const RESERVED = new Set(
  `ADD ALL ALTER AND ANY AS ASC AUTHORIZATION BACKUP BEGIN BETWEEN BREAK BROWSE BULK BY CASCADE CASE CHECK CHECKPOINT CLOSE
  CLUSTERED COALESCE COLLATE COLUMN COMMIT COMPUTE CONSTRAINT CONTAINS CONTAINSTABLE CONTINUE CONVERT CREATE CROSS CURRENT
  CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DBCC DEALLOCATE DECLARE DEFAULT DELETE DENY DESC
  DISK DISTINCT DISTRIBUTED DOUBLE DROP DUMP ELSE END ERRLVL ESCAPE EXCEPT EXEC EXECUTE EXISTS EXIT EXTERNAL FETCH FILE
  FILLFACTOR FOR FOREIGN FREETEXT FREETEXTTABLE FROM FULL FUNCTION GOTO GRANT GROUP HAVING HOLDLOCK IDENTITY IDENTITY_INSERT
  IDENTITYCOL IF IN INDEX INNER INSERT INTERSECT INTO IS JOIN KEY KILL LEFT LIKE LINENO LOAD MERGE NATIONAL NOCHECK
  NONCLUSTERED NOT NULL NULLIF OF OFF OFFSETS ON OPEN OPENDATASOURCE OPENQUERY OPENROWSET OPENXML OPTION OR ORDER OUTER OVER
  PERCENT PIVOT PLAN PRECISION PRIMARY PRINT PROC PROCEDURE PUBLIC RAISERROR READ READTEXT RECONFIGURE REFERENCES REPLICATION
  RESTORE RESTRICT RETURN REVERT REVOKE RIGHT ROLLBACK ROWCOUNT ROWGUIDCOL RULE SAVE SCHEMA SECURITYAUDIT SELECT
  SEMANTICKEYPHRASETABLE SEMANTICSIMILARITYDETAILSTABLE SEMANTICSIMILARITYTABLE SESSION_USER SET SETUSER SHUTDOWN SOME
  STATISTICS SYSTEM_USER TABLE TABLESAMPLE TEXTSIZE THEN TO TOP TRAN TRANSACTION TRIGGER TRUNCATE TRY_CONVERT TSEQUAL UNION
  UNIQUE UNPIVOT UPDATE UPDATETEXT USE USER VALUES VARYING VIEW WAITFOR WHEN WHERE WHILE WITH WRITETEXT`.split(/\s+/),
);

const TYPES = 'INT|BIGINT|SMALLINT|TINYINT|BIT|DECIMAL|NUMERIC|MONEY|FLOAT|REAL|NVARCHAR|VARCHAR|NCHAR|CHAR|DATE|DATETIME2|DATETIME|TIME|UNIQUEIDENTIFIER|VARBINARY';
/** Dòng định nghĩa cột (CREATE TABLE, ALTER TABLE ... ADD): tên cột chưa bọc [ ] rồi tới kiểu dữ liệu */
const COLUMN_DEF = new RegExp(`^\\s+([A-Za-z_][A-Za-z0-9_]*)\\s+(?:${TYPES})\\b`, 'i');

/** Tên cột trùng từ khóa mà chưa bọc [ ]: trả về "dòng N: TÊN" */
function reservedColumns(text: string): string[] {
  return text.split(/\r?\n/).flatMap((line, i) => {
    const m = COLUMN_DEF.exec(line);
    return m && RESERVED.has(m[1].toUpperCase()) ? [`dòng ${i + 1}: ${m[1]}`] : [];
  });
}

const FOLDER = resolve(__dirname, '../migrations/TMS');

describe('File migration', () => {
  it('bộ kiểm bắt được tên cột trùng từ khóa, bỏ qua tên đã bọc [ ]', () => {
    expect(reservedColumns('CREATE TABLE dbo.X (\n  LineNo  INT NOT NULL,\n  [Key] INT NULL,\n  Status TINYINT NOT NULL\n);')).toEqual(['dòng 2: LineNo']);
  });

  it.each(readdirSync(FOLDER).filter((f) => f.endsWith('.sql')))('%s: không có tên cột là từ khóa T-SQL chưa bọc [ ]', (file) => {
    expect(reservedColumns(readFileSync(resolve(FOLDER, file), 'utf8'))).toEqual([]);
  });

  it('tên file theo dạng NNNN_ten.sql, số không trùng', () => {
    const files = readdirSync(FOLDER).filter((f) => f.endsWith('.sql'));
    for (const f of files) expect(f).toMatch(/^\d{4}_[a-z0-9-]+\.sql$/);
    const numbers = files.map((f) => f.slice(0, 4));
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

describe('Mô tả lỗi SQL Server', () => {
  // Giống lỗi tedious: Error kèm mã (number) và số dòng trong batch
  const sqlErr = (number: number, lineNumber: number, message: string) => Object.assign(new Error(message), { number, lineNumber });

  it('mảng lỗi (Kysely ném khi SQL Server trả nhiều lỗi): in đủ từng lỗi, không ra "undefined"', () => {
    const e = [sqlErr(156, 135, "Incorrect syntax near the keyword 'LineNo'."), sqlErr(156, 151, "Incorrect syntax near the keyword 'LineNo'.")];
    expect(describeError(e)).toBe("Msg 156, dòng 135: Incorrect syntax near the keyword 'LineNo'.\nMsg 156, dòng 151: Incorrect syntax near the keyword 'LineNo'.");
    expect(sqlErrorNumber(e)).toBe(156);
  });

  it('một lỗi, AggregateError, lỗi kèm nguyên nhân, giá trị không phải Error', () => {
    expect(describeError(sqlErr(2627, 1, 'Violation of UNIQUE KEY constraint'))).toBe('Msg 2627, dòng 1: Violation of UNIQUE KEY constraint');
    expect(sqlErrorNumber(new AggregateError([new Error('x'), sqlErr(547, 1, 'The DELETE statement conflicted')]))).toBe(547);
    expect(describeError(new Error('Không kết nối được', { cause: new Error('ETIMEOUT') }))).toBe('Không kết nối được\n  Nguyên nhân: ETIMEOUT');
    expect(describeError('chuỗi lỗi')).toBe('chuỗi lỗi');
    // Đúng dạng script migrate in ra: lỗi batch, nguyên nhân là mảng lỗi SQL, thụt lề từng dòng
    const batch = new Error('0001_init.sql, batch 1/1 (...)', { cause: [sqlErr(156, 135, 'A'), sqlErr(156, 151, 'B')] });
    expect(describeError(batch)).toBe('0001_init.sql, batch 1/1 (...)\n  Nguyên nhân: Msg 156, dòng 135: A\n  Msg 156, dòng 151: B');
    expect(sqlErrorNumber(new Error('không phải lỗi SQL'))).toBeUndefined();
  });
});
