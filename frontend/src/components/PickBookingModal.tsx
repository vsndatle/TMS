import { Button, Group, Kbd, Modal, Text } from '@mantine/core';
import { IconDatabaseImport } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { api } from '../lib/api';
import { PRIORITY } from '../lib/constants';
import { errorText, fmtNum } from '../lib/format';
import { isTextTarget, type Column } from './DataGrid';
import { LocalDataGrid } from './LocalDataGrid';
import { DotLabel } from './ui';

/** Dòng yêu cầu book xe đang Chờ xác nhận (GET /bookings/pending-lines) */
export interface PendingLine {
  bookingLineId: number;
  bookingId: number;
  bookingCode: string;
  requesterName: string;
  requesterPhone: string | null;
  requestDate: string;
  note: string | null;
  fromLocationId: number;
  fromName: string;
  toLocationId: number;
  toName: string;
  customerId: number;
  customerName: string;
  packages: number;
  weightKg: number;
  volumeM3: number;
  priority: number | null;
  readyDate: string | null;
  expectedDate: string | null;
  receiverName: string | null;
  receiverPhone: string | null;
  /** Mã các chuyến Tạo mới đang chứa dòng (dòng vẫn lấy được) */
  draftTrips: string | null;
}

const receiver = (r: PendingLine) => [r.receiverName, r.receiverPhone].filter(Boolean).join(' - ') || null;

// Cột ổn định ở cấp module: dòng của lưới (memo) không vẽ lại mỗi lần tích chọn
const COLUMNS: Column<PendingLine>[] = [
  { key: 'bookingCode', title: 'Mã yêu cầu', format: 'code' },
  { key: 'requesterName', title: 'Người yêu cầu', maxWidth: 180 },
  { key: 'requestDate', title: 'Ngày yêu cầu', format: 'date' },
  { key: 'fromName', title: 'Nơi đi', maxWidth: 200 },
  { key: 'toName', title: 'Nơi đến', maxWidth: 200 },
  { key: 'customerName', title: 'Khách hàng', maxWidth: 220 },
  { key: 'packages', title: 'Số kiện', format: 'number' },
  { key: 'weightKg', title: 'Kg', format: 'number' },
  { key: 'volumeM3', title: 'm³', format: 'number' },
  {
    key: 'priority',
    title: 'Ưu tiên',
    render: (r) => <DotLabel map={PRIORITY} value={r.priority} />,
    filterValue: (r) => (r.priority ? (PRIORITY[r.priority]?.label ?? null) : null),
  },
  { key: 'readyDate', title: 'Ngày xong hàng', format: 'date' },
  { key: 'expectedDate', title: 'Ngày mong muốn', format: 'date' },
  { key: 'receiver', title: 'Người nhận', render: (r) => receiver(r), filterValue: receiver, maxWidth: 220 },
  {
    key: 'draftTrips',
    title: 'Đang trong chuyến nháp',
    render: (r) =>
      r.draftTrips && (
        <Text size="sm" c="orange.8" span title="Chuyến Tạo mới chưa xác nhận dòng này; chuyến nào chuyển Đang booking trước thì giữ dòng">
          {r.draftTrips}
        </Text>
      ),
    filterValue: (r) => r.draftTrips,
  },
  { key: 'note', title: 'Ghi chú', maxWidth: 260 },
];

const sum = (rows: PendingLine[], k: 'weightKg' | 'volumeM3') => rows.reduce((s, r) => s + r[k], 0);

/**
 * Nút "Lấy dữ liệu" của Chuyến vận chuyển: chọn các dòng yêu cầu đang Chờ xác nhận, mọi tuyến (phản hồi BA đợt 1: chưa cần ràng buộc nơi
 * đi, nơi đến). Chọn như lưới của MES: bấm hoặc kéo chuột qua các dòng, Shift + bấm chọn cả dải, Ctrl+A hoặc ô trên cùng của cột chọn để
 * chọn mọi dòng đang hiện. Lọc bằng mũi tên trên tiêu đề cột (nơi đi, nơi đến, khách hàng, ngày…), không còn dải ô lọc riêng.
 * Dòng đang trong chuyến Tạo mới khác vẫn lấy được.
 */
export function PickBookingModal({ opened, onClose, onPick, exclude }: { opened: boolean; onClose: () => void; onPick: (lines: PendingLine[]) => void; exclude: number[] }) {
  const [picked, setPicked] = useState<(string | number)[]>([]);
  const [shown, setShown] = useState<readonly PendingLine[]>([]);

  const q = useQuery({
    queryKey: ['pending-lines'],
    queryFn: () => api<PendingLine[]>('/bookings/pending-lines'),
    enabled: opened,
    staleTime: 0,
  });
  const rows = useMemo(() => {
    const skip = new Set(exclude);
    return (q.data ?? []).filter((r) => !skip.has(r.bookingLineId));
  }, [q.data, exclude]);
  const pickedSet = new Set(picked);
  const chosen = rows.filter((r) => pickedSet.has(r.bookingLineId));
  const shownSet = new Set(shown.map((r) => r.bookingLineId));
  const hiddenChosen = chosen.filter((r) => !shownSet.has(r.bookingLineId)).length;

  const confirm = () => {
    if (!chosen.length) return;
    onPick(chosen);
    setPicked([]);
  };
  // Ctrl+A khi focus ở ngoài lưới (vừa mở popup, đang ở nút): chọn mọi dòng đang hiện. Trong lưới thì lưới tự xử lý
  const selectAll = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'a' || isTextTarget(e.target)) return;
    e.preventDefault();
    setPicked((p) => [...new Set([...p, ...shown.map((r) => r.bookingLineId)])]);
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Group gap={8}>
          <IconDatabaseImport size={18} color="var(--link)" />
          <Text fw={700}>Lấy dữ liệu yêu cầu book xe</Text>
        </Group>
      }
      size="min(1400px, 97vw)"
    >
      {/* Vừa mở popup thì focus ở đây: Ctrl+A chọn được ngay */}
      <div tabIndex={-1} data-autofocus onKeyDown={selectAll} style={{ outline: 'none' }}>
        <div style={{ height: 'min(62vh, 640px)', display: 'flex', flexDirection: 'column' }}>
          <LocalDataGrid
            label="Dòng yêu cầu đang chờ xác nhận"
            widthKey="pick-booking-lines"
            fill
            dense
            columns={COLUMNS}
            rows={rows}
            rowKey={(r) => r.bookingLineId}
            checked={picked}
            onCheck={setPicked}
            pickRows
            checkAllLabel="Chọn mọi dòng đang hiện"
            checkLabel={(r) => `Chọn dòng ${r.bookingCode} ${r.fromName} → ${r.toName}`}
            onShownRows={setShown}
            frozen={1}
            loading={q.isFetching}
            error={q.isError ? errorText(q.error) : null}
            onRetry={() => void q.refetch()}
            empty="Không có dòng yêu cầu nào đang chờ xác nhận."
            footer={
              <div className="pick-hint">
                Bấm hoặc giữ chuột kéo qua các dòng để chọn · <Kbd size="xs">Shift</Kbd> + bấm: chọn cả dải · <Kbd size="xs">Ctrl</Kbd>+<Kbd size="xs">A</Kbd>: chọn mọi
                dòng đang hiện · Lọc: bấm mũi tên trên tiêu đề cột
              </div>
            }
          />
        </div>
        <Group justify="space-between" mt="sm" wrap="wrap">
          <Text size="sm" aria-live="polite">
            Đã chọn <b>{fmtNum(chosen.length)}</b>/{fmtNum(rows.length)} dòng · {fmtNum(sum(chosen, 'volumeM3'))} m³ · {fmtNum(sum(chosen, 'weightKg'))} kg
            {hiddenChosen > 0 && (
              <Text span c="orange.8" size="sm">
                {' '}
                (có {fmtNum(hiddenChosen)} dòng đã chọn đang bị lọc ẩn, vẫn được lấy)
              </Text>
            )}
          </Text>
          <Group gap="xs">
            {picked.length > 0 && (
              <Button variant="subtle" color="gray" onClick={() => setPicked([])}>
                Bỏ chọn
              </Button>
            )}
            <Button variant="default" onClick={onClose}>
              Hủy
            </Button>
            <Button leftSection={<IconDatabaseImport size={16} />} onClick={confirm} disabled={!chosen.length}>
              {chosen.length ? `Lấy ${fmtNum(chosen.length)} dòng` : 'Lấy dữ liệu'}
            </Button>
          </Group>
        </Group>
      </div>
    </Modal>
  );
}
