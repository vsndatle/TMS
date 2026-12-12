import { Button, Checkbox, Group, Modal, ScrollArea, Table, Text, Tooltip } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, qs } from '../lib/api';
import { useCatalog } from '../lib/catalogs';
import { PRIORITY, toOptions } from '../lib/constants';
import { fmtDate, fmtNum } from '../lib/format';
import { DateRangeInput, IdSelect, OptionSelect, StatusBadge, notifyError } from './ui';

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

interface Filter {
  fromId: number | null;
  toId: number | null;
  priority: string | null;
  requestFrom: string | null;
  requestTo: string | null;
  expectedFrom: string | null;
  expectedTo: string | null;
}
const EMPTY: Filter = { fromId: null, toId: null, priority: null, requestFrom: null, requestTo: null, expectedFrom: null, expectedTo: null };

/**
 * Nút "Lấy dữ liệu" của Chuyến vận chuyển: chọn các dòng yêu cầu đang Chờ xác nhận, mọi tuyến (phản hồi BA đợt 1: chưa cần
 * ràng buộc nơi đi, nơi đến; bộ lọc nơi đi, nơi đến chỉ để tìm cho nhanh). Dòng đang trong chuyến Tạo mới khác vẫn lấy được.
 */
export function PickBookingModal({ opened, onClose, onPick, exclude }: { opened: boolean; onClose: () => void; onPick: (lines: PendingLine[]) => void; exclude: number[] }) {
  const locations = useCatalog('locations');
  const [f, setF] = useState<Filter>(EMPTY);
  const [applied, setApplied] = useState<Filter>(EMPTY);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const q = useQuery({
    queryKey: ['pending-lines', applied],
    queryFn: () => api<PendingLine[]>(`/bookings/pending-lines${qs({ ...applied })}`),
    enabled: opened,
    staleTime: 0,
  });
  const rows = useMemo(() => (q.data ?? []).filter((r) => !exclude.includes(r.bookingLineId)), [q.data, exclude]);
  const chosen = rows.filter((r) => picked.has(r.bookingLineId));

  const toggle = (r: PendingLine) => {
    const next = new Set(picked);
    if (next.has(r.bookingLineId)) next.delete(r.bookingLineId);
    else next.add(r.bookingLineId);
    setPicked(next);
  };

  const confirm = () => {
    if (!chosen.length) return notifyError(new Error('Chưa chọn dòng yêu cầu nào.'));
    onPick(chosen);
    setPicked(new Set());
  };

  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={700}>Lấy dữ liệu yêu cầu book xe</Text>} size="min(1400px, 97vw)">
      <Group align="flex-end" wrap="wrap" mb="sm">
        <IdSelect label="Nơi đi" data={locations.options()} value={f.fromId} onChange={(v) => setF({ ...f, fromId: v })} w={170} />
        <IdSelect label="Nơi đến" data={locations.options()} value={f.toId} onChange={(v) => setF({ ...f, toId: v })} w={170} />
        <OptionSelect label="Mức độ ưu tiên" clearable data={toOptions(PRIORITY)} value={f.priority} onChange={(v) => setF({ ...f, priority: v })} w={140} />
        <DateRangeInput label="Ngày yêu cầu" from={f.requestFrom} to={f.requestTo} onChange={(requestFrom, requestTo) => setF({ ...f, requestFrom, requestTo })} w={130} />
        <DateRangeInput label="Ngày mong muốn hàng về" from={f.expectedFrom} to={f.expectedTo} onChange={(expectedFrom, expectedTo) => setF({ ...f, expectedFrom, expectedTo })} w={130} />
        <Button leftSection={<IconSearch size={16} />} onClick={() => setApplied(f)} loading={q.isFetching}>
          Tìm
        </Button>
      </Group>
      <ScrollArea h="55vh" type="auto">
        <Table striped highlightOnHover withTableBorder className="data-table" miw={1350} stickyHeader>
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
              <Table.Th miw={110}>Ưu tiên</Table.Th>
              <Table.Th>Ngày xong hàng</Table.Th>
              <Table.Th>Ngày mong muốn</Table.Th>
              <Table.Th>Người nhận</Table.Th>
              <Table.Th>Đang trong chuyến nháp</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.bookingLineId} onClick={() => toggle(r)} style={{ cursor: 'pointer' }}>
                <Table.Td>
                  <Checkbox checked={picked.has(r.bookingLineId)} onChange={() => toggle(r)} onClick={(e) => e.stopPropagation()} />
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
                <Table.Td>
                  {r.draftTrips && (
                    <Tooltip label="Chuyến Tạo mới chưa xác nhận dòng này; chuyến nào chuyển Đang booking trước thì giữ dòng">
                      <Text size="sm" c="orange.8">
                        {r.draftTrips}
                      </Text>
                    </Tooltip>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
            {!rows.length && (
              <Table.Tr>
                <Table.Td colSpan={15}>
                  <Text c="dimmed" ta="center" py="md">
                    {q.isLoading ? 'Đang tải...' : 'Không có dòng yêu cầu nào đang chờ xác nhận'}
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
