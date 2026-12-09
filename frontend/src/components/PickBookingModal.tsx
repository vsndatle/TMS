import { Alert, Button, Checkbox, Group, Modal, ScrollArea, Select, Table, Text } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, qs } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { PRIORITY, toOptions } from '../lib/constants';
import { fmtDate, fmtNum } from '../lib/format';
import { IdSelect, StatusBadge, notifyError } from './ui';

/** Dòng yêu cầu book xe đang chờ xếp chuyến (GET /bookings/pending-lines) */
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
}

interface Filter {
  fromId: number | null;
  toId: number | null;
  priority: string | null;
  requestFrom: string | null;
  requestTo: string | null;
  expectedFrom: string | null;
  expectedTo: string | null;
}

/**
 * Nút "Lấy dữ liệu" của Chuyến vận chuyển: chọn các dòng yêu cầu đang Chờ xác nhận book xe, chưa thuộc chuyến nào.
 * Một chuyến chỉ ghép các dòng cùng nơi đi, nơi đến; chuyến đã có dòng thì khóa bộ lọc theo tuyến của chuyến.
 */
export function PickBookingModal({
  opened,
  onClose,
  onPick,
  route,
  exclude,
}: {
  opened: boolean;
  onClose: () => void;
  onPick: (lines: PendingLine[]) => void;
  route: { fromId: number; toId: number } | null;
  exclude: number[];
}) {
  const locations = useCatalog('locations');
  const initial: Filter = { fromId: route?.fromId ?? null, toId: route?.toId ?? null, priority: null, requestFrom: null, requestTo: null, expectedFrom: null, expectedTo: null };
  const [f, setF] = useState<Filter>(initial);
  const [applied, setApplied] = useState<Filter>(initial);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const q = useQuery({
    queryKey: ['pending-lines', applied],
    queryFn: () => api<PendingLine[]>(`/bookings/pending-lines${qs({ ...applied })}`),
    enabled: opened,
    staleTime: 0,
  });
  const rows = useMemo(() => (q.data ?? []).filter((r) => !exclude.includes(r.bookingLineId)), [q.data, exclude]);
  const chosen = rows.filter((r) => picked.has(r.bookingLineId));
  const first = route ? { fromLocationId: route.fromId, toLocationId: route.toId } : chosen[0];
  const sameRoute = (r: PendingLine) => !first || (r.fromLocationId === first.fromLocationId && r.toLocationId === first.toLocationId);

  const toggle = (r: PendingLine) => {
    const next = new Set(picked);
    if (next.has(r.bookingLineId)) next.delete(r.bookingLineId);
    else next.add(r.bookingLineId);
    setPicked(next);
  };

  const confirm = () => {
    if (!chosen.length) return notifyError(new Error('Chưa chọn dòng yêu cầu nào.'));
    if (chosen.some((r) => !sameRoute(r))) return notifyError(new Error('Chỉ ghép các yêu cầu cùng nơi đi và nơi đến vào một chuyến.'));
    onPick(chosen);
    setPicked(new Set());
  };

  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={700}>Lấy dữ liệu yêu cầu book xe</Text>} size="min(1300px, 97vw)">
      <Group align="flex-end" wrap="wrap" mb="sm">
        <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={170} disabled={!!route} />
        <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={170} disabled={!!route} />
        <Select label="Mức độ ưu tiên" clearable data={toOptions(PRIORITY)} value={f.priority} onChange={(v) => setF({ ...f, priority: v })} w={140} />
        <DateInput label="Ngày yêu cầu từ" valueFormat="DD/MM/YYYY" clearable value={f.requestFrom} onChange={(v) => setF({ ...f, requestFrom: v })} w={140} />
        <DateInput label="Đến" valueFormat="DD/MM/YYYY" clearable value={f.requestTo} onChange={(v) => setF({ ...f, requestTo: v })} w={140} />
        <DateInput label="Ngày mong muốn từ" valueFormat="DD/MM/YYYY" clearable value={f.expectedFrom} onChange={(v) => setF({ ...f, expectedFrom: v })} w={150} />
        <DateInput label="Đến" valueFormat="DD/MM/YYYY" clearable value={f.expectedTo} onChange={(v) => setF({ ...f, expectedTo: v })} w={140} />
        <Button leftSection={<IconSearch size={16} />} onClick={() => setApplied(f)} loading={q.isFetching}>
          Tìm
        </Button>
      </Group>
      {route && (
        <Alert color="blue" py={6} mb="sm">
          Chuyến đang có tuyến {locations.name(route.fromId)} → {locations.name(route.toId)}: chỉ lấy thêm yêu cầu cùng tuyến.
        </Alert>
      )}
      <ScrollArea h="55vh" type="auto">
        <Table striped highlightOnHover withTableBorder className="data-table" miw={1250} stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={40} />
              <Table.Th>Mã yêu cầu</Table.Th>
              <Table.Th>Người yêu cầu</Table.Th>
              <Table.Th>Ngày yêu cầu</Table.Th>
              <Table.Th>Nơi đi</Table.Th>
              <Table.Th>Nơi đến</Table.Th>
              <Table.Th>Khách hàng</Table.Th>
              <Table.Th ta="right">Số kiện</Table.Th>
              <Table.Th ta="right">Kg</Table.Th>
              <Table.Th ta="right">m³</Table.Th>
              <Table.Th>Ưu tiên</Table.Th>
              <Table.Th>Ngày xong hàng</Table.Th>
              <Table.Th>Ngày mong muốn</Table.Th>
              <Table.Th>Người nhận</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => {
              const disabled = !picked.has(r.bookingLineId) && !sameRoute(r);
              return (
                <Table.Tr key={r.bookingLineId} onClick={() => !disabled && toggle(r)} style={{ cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1 }}>
                  <Table.Td>
                    <Checkbox checked={picked.has(r.bookingLineId)} disabled={disabled} onChange={() => toggle(r)} onClick={(e) => e.stopPropagation()} />
                  </Table.Td>
                  <Table.Td>{r.bookingCode}</Table.Td>
                  <Table.Td>{r.requesterName}</Table.Td>
                  <Table.Td>{fmtDate(r.requestDate)}</Table.Td>
                  <Table.Td>{r.fromName}</Table.Td>
                  <Table.Td>{r.toName}</Table.Td>
                  <Table.Td>{r.customerName}</Table.Td>
                  <Table.Td ta="right">{fmtNum(r.packages)}</Table.Td>
                  <Table.Td ta="right">{fmtNum(r.weightKg)}</Table.Td>
                  <Table.Td ta="right">{fmtNum(r.volumeM3)}</Table.Td>
                  <Table.Td>
                    <StatusBadge map={PRIORITY} value={r.priority} />
                  </Table.Td>
                  <Table.Td>{fmtDate(r.readyDate)}</Table.Td>
                  <Table.Td>{fmtDate(r.expectedDate)}</Table.Td>
                  <Table.Td>{[r.receiverName, r.receiverPhone].filter(Boolean).join(' - ')}</Table.Td>
                </Table.Tr>
              );
            })}
            {!rows.length && (
              <Table.Tr>
                <Table.Td colSpan={14}>
                  <Text c="dimmed" ta="center" py="md">
                    {q.isLoading ? 'Đang tải...' : 'Không có yêu cầu nào đang chờ xác nhận book xe'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      <Group justify="space-between" mt="md">
        <Text size="sm" c="dimmed">
          Đã chọn {chosen.length} dòng · {fmtNum(chosen.reduce((s, r) => s + r.volumeM3, 0))} m³ · {fmtNum(chosen.reduce((s, r) => s + r.weightKg, 0))} kg
        </Text>
        <Group>
          <Button variant="default" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={confirm}>Lấy dữ liệu</Button>
        </Group>
      </Group>
    </Modal>
  );
}
