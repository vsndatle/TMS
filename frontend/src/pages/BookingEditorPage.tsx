import { Alert, Center, Group, Loader, Text, TextInput } from '@mantine/core';
import { IconDeviceFloppy, IconList, IconLock, IconPlus, IconSend, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DateField } from '../components/DateField';
import { FieldHint } from '../components/FieldHint';
import { SheetGrid, sheetDate, sheetDecimal, sheetNumber, sheetReadonly, sheetText, type SheetColumn } from '../components/SheetGrid';
import { sheetCatalog, sheetFixed } from '../components/sheetColumns';
import { ToolButton, ToolSep, Toolbar, useToolHotkeys } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { OptionSelect, Panel, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { BOOKING_STATUS, BOOKING_USER_STATUSES, LINE_STATUS, PRIORITY, TRIP_NEW, TRIP_STATUS, toOptions } from '../lib/constants';
import { fmtNum, todayStr } from '../lib/format';
import { useLeaveGuard } from '../lib/leaveGuard';
import { isDispatcher, useSession } from '../lib/session';

/** Chuyến đang chứa dòng: tối đa một chuyến đã xác nhận (xếp trước), có thể thêm các chuyến Tạo mới */
interface LineTrip {
  id: number;
  code: string;
  status: number;
}
interface LineDetail {
  id: number;
  fromLocationId: number;
  toLocationId: number;
  packages: number;
  weightKg: number;
  volumeM3: number;
  customerId: number;
  priority: number | null;
  readyDate: string | null;
  expectedDate: string | null;
  receiverName: string | null;
  receiverPhone: string | null;
  status: number;
  trips: LineTrip[];
}
interface BookingDetail {
  id: number;
  code: string;
  requesterId: number;
  requesterName: string;
  requestDate: string;
  priority: number | null;
  status: number;
  phone: string | null;
  note: string | null;
  version: number;
  locked: boolean;
  canEdit: boolean;
  lines: LineDetail[];
}

/** Một dòng của lưới Chi tiết giao nhận */
interface Line {
  key: number;
  id?: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  packages: number | null;
  weightKg: number | null;
  volumeM3: number | null;
  customerId: number | null;
  priority: number | null;
  readyDate: string | null;
  expectedDate: string | null;
  receiverName: string;
  receiverPhone: string;
  status?: number;
  trips?: LineTrip[];
}
interface Form {
  requestDate: string | null;
  priority: number | null;
  status: number;
  phone: string;
  note: string;
  lines: Line[];
}

let seq = 1;
/** Dòng mới: nơi đi, nơi đến, khách hàng, ngày, người nhận theo dòng cuối cho nhanh; mức độ ưu tiên theo header */
const emptyLine = (prev: Line | undefined, priority: number | null): Line => ({
  key: seq++,
  fromLocationId: prev?.fromLocationId ?? null,
  toLocationId: prev?.toLocationId ?? null,
  packages: null,
  weightKg: null,
  volumeM3: null,
  customerId: prev?.customerId ?? null,
  priority,
  readyDate: prev?.readyDate ?? null,
  expectedDate: prev?.expectedDate ?? null,
  receiverName: prev?.receiverName ?? '',
  receiverPhone: prev?.receiverPhone ?? '',
});

const prioOptions = toOptions(PRIORITY);
const sum = (lines: Line[], k: 'packages' | 'weightKg' | 'volumeM3') => lines.reduce((s, l) => s + (l[k] ?? 0), 0);

export function BookingEditorPage() {
  const { id } = useParams();
  const bookingId = id ? Number(id) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const dispatcher = isDispatcher(user);
  const locations = useCatalog('locations');
  const customers = useCatalog('customers');

  const detail = useQuery({ queryKey: ['booking', bookingId], queryFn: () => api<BookingDetail>(`/bookings/${bookingId}`), enabled: !!bookingId });
  const d = detail.data;
  const [form, setForm] = useState<Form | null>(bookingId ? null : { requestDate: todayStr(), priority: 2, status: 1, phone: user?.phone ?? '', note: '', lines: [emptyLine(undefined, 2)] });
  // Đã sửa từ lúc mở hoặc lưu gần nhất: rời màn, tải lại trang thì hỏi lại (như MES)
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(dirty);

  useEffect(() => {
    if (!d) return;
    setForm({
      requestDate: d.requestDate,
      priority: d.priority,
      status: d.status,
      phone: d.phone ?? '',
      note: d.note ?? '',
      lines: d.lines.map((l) => ({ ...l, key: seq++, receiverName: l.receiverName ?? '', receiverPhone: l.receiverPhone ?? '' })),
    });
    setDirty(false);
  }, [d]);

  const canEdit = !d || d.canEdit;
  const locked = !!d?.locked;
  const linesEditable = canEdit && !locked;
  const edit = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setDirty(true);
  };

  // Cột của lưới chỉ dựng lại khi danh mục hoặc quyền sửa đổi, không theo từng phím gõ (lưới xử lý lại cả lưới khi cột đổi)
  const columns = useMemo<SheetColumn<Line>[]>(() => {
    const ro = !linesEditable;
    const cols: SheetColumn<Line>[] = [
      sheetCatalog<Line>('fromLocationId', 'Nơi đi', locations, { required: true, disabled: ro }),
      sheetCatalog<Line>('toLocationId', 'Nơi đến', locations, { required: true, disabled: ro }),
      sheetNumber<Line>('packages', 'Số kiện', { disabled: ro, minWidth: 90 }),
      sheetDecimal<Line>('weightKg', 'Trọng lượng (kg)', { decimals: 3, disabled: ro, minWidth: 120 }),
      sheetDecimal<Line>('volumeM3', 'Số khối (m³)', { decimals: 3, disabled: ro, minWidth: 110 }),
      sheetCatalog<Line>('customerId', 'Khách hàng', customers, { required: true, disabled: ro, minWidth: 200 }),
      sheetFixed<Line>('priority', 'Mức độ ưu tiên', prioOptions, { disabled: ro, minWidth: 130 }),
      sheetDate<Line>('readyDate', 'Ngày xong hàng', { disabled: ro }),
      sheetDate<Line>('expectedDate', 'Ngày mong muốn hàng về', { disabled: ro, minWidth: 130 }),
      sheetText<Line>('receiverName', 'Người nhận hàng', { disabled: ro, minWidth: 150 }),
      sheetText<Line>('receiverPhone', 'SĐT người nhận', { disabled: ro, minWidth: 120 }),
    ];
    if (!bookingId) return cols;
    return [
      ...cols,
      // Cột hệ thống điền nằm cuối, chỉ xem (xám)
      sheetReadonly<Line>('Trạng thái', (r) => <StatusBadge map={LINE_STATUS} value={r.status ?? null} />, (r) => (r.status ? (LINE_STATUS[r.status]?.label ?? null) : null), {
        minWidth: 140,
      }),
      sheetReadonly<Line>(
        'Chuyến',
        (r) => (
          <Group gap={6} wrap="nowrap">
            {(r.trips ?? []).map((t) => {
              const text = `${t.code}${t.status === TRIP_NEW ? ' (nháp)' : ''}`;
              const tip = `Chuyến ${TRIP_STATUS[t.status]?.label ?? ''}${t.status === TRIP_NEW ? ': chưa xác nhận' : ''}`;
              return dispatcher ? (
                <Text key={t.id} component={Link} to={`/trips/${t.id}`} size="sm" c={t.status === TRIP_NEW ? 'dimmed' : 'blue'} title={tip}>
                  {text}
                </Text>
              ) : (
                <Text key={t.id} size="sm" c={t.status === TRIP_NEW ? 'dimmed' : undefined} title={tip} span>
                  {text}
                </Text>
              );
            })}
          </Group>
        ),
        (r) => (r.trips ?? []).map((t) => t.code).join(', ') || null,
        { minWidth: 130 },
      ),
    ];
  }, [linesEditable, locations, customers, bookingId, dispatcher]);

  const save = useMutation({
    mutationFn: async (status: number) => {
      if (!form) return null;
      if (!form.requestDate) throw new Error('Chưa nhập ngày yêu cầu.');
      if (!form.lines.length) throw new Error('Vui lòng thêm chi tiết giao nhận.');
      const lines = form.lines.map((l, i) => {
        if (!l.fromLocationId || !l.toLocationId || !l.customerId) throw new Error(`Chi tiết giao nhận dòng ${i + 1}: nhập đủ nơi đi, nơi đến, khách hàng (ô vàng).`);
        return {
          id: l.id,
          fromLocationId: l.fromLocationId,
          toLocationId: l.toLocationId,
          packages: l.packages ?? 0,
          weightKg: l.weightKg ?? 0,
          volumeM3: l.volumeM3 ?? 0,
          customerId: l.customerId,
          priority: l.priority,
          readyDate: l.readyDate,
          expectedDate: l.expectedDate,
          receiverName: l.receiverName,
          receiverPhone: l.receiverPhone,
        };
      });
      const body = { requestDate: form.requestDate, priority: form.priority, status, phone: form.phone, note: form.note, lines, version: d?.version };
      if (bookingId) {
        await api(`/bookings/${bookingId}`, { method: 'PUT', body });
        return null;
      }
      return api<{ id: number; code: string }>('/bookings', { method: 'POST', body });
    },
    onSuccess: (created) => {
      setDirty(false);
      notifyOk(created ? `Đã tạo yêu cầu ${created.code}.` : 'Đã lưu.');
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (created) navigate(`/bookings/${created.id}`, { replace: true });
      else void detail.refetch();
    },
    onError: notifyError,
  });

  const remove = useMutation({
    mutationFn: () => api(`/bookings/${bookingId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDirty(false);
      notifyOk('Đã xóa yêu cầu.');
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      navigate('/bookings');
    },
    onError: notifyError,
  });

  // Ctrl+S: lưu giữ nguyên trạng thái đang chọn (như nút Lưu)
  useToolHotkeys({ save: form && (!d || d.canEdit) && !save.isPending ? () => save.mutate(form.status) : null });

  if (bookingId && detail.isError) {
    return (
      <Alert color="red" title="Không mở được yêu cầu">
        {(detail.error as Error).message}
      </Alert>
    );
  }
  if (!form) {
    return (
      <Center h={300}>
        <Loader />
      </Center>
    );
  }

  /** Đổi ưu tiên ở header: dòng đang theo ưu tiên cũ của header (hoặc trống) đổi theo; dòng đã chọn khác giữ nguyên */
  const setHeaderPriority = (priority: number | null) => {
    const prev = form.priority;
    edit({ priority, lines: linesEditable ? form.lines.map((l) => (l.priority === prev || l.priority === null ? { ...l, priority } : l)) : form.lines });
  };
  const statusOptions = toOptions(BOOKING_STATUS, BOOKING_USER_STATUSES.includes(form.status) ? BOOKING_USER_STATUSES : [form.status]);

  const delReason = !d ? 'Yêu cầu chưa lưu.' : !canEdit ? 'Bạn chỉ xem được yêu cầu này.' : locked ? 'Yêu cầu đã được xếp chuyến: gỡ các dòng khỏi chuyến trước khi xóa.' : null;
  const sendReason = !canEdit ? 'Bạn chỉ xem được yêu cầu này.' : locked || form.status !== 1 ? 'Chỉ gửi được yêu cầu đang Tạo mới.' : null;

  return (
    <WorkPage
      scroll
      title={d ? `Yêu cầu book xe ${d.code}` : 'Thêm yêu cầu book xe'}
      subtitle="Người yêu cầu nhập thông tin chung và chi tiết giao nhận, Lưu (Ctrl+S) để giữ ở trạng thái Tạo mới, Gửi điều phối để chuyển Chờ xác nhận cho bộ phận điều phối xếp chuyến."
      meta={d && <StatusBadge map={BOOKING_STATUS} value={d.status} />}
      toolbar={
        <Toolbar label="Thao tác với yêu cầu book xe" end={dirty ? <Text size="sm" c="orange.8">Có thay đổi chưa lưu</Text> : undefined}>
          <ToolButton icon={IconList} to="/bookings">
            Danh sách
          </ToolButton>
          <ToolButton icon={IconPlus} tone="blue" to="/bookings/new">
            Thêm mới
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconDeviceFloppy} primary blockedReason={canEdit ? null : 'Bạn chỉ xem được yêu cầu này.'} loading={save.isPending && save.variables === form.status} onClick={() => save.mutate(form.status)} shortcut="Ctrl+S">
            Lưu
          </ToolButton>
          <ToolButton
            icon={IconSend}
            blockedReason={sendReason}
            tip="Lưu và chuyển trạng thái Chờ xác nhận để bộ phận điều phối xếp chuyến"
            loading={save.isPending && save.variables === 2 && form.status !== 2}
            onClick={() => save.mutate(2)}
          >
            Gửi điều phối
          </ToolButton>
          <ToolButton icon={IconTrash} tone="red" blockedReason={delReason} loading={remove.isPending} onClick={() => d && confirmDelete(`yêu cầu ${d.code}`, () => remove.mutate())}>
            Xóa
          </ToolButton>
        </Toolbar>
      }
    >
      {locked && (
        <Alert color="blue" icon={<IconLock size={18} />}>
          Yêu cầu đã được xếp chuyến: chi tiết giao nhận và trạng thái do chuyến vận chuyển quản lý. Chỉ sửa được mức độ ưu tiên, số điện thoại, ghi chú.
          {dispatcher && ' Muốn đổi chi tiết, hãy gỡ dòng khỏi chuyến trước.'}
        </Alert>
      )}
      {!canEdit && (
        <Alert color="gray">
          Bạn chỉ xem được yêu cầu này (người tạo: {d?.requesterName}).
        </Alert>
      )}
      <Panel title="Thông tin chung">
        {/* Đầu phiếu như MES: lưới 8 cột thẳng hàng, ô theo thứ tự nhập; ô do hệ thống điền (mã, người yêu cầu) xám, chỉ đọc */}
        <div className="form-head-wrap">
          <div className="form-head">
            <TextInput label="Mã yêu cầu" value={d?.code ?? ''} placeholder="Tự sinh khi lưu" readOnly className="field-readonly" />
            <DateField label="Ngày yêu cầu" required clearable={false} value={form.requestDate} onChange={(v) => edit({ requestDate: v || null })} disabled={!linesEditable} />
            <FieldHint hint={linesEditable ? 'Đổi ở đây thì các dòng chi tiết đang theo mức của đầu phiếu đổi theo; dòng đã chọn mức khác giữ nguyên.' : undefined}>
              <OptionSelect label="Mức độ ưu tiên" clearable data={prioOptions} value={form.priority ? String(form.priority) : null} onChange={(v) => setHeaderPriority(v ? Number(v) : null)} disabled={!canEdit} />
            </FieldHint>
            <FieldHint hint={locked ? 'Cập nhật theo chuyến vận chuyển.' : 'Tạo mới: còn sửa. Chờ xác nhận: gửi cho điều phối xếp chuyến.'}>
              <OptionSelect className="fh-2" label="Trạng thái" data={statusOptions} value={String(form.status)} onChange={(v) => v && edit({ status: Number(v) })} disabled={!linesEditable} />
            </FieldHint>
            <TextInput label="Số điện thoại" maxLength={30} value={form.phone} onChange={(e) => edit({ phone: e.currentTarget.value })} disabled={!canEdit} />
            <TextInput className="fh-2 field-readonly" label="Người yêu cầu" value={d?.requesterName ?? user?.fullName ?? ''} readOnly />
            <TextInput className="fh-all" label="Ghi chú" placeholder="Nhập ghi chú (nếu có)" maxLength={1000} value={form.note} onChange={(e) => edit({ note: e.currentTarget.value })} disabled={!canEdit} />
          </div>
        </div>
      </Panel>
      <Panel title={`Chi tiết giao nhận (${form.lines.length})`}>
        <div>
          {linesEditable ? (
            <SheetGrid
              label="Chi tiết giao nhận"
              fitRows={14}
              value={form.lines}
              onChange={(lines) => edit({ lines })}
              columns={columns}
              rowKey={(l) => l.key}
              createRow={() => emptyLine(form.lines[form.lines.length - 1], form.priority)}
              duplicateRow={(l) => ({ ...l, key: seq++, id: undefined, status: undefined, trips: [] })}
              frozen={2}
              footer={<Totals lines={form.lines} />}
              hint={
                <>
                  Ô vàng bắt buộc. Ô chọn: bấm vào ô rồi gõ tên hoặc mã (không cần dấu), Enter chọn. Dán từ Excel: chọn ô đầu rồi Ctrl+V (nơi đi, khách hàng dán theo tên
                  hoặc mã). Kéo ô vuông nhỏ ở góc vùng chọn để điền xuống; chuột phải để chèn, nhân bản, xóa dòng. Ngày gõ dd/mm/yyyy.
                </>
              }
            />
          ) : (
            <SheetGrid
              label="Chi tiết giao nhận"
              fitRows={14}
              value={form.lines}
              onChange={() => undefined}
              columns={columns}
              rowKey={(l) => l.key}
              frozen={2}
              empty="Yêu cầu chưa có dòng chi tiết."
              footer={<Totals lines={form.lines} />}
              hint="Chỉ xem: chép được ra Excel (chọn vùng rồi Ctrl+C)."
            />
          )}
        </div>
      </Panel>
    </WorkPage>
  );
}

/** Tổng số kiện, trọng lượng, số khối của các dòng đang nhập, cộng lại mỗi phím gõ */
function Totals({ lines }: { lines: Line[] }) {
  return (
    <div className="sheet-totals" aria-live="polite">
      <span>
        Tổng số kiện <output>{fmtNum(sum(lines, 'packages'))}</output>
      </span>
      <span>
        Tổng trọng lượng (kg) <output>{fmtNum(sum(lines, 'weightKg'))}</output>
      </span>
      <span>
        Tổng số khối (m³) <output>{fmtNum(sum(lines, 'volumeM3'))}</output>
      </span>
    </div>
  );
}
