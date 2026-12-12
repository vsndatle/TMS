// Dữ liệu mẫu cho máy dev, máy demo: danh mục (lấy theo file Excel Báo cáo vận chuyển 2026), báo giá, yêu cầu book xe, chuyến.
// Chỉ nạp khi database chưa có địa điểm nào (không bao giờ trộn vào dữ liệu thật). Máy chủ thật: SEED_SAMPLE_DATA=false.
// Dùng: npm run seed   (migrate cũng gọi khi SEED_SAMPLE_DATA bật)
import type { Kysely } from 'kysely';
import { hashPassword } from '../src/auth/auth.service';
import { BookingStatus, LineStatus, TripStatus } from '../src/booking/booking-status';
import { today } from '../src/common/util';
import { env } from '../src/config/env';
import { createDb, nextCatalogCode, nextDocCode } from '../src/database/db';
import type { Database } from '../src/database/schema';
import { RateCardStatus } from '../src/rate-card/rate-card-status';
import { calcTrip } from '../src/trip/trip-calc';

type Db = Kysely<Database>;

const LOCATIONS = [
  'Công ty VSN', 'Công ty VDC', 'Công ty VAC', 'Công ty VSNNT', 'Công ty VSNPY', 'Công ty BMPY', 'Công ty Tiến Hòa', 'Công ty Thiên Bình',
  'Cảng Cát Lái', 'ICD Tây Nam', 'ICD Phước Long 3', 'Kho TCS', 'Kho SCSC', 'Kho TBS 5', 'Trạm thu phí Long Thành', 'Bãi xe Quy Nhơn',
];
const COST_TYPES = ['Phí cầu đường', 'Chi phí xăng dầu', 'Chi phí ăn uống', 'Chi phí lưu trú', 'Phí gửi xe', 'Chi phí bến bãi', 'Phí neo xe', 'Phí nâng hạ cont', 'Phụ thu trái tuyến'];
const CARRIERS: [string, string | null][] = [
  ['Xe nội bộ', null], ['Hoàng Nhân', '0312345678'], ['Đức Chi ANT', null], ['LBN', null], ['TTV', '0309876543'], ['MTV TĐ', null], ['VC-NSP', null], ['Lalamove', null],
];
const CUSTOMERS: [string, string][] = [['ASICS', 'ASICS'], ['WITT', 'Witt'], ['EB', 'Eddie Bauer'], ['MAMMUT', 'Mammut'], ['ODLO', 'Odlo'], ['REISS', 'Reiss'], ['HAG', 'HAG'], ['ROSSIGNOL', 'Rossignol']];
const UNITS: [string, string][] = [
  ['VSN', 'VSN'], ['VAC', 'VAC'], ['VSNPM', 'VSNPM'], ['VDC', 'VDC'], ['VSNDN', 'VSNDN'], ['VSNNT', 'VSNNT'], ['VSNPY', 'VSNPY'], ['TIENHOA', 'Tiến Hòa'],
  ['BMPY', 'BMPY'], ['TRUONGPHUC', 'Trường Phúc'], ['THIENMY', 'Thiên Mỹ'], ['BGLGG', 'Bắc Giang LGG'], ['QUANGTHAI', 'Quang Thái'], ['THIENBINH', 'Thiên Bình'],
];
/** Công ty xuất hóa đơn mẫu (thật: mã theo BRAVO, người dùng cung cấp) */
const INVOICE_COMPANIES: [string, string, string | null][] = [
  ['VSN', 'Công ty VSN', null], ['VDC', 'Công ty VDC', null], ['VAC', 'Công ty VAC', null],
];
/** [NCC, nơi đi, nơi đến, km, tải trọng, giá cước, chi phí đi kèm [loại, điểm dừng, giá]] */
const ROUTES: [string, string, string, number, string, number, [string, string | null, number][]][] = [
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VDC', 48, '2 tấn', 1_000_000, []],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VDC', 48, '5 tấn', 2_500_000, []],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VAC', 45, '2 tấn', 1_600_000, []],
  ['Xe nội bộ', 'Cảng Cát Lái', 'Công ty VSN', 28, '2 tấn', 650_000, [['Phí neo xe', null, 100_000]]],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VSNNT', 310, '5 tấn', 5_500_000, [['Phí cầu đường', 'Trạm thu phí Long Thành', 350_000]]],
  ['Hoàng Nhân', 'Cảng Cát Lái', 'Công ty VSN', 28, '2 tấn', 650_000, []],
  ['Hoàng Nhân', 'Công ty VDC', 'Kho TCS', 40, '2 tấn', 1_800_000, [['Phí gửi xe', null, 50_000]]],
  ['TTV', 'Công ty VSN', 'Công ty Thiên Bình', 25, 'Ghép', 470_000, []],
  ['MTV TĐ', 'Công ty VSN', 'Công ty VSNPY', 480, '15 tấn', 12_500_000, [['Phí cầu đường', 'Trạm thu phí Long Thành', 500_000], ['Chi phí lưu trú', 'Bãi xe Quy Nhơn', 300_000]]],
  ['MTV TĐ', 'Công ty Tiến Hòa', 'Công ty VSN', 400, '15 tấn', 5_000_000, [['Phí cầu đường', null, 400_000]]],
  ['VC-NSP', 'Cảng Cát Lái', 'Công ty VSNNT', 0, '40FT', 12_900_000, [['Phí nâng hạ cont', null, 1_250_000]]],
];
/** Tuyến dùng để sinh chuyến mẫu: [NCC, đi, đến, tải trọng, đơn vị hạch toán của các dòng] */
const TRIP_PLANS: [string, string, string, string, string[]][] = [
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VDC', '2 tấn', ['VDC']],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VDC', '5 tấn', ['VDC', 'VSN']],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VAC', '2 tấn', ['VAC']],
  ['Xe nội bộ', 'Cảng Cát Lái', 'Công ty VSN', '2 tấn', ['VSN']],
  ['Xe nội bộ', 'Công ty VSN', 'Công ty VSNNT', '5 tấn', ['VSNNT']],
  ['Hoàng Nhân', 'Công ty VDC', 'Kho TCS', '2 tấn', ['VDC']],
  ['TTV', 'Công ty VSN', 'Công ty Thiên Bình', 'Ghép', ['THIENBINH']],
  ['MTV TĐ', 'Công ty VSN', 'Công ty VSNPY', '15 tấn', ['VSNPY', 'BMPY']],
  ['MTV TĐ', 'Công ty Tiến Hòa', 'Công ty VSN', '15 tấn', ['TIENHOA', 'BMPY']],
  ['VC-NSP', 'Cảng Cát Lái', 'Công ty VSNNT', '40FT', ['VSNNT']],
];
const DRIVERS: [string, string, string][] = [
  ['Trần Văn Bình', '0909111222', '51C-325.45'], ['Lê Văn Cường', '0933222333', '72C-025.89'], ['Phạm Minh Đức', '0912345678', '51D-482.69'],
  ['Nguyễn Hữu Phước', '0987654321', '77H-035.18'], ['Đào Trọng Đại', '0944567890', '50H-394.83'],
];

/** Sinh số giả ngẫu nhiên lặp lại được (dữ liệu mẫu giống nhau mỗi lần nạp) */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

export async function runSeed(db: Db) {
  const has = await db.selectFrom('Location').select('Id').executeTakeFirst();
  if (has) {
    console.log('Dữ liệu mẫu: database đã có danh mục, bỏ qua.');
    return;
  }
  console.log('Nạp dữ liệu mẫu...');
  const by = 'seed';
  const now = today();
  const year = now.slice(0, 4);

  await db.transaction().execute(async (trx) => {
    const exists = (table: 'Location' | 'CostType' | 'Carrier') => async (code: string) => !!(await trx.selectFrom(table).select('Id').where('Code', '=', code).executeTakeFirst());
    const loc = new Map<string, number>();
    for (const n of LOCATIONS) {
      const r = await trx.insertInto('Location').values({ Code: await nextCatalogCode(trx, 'DD', exists('Location')), Name: n, CreatedBy: by, UpdatedBy: by }).output('inserted.Id').executeTakeFirstOrThrow();
      loc.set(n, r.Id);
    }
    const costType = new Map<string, number>();
    for (const n of COST_TYPES) {
      const r = await trx.insertInto('CostType').values({ Code: await nextCatalogCode(trx, 'CP', exists('CostType')), Name: n, CreatedBy: by, UpdatedBy: by }).output('inserted.Id').executeTakeFirstOrThrow();
      costType.set(n, r.Id);
    }
    const carrier = new Map<string, number>();
    for (const [n, tax] of CARRIERS) {
      const r = await trx
        .insertInto('Carrier')
        .values({ Code: await nextCatalogCode(trx, 'NCC', exists('Carrier')), Name: n, TaxCode: tax, CreatedBy: by, UpdatedBy: by })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      carrier.set(n, r.Id);
    }
    const customers: number[] = [];
    for (const [c, n] of CUSTOMERS) {
      const r = await trx.insertInto('Customer').values({ Code: c, Name: n, CreatedBy: by, UpdatedBy: by }).output('inserted.Id').executeTakeFirstOrThrow();
      customers.push(r.Id);
    }
    const unit = new Map<string, number>();
    for (const [c, n] of UNITS) {
      const r = await trx.insertInto('AccountingUnit').values({ Code: c, Name: n, CreatedBy: by, UpdatedBy: by }).output('inserted.Id').executeTakeFirstOrThrow();
      unit.set(c, r.Id);
    }

    const invoiceCompanies: number[] = [];
    for (const [c, n, tax] of INVOICE_COMPANIES) {
      const r = await trx.insertInto('InvoiceCompany').values({ Code: c, Name: n, TaxCode: tax, CreatedBy: by, UpdatedBy: by }).output('inserted.Id').executeTakeFirstOrThrow();
      invoiceCompanies.push(r.Id);
    }

    // Báo giá đã duyệt: mỗi nhà cung cấp một báo giá hiệu lực từ đầu năm
    const cards = new Map<string, number>();
    for (const [ncc, from, to, km, cap, price, costs] of ROUTES) {
      let cardId = cards.get(ncc);
      if (!cardId) {
        const r = await trx
          .insertInto('RateCard')
          .values({
            CarrierId: carrier.get(ncc)!,
            ValidFrom: `${year}-01-01`,
            ValidTo: null,
            Note: `Báo giá ${ncc} năm ${year}`,
            Status: RateCardStatus.APPROVED,
            ApprovedBy: by,
            ApprovedAt: new Date(),
            CreatedBy: by,
            UpdatedBy: by,
          })
          .output('inserted.Id')
          .executeTakeFirstOrThrow();
        cardId = r.Id;
        cards.set(ncc, cardId);
      }
      const n = (await trx.selectFrom('RateCardRoute').select('Id').where('RateCardId', '=', cardId).execute()).length;
      await trx.insertInto('RateCardRoute').values({ RateCardId: cardId, LineNo: n + 1, FromLocationId: loc.get(from)!, ToLocationId: loc.get(to)!, Km: km, Capacity: cap, Price: price }).execute();
      const existingCosts = await trx.selectFrom('RateCardCost').select('Id').where('RateCardId', '=', cardId).where('FromLocationId', '=', loc.get(from)!).where('ToLocationId', '=', loc.get(to)!).execute();
      if (existingCosts.length) continue;
      for (const [i, [type, stop, p]] of costs.entries()) {
        await trx
          .insertInto('RateCardCost')
          .values({ RateCardId: cardId, LineNo: i + 1, FromLocationId: loc.get(from)!, ToLocationId: loc.get(to)!, StopLocationId: stop ? loc.get(stop)! : null, CostTypeId: costType.get(type)!, Price: p })
          .execute();
      }
    }

    // Người dùng mẫu: điều phối, người yêu cầu (mật khẩu như admin)
    const password = await hashPassword(env.adminPassword.length >= 8 ? env.adminPassword : 'Admin@123');
    const dispatcher = await trx
      .insertInto('SysUser')
      .values({ Username: 'dieuphoi', FullName: 'Nguyễn Văn Điều', Phone: '0901234567', Department: 'Logistics', Role: 'DISPATCHER', IsActive: true, PasswordHash: password })
      .output(['inserted.Id', 'inserted.FullName', 'inserted.Username'])
      .executeTakeFirstOrThrow();
    const requesters: { Id: number; FullName: string; Username: string; Phone: string | null }[] = [];
    for (const [u, n, p, d] of [
      ['yeucau', 'Trần Thị An', '0912000111', 'Kế hoạch'],
      ['yeucau2', 'Lê Văn Cảnh', '0912000222', 'Kho NPL'],
    ]) {
      requesters.push(
        await trx
          .insertInto('SysUser')
          .values({ Username: u, FullName: n, Phone: p, Department: d, Role: 'REQUESTER', IsActive: true, PasswordHash: password })
          .output(['inserted.Id', 'inserted.FullName', 'inserted.Username', 'inserted.Phone'])
          .executeTakeFirstOrThrow(),
      );
    }

    const rand = rng(2026);
    const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];

    /** Tạo một yêu cầu book xe với các dòng cùng tuyến, trạng thái header và dòng cho trước */
    async function booking(date: string, from: string, to: string, nLines: number, status: number, lineStatus: number) {
      const req = pick(requesters);
      const code = await nextDocCode(trx, 'YC', date);
      const priority = 1 + Math.floor(rand() * 3);
      const b = await trx
        .insertInto('BookingRequest')
        .values({ Code: code, RequesterId: req.Id, RequesterName: req.FullName, RequestDate: date, Priority: priority, Status: status, Phone: req.Phone, Note: pick(['Hàng gấp', 'NPL sản xuất', 'TP xuất khẩu', null, 'Giao trong giờ hành chính']), CreatedBy: req.Username, UpdatedBy: req.Username })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      const lines: { id: number; volume: number; weight: number }[] = [];
      for (let i = 0; i < nLines; i++) {
        const volume = Math.round((2 + rand() * 18) * 10) / 10;
        const weight = Math.round(volume * (120 + rand() * 80));
        const l = await trx
          .insertInto('BookingRequestLine')
          .values({
            BookingRequestId: b.Id,
            LineNo: i + 1,
            FromLocationId: loc.get(from)!,
            ToLocationId: loc.get(to)!,
            Packages: 10 + Math.floor(rand() * 200),
            WeightKg: weight,
            VolumeM3: volume,
            CustomerId: pick(customers),
            Priority: priority,
            ReadyDate: date,
            ExpectedDate: addDays(date, 1 + Math.floor(rand() * 3)),
            ReceiverName: pick(['Phạm Văn Dũng', 'Hoàng Thị Em', 'Nguyễn Văn Phúc', null]),
            ReceiverPhone: pick(['0905333444', '0906444555', null]),
            Status: lineStatus,
          })
          .output('inserted.Id')
          .executeTakeFirstOrThrow();
        lines.push({ id: l.Id, volume, weight });
      }
      return { id: b.Id, lines };
    }

    /** Tạo chuyến cho các dòng, tính tiền theo báo giá như TripService */
    async function trip(date: string, plan: (typeof TRIP_PLANS)[number], status: number, lines: { id: number; volume: number; weight: number }[], fuel: boolean) {
      const [ncc, from, to, cap, units] = plan;
      const route = ROUTES.find((r) => r[0] === ncc && r[1] === from && r[2] === to && r[4] === cap)!;
      const costs = route[6].map(([type, stop, p]) => ({ type, stop, price: p }));
      const fuelInputs = lines.map(() => (fuel ? { daily: 21_500 + Math.round(rand() * 2_000), quoted: 21_000, liters: 40 + Math.round(rand() * 60) } : null));
      const calc = calcTrip(
        route[5],
        lines.map((l, i) => ({ volumeM3: l.volume, weightKg: l.weight, dailyFuelPrice: fuelInputs[i]?.daily ?? null, quotedFuelPrice: fuelInputs[i]?.quoted ?? null, fuelLiters: fuelInputs[i]?.liters ?? null })),
        costs.map((c) => c.price),
      );
      const [driver, phone, plate] = pick(DRIVERS);
      const t = await trx
        .insertInto('Trip')
        .values({
          Code: await nextDocCode(trx, 'VC', date),
          CreatorId: dispatcher.Id,
          CreatorName: dispatcher.FullName,
          TripDate: date,
          Status: status,
          CarrierId: carrier.get(ncc)!,
          DriverName: driver,
          DriverPhone: phone,
          PlateNo: plate,
          FromLocationId: loc.get(from)!,
          ToLocationId: loc.get(to)!,
          Capacity: cap,
          Km: route[3],
          FreightPrice: route[5],
          RateCardId: cards.get(ncc)!,
          PickupDate: date,
          DropDate: addDays(date, 1),
          InvoiceNo: status === TripStatus.RECEIVED ? `HD${date.replace(/-/g, '').slice(2)}${Math.floor(rand() * 90 + 10)}` : null,
          InvoiceCompanyId: status === TripStatus.RECEIVED ? pick(invoiceCompanies) : null,
          Note: null,
          CostTotal: calc.costTotal,
          SurchargeTotal: calc.surchargeTotal,
          TotalAmount: calc.totalAmount,
          CreatedBy: dispatcher.Username,
          UpdatedBy: dispatcher.Username,
        })
        .output('inserted.Id')
        .executeTakeFirstOrThrow();
      for (const [i, l] of lines.entries()) {
        const c = calc.bookings[i];
        await trx
          .insertInto('TripBooking')
          .values({
            TripId: t.Id,
            BookingLineId: l.id,
            LineNo: i + 1,
            PickupDate: date,
            DropDate: addDays(date, 1),
            DailyFuelPrice: fuelInputs[i]?.daily ?? null,
            QuotedFuelPrice: fuelInputs[i]?.quoted ?? null,
            FuelLiters: fuelInputs[i]?.liters ?? null,
            RouteQuota: c.routeQuota,
            IncreaseRate: c.increaseRate,
            SurchargeAmount: c.surchargeAmount,
            AccountingUnitId: unit.get(units[i % units.length]) ?? null,
            AllocatedAmount: c.allocatedAmount,
          })
          .execute();
      }
      for (const [i, c] of costs.entries()) {
        await trx
          .insertInto('TripCost')
          .values({
            TripId: t.Id,
            LineNo: i + 1,
            FromLocationId: loc.get(from)!,
            ToLocationId: loc.get(to)!,
            StopLocationId: c.stop ? loc.get(c.stop)! : null,
            CostTypeId: costType.get(c.type)!,
            Price: c.price,
            PickupDate: date,
            DropDate: addDays(date, 1),
            Amount: c.price,
            Note: null,
            IsManual: false,
          })
          .execute();
      }
    }

    // Chuyến đã nhận hàng rải các tháng từ đầu năm đến tháng trước
    const month = Number(now.slice(5, 7));
    for (let m = 1; m < month; m++) {
      const n = 4 + Math.floor(rand() * 5);
      for (let k = 0; k < n; k++) {
        const plan = pick(TRIP_PLANS);
        const day = `${year}-${String(m).padStart(2, '0')}-${String(1 + Math.floor(rand() * 27)).padStart(2, '0')}`;
        const b = await booking(addDays(day, -1), plan[1], plan[2], plan[4].length, BookingStatus.DONE, LineStatus.RECEIVED);
        await trip(day, plan, TripStatus.RECEIVED, b.lines, plan[0] === 'MTV TĐ' || rand() < 0.2);
      }
    }
    // Tháng này: một chuyến đã nhận, một chuyến đang booking, các yêu cầu đang chờ xác nhận để thử "Lấy dữ liệu"
    const d1 = addDays(now, -5);
    const b1 = await booking(addDays(d1, -1), 'Công ty VSN', 'Công ty VDC', 1, BookingStatus.DONE, LineStatus.RECEIVED);
    await trip(d1, TRIP_PLANS[0], TripStatus.RECEIVED, b1.lines, false);
    const d2 = addDays(now, -1);
    const b2 = await booking(addDays(d2, -1), 'Công ty VSN', 'Công ty VSNPY', 2, BookingStatus.CONFIRMED, LineStatus.CONFIRMED);
    await trip(d2, TRIP_PLANS[7], TripStatus.BOOKING, b2.lines, true);
    await booking(now, 'Công ty VSN', 'Công ty VDC', 2, BookingStatus.WAITING, LineStatus.WAITING);
    await booking(now, 'Công ty VSN', 'Công ty VDC', 1, BookingStatus.WAITING, LineStatus.WAITING);
    await booking(now, 'Cảng Cát Lái', 'Công ty VSN', 2, BookingStatus.WAITING, LineStatus.WAITING);
    await booking(now, 'Công ty VSN', 'Công ty VSNPY', 1, BookingStatus.WAITING, LineStatus.WAITING);
    await booking(now, 'Công ty VSN', 'Công ty VAC', 1, BookingStatus.NEW, LineStatus.NEW);
  });
  console.log('Đã nạp dữ liệu mẫu. Tài khoản mẫu: dieuphoi (điều phối), yeucau, yeucau2 (người yêu cầu); mật khẩu như admin.');
}

if (require.main === module) {
  const db = createDb<Database>(env.db.name, { failFast: true });
  runSeed(db)
    .catch((e) => {
      console.error(`Lỗi nạp dữ liệu mẫu: ${(e as Error).message}`);
      process.exitCode = 1;
    })
    .finally(() => void db.destroy());
}
