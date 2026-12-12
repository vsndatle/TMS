import { Button, SimpleGrid, Text } from '@mantine/core';
import { IconClipboardList, IconFileAnalytics, IconPlus, IconTruckDelivery } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { Panel } from '../components/ui';
import { api } from '../lib/api';
import { BOOKING_STATUS } from '../lib/constants';
import { fmtMoney, fmtNum } from '../lib/format';
import { isDispatcher, useSession } from '../lib/session';

interface Dashboard {
  waitingLines: number;
  runningTrips: number;
  monthTrips: number;
  monthAmount: number;
  myBookings: Record<string, number>;
}

/** Thẻ số liệu: nhãn và con số, không thêm biểu tượng trang trí; có `to` thì cả thẻ là liên kết mở danh sách tương ứng */
function Stat({ label, value, to }: { label: string; value: string; to?: string }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </>
  );
  return to ? (
    <Link to={to} className="stat-card focus-ring">
      {body}
    </Link>
  ) : (
    <div className="stat-card">{body}</div>
  );
}

export function HomePage() {
  const user = useSession((s) => s.user);
  const dispatcher = isDispatcher(user);
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/reports/dashboard') });
  const d = q.data;
  // Ghép tay: toLocaleDateString('vi-VN') cho "tháng 12, 2026" nên nhãn thành "tháng tháng 12, 2026"
  const now = new Date();
  const month = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  return (
    <WorkPage
      scroll
      title="Trang chủ"
      subtitle={`Số liệu vận chuyển tháng ${month}, yêu cầu book xe của ${user?.fullName ?? 'bạn'} theo trạng thái và quy trình làm việc.`}
      toolbar={
        <Toolbar label="Thao tác nhanh">
          <ToolButton icon={IconPlus} tone="blue" to="/bookings/new">
            Tạo yêu cầu book xe
          </ToolButton>
          {dispatcher && (
            <ToolButton icon={IconTruckDelivery} tone="blue" to="/trips/new">
              Tạo chuyến vận chuyển
            </ToolButton>
          )}
          <ToolSep />
          <ToolButton icon={IconClipboardList} to="/bookings?mine=1">
            Yêu cầu của tôi
          </ToolButton>
          <ToolButton icon={IconFileAnalytics} to="/reports/booking-detail">
            Báo cáo chi tiết
          </ToolButton>
        </Toolbar>
      }
    >
      {dispatcher && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
          <Stat label="Dòng yêu cầu chờ xếp chuyến" value={d ? fmtNum(d.waitingLines) : '…'} to="/trips/new" />
          <Stat label="Chuyến đang xử lý" value={d ? fmtNum(d.runningTrips) : '…'} to="/trips" />
          <Stat label={`Số chuyến tháng ${month}`} value={d ? fmtNum(d.monthTrips) : '…'} />
          <Stat label={`Chi phí vận chuyển tháng ${month}`} value={d ? fmtMoney(d.monthAmount) : '…'} to="/reports/transport" />
        </SimpleGrid>
      )}
      <Panel title="Yêu cầu book xe của tôi" right={<Button component={Link} to="/bookings?mine=1" variant="subtle" size="xs">Xem danh sách</Button>}>
        {/* Nhãn chữ thường kèm chấm màu trạng thái (cùng màu nhãn trạng thái ở danh sách); con số luôn nằm đáy thẻ dù nhãn dài xuống dòng */}
        <SimpleGrid cols={{ base: 2, sm: 4, lg: 7 }} spacing="sm">
          {Object.entries(BOOKING_STATUS).map(([k, s]) => {
            const n = d ? (d.myBookings[k] ?? 0) : null;
            return (
              <div key={k} className="stat-card" data-small data-zero={n === 0 || undefined}>
                <span className="stat-label dot-label" style={{ ['--dot' as string]: `var(--mantine-color-${s.color}-6)` }}>
                  {s.label}
                </span>
                <span className="stat-value">{n === null ? '…' : fmtNum(n)}</span>
              </div>
            );
          })}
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
    </WorkPage>
  );
}
