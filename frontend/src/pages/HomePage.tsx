import { Button, Group, Paper, SimpleGrid, Text, ThemeIcon } from '@mantine/core';
import { IconClipboardList, IconCoin, IconPlus, IconTruckDelivery, IconTruckLoading } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from '../components/ui';
import { api } from '../lib/api';
import { BOOKING_STATUS } from '../lib/constants';
import { fmtMoney } from '../lib/format';
import { isDispatcher, useSession } from '../lib/session';

interface Dashboard {
  waitingLines: number;
  runningTrips: number;
  monthTrips: number;
  monthAmount: number;
  myBookings: Record<string, number>;
}

function Stat({ icon, label, value, color, to }: { icon: ReactNode; label: string; value: string; color: string; to?: string }) {
  const body = (
    <Paper withBorder radius="md" p="md" style={{ height: '100%' }}>
      <Group wrap="nowrap">
        <ThemeIcon size={44} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
        <div>
          <Text size="sm" c="dimmed">
            {label}
          </Text>
          <Text fw={700} fz={24}>
            {value}
          </Text>
        </div>
      </Group>
    </Paper>
  );
  return to ? (
    <Link to={to} style={{ textDecoration: 'none', color: 'inherit' }}>
      {body}
    </Link>
  ) : (
    body
  );
}

export function HomePage() {
  const user = useSession((s) => s.user);
  const dispatcher = isDispatcher(user);
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/reports/dashboard') });
  const d = q.data;
  const month = new Date().toLocaleDateString('vi-VN', { month: '2-digit', year: 'numeric' });

  return (
    <>
      <PageHeader
        title={`Xin chào, ${user?.fullName ?? ''}`}
        crumb="Trang chủ"
        actions={
          <>
            <Button component={Link} to="/bookings/new" leftSection={<IconPlus size={16} />}>
              Tạo yêu cầu book xe
            </Button>
            {dispatcher && (
              <Button component={Link} to="/trips/new" variant="light" leftSection={<IconPlus size={16} />}>
                Tạo chuyến vận chuyển
              </Button>
            )}
          </>
        }
      />
      {dispatcher && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} mb="md">
          <Stat icon={<IconClipboardList />} color="yellow" label="Dòng yêu cầu chờ xếp chuyến" value={d ? String(d.waitingLines) : '…'} to="/trips/new" />
          <Stat icon={<IconTruckLoading />} color="blue" label="Chuyến đang xử lý" value={d ? String(d.runningTrips) : '…'} to="/trips" />
          <Stat icon={<IconTruckDelivery />} color="teal" label={`Số chuyến tháng ${month}`} value={d ? String(d.monthTrips) : '…'} />
          <Stat icon={<IconCoin />} color="grape" label={`Chi phí vận chuyển tháng ${month}`} value={d ? fmtMoney(d.monthAmount) : '…'} to="/reports/transport" />
        </SimpleGrid>
      )}
      <Panel title="Yêu cầu book xe của tôi" right={<Button component={Link} to="/bookings?mine=1" variant="subtle" size="xs">Xem danh sách</Button>}>
        <SimpleGrid cols={{ base: 2, sm: 4, lg: 7 }}>
          {Object.entries(BOOKING_STATUS).map(([k, s]) => (
            <Paper key={k} withBorder radius="md" p="sm">
              <Text size="sm" c={s.color === 'gray' ? 'dimmed' : s.color}>
                {s.label}
              </Text>
              <Text fw={700} fz={22}>
                {d ? (d.myBookings[k] ?? 0) : '…'}
              </Text>
            </Paper>
          ))}
        </SimpleGrid>
      </Panel>
      <Panel title="Quy trình">
        <Text size="sm">
          1. Người yêu cầu tạo <b>Yêu cầu book xe</b>, nhập chi tiết giao nhận rồi bấm <b>Gửi điều phối</b> (trạng thái <b>Chờ xác nhận</b>).
          <br />
          2. Bộ phận điều phối tạo <b>Chuyến vận chuyển</b>: chọn nhà cung cấp → nơi đi, nơi đến → tải trọng (giá cước, chi phí lấy từ <b>Tuyến và giá cước</b>); bấm <b>Lấy dữ liệu</b> để chọn các dòng yêu cầu đang Chờ xác nhận (không cần cùng tuyến); nhập chi phí phát sinh, giá dầu. Tổng tiền tự tính lại khi sửa.
          <br />
          3. Chuyến <b>Đang booking</b>: các dòng của chuyến thành <b>Xác nhận booking</b>, yêu cầu thành <b>Xác nhận booking 1 phần</b> hoặc <b>toàn phần</b>. Chuyến <b>Đã nhận hàng</b>: dòng thành <b>Đã nhận hàng</b>, yêu cầu thành <b>Hoàn thành 1 phần</b> hoặc <b>Hoàn thành</b>. Chuyến <b>Tạo mới</b> chưa xác nhận dòng nào.
          <br />
          4. Theo dõi ở <b>Báo cáo chi tiết yêu cầu book xe</b> và <b>Báo cáo vận chuyển</b> (chi phí theo đơn vị hạch toán, theo tháng).
        </Text>
      </Panel>
    </>
  );
}
