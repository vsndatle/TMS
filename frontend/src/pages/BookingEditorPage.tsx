import { ActionIcon, Alert, Button, Center, Grid, Group, Loader, NumberInput, ScrollArea, Select, Text, TextInput, Textarea, Tooltip } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconArrowLeft, IconCopy, IconDeviceFloppy, IconLock, IconPlus, IconSend, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IdSelect, PageHeader, Panel, StatusBadge, confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { BOOKING_STATUS, BOOKING_USER_STATUSES, LINE_STATUS, PRIORITY, TRIP_NEW, TRIP_STATUS, toOptions } from '../lib/constants';
import { fmtNum, toNum, todayStr } from '../lib/format';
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

interface Line {
  key: number;
  id?: number;
  fromLocationId: number | null;
  toLocationId: number | null;
  packages: number | string;
  weightKg: number | string;
  volumeM3: number | string;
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
/** Dòng mới: nơi đi, nơi đến, khách hàng, ngày theo dòng trên cho nhanh; mức độ ưu tiên theo header */
const emptyLine = (prev: Line | undefined, priority: number | null): Line => ({
  key: seq++,
  fromLocationId: prev?.fromLocationId ?? null,
  toLocationId: prev?.toLocationId ?? null,
  packages: '',
  weightKg: '',
  volumeM3: '',
  customerId: prev?.customerId ?? null,
  priority,
  readyDate: prev?.readyDate ?? null,
  expectedDate: prev?.expectedDate ?? null,
  receiverName: prev?.receiverName ?? '',
  receiverPhone: prev?.receiverPhone ?? '',
});

const prioOptions = toOptions(PRIORITY);

export function BookingEditorPage() {
  const { id } = useParams();
  const bookingId = id ? Number(id) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const locations = useCatalog('locations');
  const customers = useCatalog('customers');

  const detail = useQuery({ queryKey: ['booking', bookingId], queryFn: () => api<BookingDetail>(`/bookings/${bookingId}`), enabled: !!bookingId });
  const d = detail.data;
  const [form, setForm] = useState<Form | null>(bookingId ? null : { requestDate: todayStr(), priority: 2, status: 1, phone: user?.phone ?? '', note: '', lines: [emptyLine(undefined, 2)] });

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
  }, [d]);

  const canEdit = !d || d.canEdit;
  const locked = !!d?.locked;
  const linesEditable = canEdit && !locked;

  const save = useMutation({
    mutationFn: async (status: number) => {
      if (!form) return null;
      if (!form.requestDate) throw new Error('Chưa nhập ngày yêu cầu.');
      if (!form.lines.length) throw new Error('Vui lòng thêm chi tiết giao nhận.');
      const lines = form.lines.map((l, i) => {
        if (!l.fromLocationId || !l.toLocationId || !l.customerId) throw new Error(`Chi tiết giao nhận dòng ${i + 1}: nhập đủ nơi đi, nơi đến, khách hàng.`);
        return {
          id: l.id,
          fromLocationId: l.fromLocationId,
          toLocationId: l.toLocationId,
          packages: Math.round(toNum(l.packages) ?? 0),
          weightKg: toNum(l.weightKg) ?? 0,
          volumeM3: toNum(l.volumeM3) ?? 0,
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
      notifyOk('Đã xóa yêu cầu.');
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      navigate('/bookings');
    },
    onError: notifyError,
  });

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

  const setLine = (key: number, patch: Partial<Line>) => setForm({ ...form, lines: form.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  /** Đổi ưu tiên ở header: dòng đang theo ưu tiên cũ của header (hoặc trống) đổi theo; dòng đã chọn khác giữ nguyên */
  const setHeaderPriority = (priority: number | null) => {
    const prev = form.priority;
    setForm({
      ...form,
      priority,
      lines: linesEditable ? form.lines.map((l) => (l.priority === prev || l.priority === null ? { ...l, priority } : l)) : form.lines,
    });
  };
  const statusOptions = toOptions(BOOKING_STATUS, BOOKING_USER_STATUSES.includes(form.status) ? BOOKING_USER_STATUSES : [form.status]);
  const locOpts = locations.options(form.lines.flatMap((l) => [l.fromLocationId, l.toLocationId]));
  const custOpts = customers.options(form.lines.map((l) => l.customerId));
  const total = (k: 'packages' | 'weightKg' | 'volumeM3') => form.lines.reduce((s, l) => s + (toNum(l[k]) ?? 0), 0);

  return (
    <>
      <PageHeader
        title={d ? `Yêu cầu book xe ${d.code}` : 'Thêm yêu cầu book xe'}
        crumb="Danh mục chức năng / Yêu cầu book xe"
        actions={
          <>
            <Button variant="default" component={Link} to="/bookings" leftSection={<IconArrowLeft size={16} />}>
              Danh sách
            </Button>
            {d && canEdit && !locked && (
              <Button variant="light" color="red" leftSection={<IconTrash size={16} />} onClick={() => confirmDelete(`yêu cầu ${d.code}`, () => remove.mutate())}>
                Xóa
              </Button>
            )}
            {canEdit && (
              <Button variant={form.status === 1 ? 'light' : 'filled'} leftSection={<IconDeviceFloppy size={16} />} loading={save.isPending} onClick={() => save.mutate(form.status)}>
                Lưu
              </Button>
            )}
            {canEdit && !locked && form.status === 1 && (
              <Tooltip label="Lưu và chuyển trạng thái Chờ xác nhận để bộ phận điều phối xếp chuyến">
                <Button leftSection={<IconSend size={16} />} loading={save.isPending} onClick={() => save.mutate(2)}>
                  Gửi điều phối
                </Button>
              </Tooltip>
            )}
          </>
        }
      />
      {locked && (
        <Alert color="blue" icon={<IconLock size={18} />} mb="md">
          Yêu cầu đã được xếp chuyến: chi tiết giao nhận và trạng thái do chuyến vận chuyển quản lý. Chỉ sửa được mức độ ưu tiên, số điện thoại, ghi chú.
          {isDispatcher(user) && ' Muốn đổi chi tiết, hãy gỡ dòng khỏi chuyến trước.'}
        </Alert>
      )}
      {!canEdit && (
        <Alert color="gray" mb="md">
          Bạn chỉ xem được yêu cầu này (người tạo: {d?.requesterName}).
        </Alert>
      )}
      <Panel title="Thông tin chung">
        <Grid>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Mã yêu cầu" value={d?.code ?? '(Tự động)'} disabled />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Người yêu cầu" value={d?.requesterName ?? user?.fullName ?? ''} disabled />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <DateInput label="Ngày yêu cầu" required valueFormat="DD/MM/YYYY" value={form.requestDate} onChange={(v) => setForm({ ...form, requestDate: v })} disabled={!linesEditable} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <Select
              label="Mức độ ưu tiên"
              clearable
              data={prioOptions}
              value={form.priority ? String(form.priority) : null}
              onChange={(v) => setHeaderPriority(v ? Number(v) : null)}
              disabled={!canEdit}
              description={linesEditable ? 'Đổi ở đây thì các dòng đang theo header đổi theo' : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <Select
              label="Trạng thái"
              data={statusOptions}
              value={String(form.status)}
              onChange={(v) => v && setForm({ ...form, status: Number(v) })}
              disabled={!linesEditable}
              allowDeselect={false}
              description={locked ? 'Cập nhật theo chuyến vận chuyển' : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <TextInput label="Số điện thoại" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.currentTarget.value })} disabled={!canEdit} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Textarea label="Ghi chú" autosize minRows={1} maxRows={4} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.currentTarget.value })} disabled={!canEdit} />
          </Grid.Col>
        </Grid>
      </Panel>
      <Panel
        title="Chi tiết giao nhận"
        right={
          linesEditable && (
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setForm({ ...form, lines: [...form.lines, emptyLine(form.lines[form.lines.length - 1], form.priority)] })}>
              Thêm dòng
            </Button>
          )
        }
      >
        <ScrollArea type="auto" offsetScrollbars>
          <table className="edit-grid">
            <thead>
              <tr>
                <th style={{ width: 44 }}>STT</th>
                <th className="req" style={{ minWidth: 170 }}>Nơi đi</th>
                <th className="req" style={{ minWidth: 170 }}>Nơi đến</th>
                <th style={{ width: 90 }}>Số kiện</th>
                <th style={{ width: 120 }}>Trọng lượng (kg)</th>
                <th style={{ width: 110 }}>Số khối (m³)</th>
                <th className="req" style={{ minWidth: 220 }}>Khách hàng</th>
                <th style={{ width: 130 }}>Mức độ ưu tiên</th>
                <th style={{ width: 140 }}>Ngày xong hàng</th>
                <th style={{ width: 140 }}>Ngày mong muốn hàng về</th>
                <th style={{ minWidth: 160 }}>Người nhận hàng</th>
                <th style={{ width: 130 }}>SĐT người nhận</th>
                {d && <th style={{ width: 150 }}>Trạng thái</th>}
                {d && <th style={{ minWidth: 130 }}>Chuyến</th>}
                {linesEditable && <th style={{ width: 70 }} />}
              </tr>
            </thead>
            <tbody>
              {form.lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="ro">{i + 1}</td>
                  <td>
                    <IdSelect data={locOpts} value={l.fromLocationId} onChange={(v) => setLine(l.key, { fromLocationId: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <IdSelect data={locOpts} value={l.toLocationId} onChange={(v) => setLine(l.key, { toLocationId: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <NumberInput min={0} decimalScale={0} allowDecimal={false} value={l.packages} onChange={(v) => setLine(l.key, { packages: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <NumberInput min={0} decimalScale={3} value={l.weightKg} onChange={(v) => setLine(l.key, { weightKg: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <NumberInput min={0} decimalScale={3} value={l.volumeM3} onChange={(v) => setLine(l.key, { volumeM3: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <IdSelect data={custOpts} value={l.customerId} onChange={(v) => setLine(l.key, { customerId: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <Select clearable data={prioOptions} value={l.priority ? String(l.priority) : null} onChange={(v) => setLine(l.key, { priority: v ? Number(v) : null })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <DateInput valueFormat="DD/MM/YYYY" clearable value={l.readyDate} onChange={(v) => setLine(l.key, { readyDate: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <DateInput valueFormat="DD/MM/YYYY" clearable value={l.expectedDate} onChange={(v) => setLine(l.key, { expectedDate: v })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <TextInput maxLength={150} value={l.receiverName} onChange={(e) => setLine(l.key, { receiverName: e.currentTarget.value })} disabled={!linesEditable} />
                  </td>
                  <td>
                    <TextInput maxLength={30} value={l.receiverPhone} onChange={(e) => setLine(l.key, { receiverPhone: e.currentTarget.value })} disabled={!linesEditable} />
                  </td>
                  {d && (
                    <td className="ro">
                      <StatusBadge map={LINE_STATUS} value={l.status ?? null} />
                    </td>
                  )}
                  {d && (
                    <td className="ro">
                      <Group gap={6} wrap="nowrap">
                        {(l.trips ?? []).map((t) => (
                          <Tooltip key={t.id} label={`Chuyến ${TRIP_STATUS[t.status]?.label ?? ''}${t.status === TRIP_NEW ? ': chưa xác nhận' : ''}`}>
                            {isDispatcher(user) ? (
                              <Text component={Link} to={`/trips/${t.id}`} size="sm" c={t.status === TRIP_NEW ? 'dimmed' : 'blue'}>
                                {t.code}
                                {t.status === TRIP_NEW ? ' (nháp)' : ''}
                              </Text>
                            ) : (
                              <Text size="sm" c={t.status === TRIP_NEW ? 'dimmed' : undefined}>
                                {t.code}
                                {t.status === TRIP_NEW ? ' (nháp)' : ''}
                              </Text>
                            )}
                          </Tooltip>
                        ))}
                      </Group>
                    </td>
                  )}
                  {linesEditable && (
                    <td>
                      <Group gap={2} wrap="nowrap">
                        <Tooltip label="Nhân bản dòng">
                          <ActionIcon
                            variant="subtle"
                            onClick={() => {
                              const copy = { ...l, key: seq++, id: undefined, status: undefined, trips: [] };
                              const lines = [...form.lines];
                              lines.splice(i + 1, 0, copy);
                              setForm({ ...form, lines });
                            }}
                          >
                            <IconCopy size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <ActionIcon variant="subtle" color="red" onClick={() => setForm({ ...form, lines: form.lines.filter((x) => x.key !== l.key) })}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Group>
                    </td>
                  )}
                </tr>
              ))}
              {!form.lines.length && (
                <tr>
                  <td colSpan={15} style={{ textAlign: 'center', color: '#868e96', padding: 12 }}>
                    Chưa có dòng nào. Bấm Thêm dòng.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Tổng cộng</td>
                <td className="num">{fmtNum(total('packages'))}</td>
                <td className="num">{fmtNum(total('weightKg'))}</td>
                <td className="num">{fmtNum(total('volumeM3'))}</td>
                <td colSpan={d ? 9 : 7} />
              </tr>
            </tfoot>
          </table>
        </ScrollArea>
      </Panel>
    </>
  );
}
