import { Avatar, Burger, Group, Menu, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { useLocalStorage, useMediaQuery } from '@mantine/hooks';
import {
  IconBuildingWarehouse,
  IconChartBar,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardList,
  IconCoin,
  IconDatabase,
  IconFileAnalytics,
  IconFileInvoice,
  IconHome,
  IconKey,
  IconLayoutGrid,
  IconLogout,
  IconMapPin,
  IconReportAnalytics,
  IconRoute,
  IconSettings,
  IconTruck,
  IconTruckDelivery,
  IconUsers,
  IconUserShield,
  type Icon,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { endSession } from '../lib/api';
import { ROLE_LABEL, useSession, type Role } from '../lib/session';
import { ChangePasswordModal } from './ChangePasswordModal';
import { Splitter, useStoredSize } from './Splitter';
import { leaveTo } from './Toolbar';

interface Item {
  to: string;
  label: string;
  icon: Icon;
  roles?: Role[];
}
interface MenuGroup {
  /** null: mục đứng riêng (Trang chủ), không có tiêu đề nhóm */
  group: string | null;
  icon?: Icon;
  items: Item[];
}
const D: Role[] = ['ADMIN', 'DISPATCHER'];

/** Menu theo tài liệu Blueprint: Danh mục master data, Danh mục chức năng, Báo cáo */
export const MENU: MenuGroup[] = [
  { group: null, items: [{ to: '/', label: 'Trang chủ', icon: IconHome }] },
  {
    group: 'Danh mục master data',
    icon: IconDatabase,
    items: [
      { to: '/customers', label: 'Khách hàng', icon: IconUsers, roles: D },
      { to: '/locations', label: 'Danh mục địa điểm', icon: IconMapPin, roles: D },
      { to: '/cost-types', label: 'Danh mục loại chi phí', icon: IconCoin, roles: D },
      { to: '/carriers', label: 'Danh mục nhà vận chuyển', icon: IconTruck, roles: D },
      { to: '/accounting-units', label: 'Đơn vị hạch toán', icon: IconBuildingWarehouse, roles: D },
      { to: '/invoice-companies', label: 'Công ty xuất hóa đơn', icon: IconFileInvoice, roles: D },
    ],
  },
  {
    group: 'Danh mục chức năng',
    icon: IconLayoutGrid,
    items: [
      { to: '/rate-cards', label: 'Tuyến và giá cước', icon: IconRoute, roles: D },
      { to: '/bookings', label: 'Yêu cầu book xe', icon: IconClipboardList },
      { to: '/trips', label: 'Chuyến vận chuyển', icon: IconTruckDelivery, roles: D },
    ],
  },
  {
    group: 'Báo cáo',
    icon: IconReportAnalytics,
    items: [
      { to: '/reports/booking-detail', label: 'Báo cáo chi tiết yêu cầu book xe', icon: IconFileAnalytics },
      { to: '/reports/transport', label: 'Báo cáo vận chuyển', icon: IconChartBar, roles: D },
    ],
  },
  { group: 'Quản trị', icon: IconSettings, items: [{ to: '/users', label: 'Người dùng', icon: IconUserShield, roles: ['ADMIN'] }] },
];

/**
 * Độ rộng menu kéo được như MES: 200–400px, mặc định 264px; kéo nhỏ hơn 140px thì thu gọn (chỉ còn biểu tượng). `collapsed` phải bằng
 * độ rộng thu gọn trong layout.css (`.rail[data-collapsed='true']`)
 */
const RAIL = { initial: 264, min: 200, max: 400, collapsed: 68, collapseBelow: 140 };

export function AppLayout() {
  const [collapsed, setCollapsed] = useLocalStorage({ key: 'tms.nav.collapsed', defaultValue: false });
  const [railWidth, setRailWidth] = useStoredSize('tms.nav.width', RAIL.initial, RAIL.min, RAIL.max);
  // Nhóm người dùng đã gập lại (nhớ trên trình duyệt này); mặc định mọi nhóm mở
  const [closed, setClosed] = useLocalStorage<Record<string, boolean>>({ key: 'tms.nav.closed', defaultValue: {} });
  const mobile = useMediaQuery('(max-width: 767.98px)') ?? false;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const app = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const user = useSession((s) => s.user)!;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const active = (to: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));
  // Điện thoại: menu là khung trượt đè lên nội dung, luôn đầy đủ chữ
  const iconOnly = collapsed && !mobile;

  const item = (i: Item) => {
    const on = active(i.to);
    return (
      <Tooltip key={i.to} label={i.label} position="right" withArrow disabled={!iconOnly} openDelay={200}>
        <Link to={i.to} className="rail-btn focus-ring" data-active={on || undefined} aria-current={on ? 'page' : undefined} aria-label={iconOnly ? i.label : undefined} onClick={(e) => {
            setMobileOpen(false);
            leaveTo(e, i.to, navigate);
          }}
        >
          <i.icon size={18} stroke={1.6} />
          <span className="rail-label">{i.label}</span>
        </Link>
      </Tooltip>
    );
  };

  return (
    // Menu và ô logo ở thanh trên rộng theo --rail-w (kéo vạch giữa menu và nội dung để đổi)
    <div className="app" ref={app} style={{ ['--rail-w' as string]: `${railWidth}px` }}>
      <header className="app-header">
        <Group gap="sm" wrap="nowrap" className="app-brand">
          <Burger opened={mobileOpen} onClick={() => setMobileOpen((o) => !o)} hiddenFrom="sm" size="sm" color="white" aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'} className="app-burger" />
          {/* Cùng dấu hiệu với màn đăng nhập */}
          <IconTruckDelivery size={24} stroke={1.6} aria-hidden />
          <Text fw={600} size="lg">
            TMS
          </Text>
          <Text size="sm" opacity={0.85} visibleFrom="sm" truncate>
            HQ5_VSN · Quản lý vận chuyển
          </Text>
        </Group>
        <Menu position="bottom-end" width={240}>
          <Menu.Target>
            <UnstyledButton className="user-button" aria-label={`${user.fullName}, mở menu tài khoản`}>
              <Group gap={8} wrap="nowrap">
                <Avatar size={30} radius="xl" color="white" variant="filled">
                  <Text c="blue.8" fw={700} size="sm">
                    {(user.fullName.trim().split(/\s+/).pop()?.[0] ?? 'U').toLocaleUpperCase('vi')}
                  </Text>
                </Avatar>
                <div className="user-text">
                  <Text size="sm" fw={600} lh={1.1}>
                    {user.fullName}
                  </Text>
                  <Text size="xs" opacity={0.85}>
                    {ROLE_LABEL[user.role]}
                  </Text>
                </div>
                <IconChevronDown size={14} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Đăng nhập: {user.username}</Menu.Label>
            <Menu.Item leftSection={<IconKey size={16} />} onClick={() => setPwOpen(true)}>
              Đổi mật khẩu
            </Menu.Item>
            <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => endSession()}>
              Đăng xuất
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </header>

      <div className="app-frame">
        {mobile && mobileOpen && <div className="rail-backdrop" onClick={() => setMobileOpen(false)} aria-hidden />}
        <nav ref={rail} className="rail" data-collapsed={iconOnly} data-mobile-open={mobileOpen || undefined} aria-label="Menu chức năng">
          <div className="rail-scroll">
            {MENU.map((g) => {
              const items = g.items.filter((i) => !i.roles || i.roles.includes(user.role));
              if (!items.length) return null;
              if (!g.group) return <div key="home" className="rail-section">{items.map(item)}</div>;
              const name = g.group;
              const open = !closed[name];
              const GroupIcon = g.icon ?? IconLayoutGrid;
              const hasActive = items.some((i) => active(i.to));
              const panelId = `rail-group-${name.replace(/\s+/g, '-')}`;
              return (
                <div key={name} className="rail-section" data-open={open || undefined}>
                  <Tooltip label={`${name} (${open ? 'bấm để gập' : 'bấm để mở'})`} position="right" withArrow disabled={!iconOnly} openDelay={200}>
                    <button
                      type="button"
                      className="rail-group-btn focus-ring"
                      aria-expanded={open}
                      aria-controls={panelId}
                      // Nhóm đang gập mà chứa màn đang mở: tô tiêu đề nhóm để biết đang ở đâu
                      data-active={(!open && hasActive) || undefined}
                      aria-label={iconOnly ? name : undefined}
                      onClick={() => setClosed((c) => ({ ...c, [name]: open }))}
                    >
                      <GroupIcon size={18} stroke={1.6} className="rail-group-icon" aria-hidden />
                      <span className="rail-label">{name}</span>
                      <IconChevronDown size={14} stroke={1.6} className="rail-caret" aria-hidden />
                    </button>
                  </Tooltip>
                  {open && (
                    <div id={panelId} className="rail-items">
                      {items.map(item)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="rail-foot">
            <span className="rail-label">TMS HQ5_VSN · v1.0</span>
          </div>
          {!mobile && (
            <Tooltip label={collapsed ? 'Mở rộng menu' : 'Rút gọn menu'} position="right" withArrow>
              <button type="button" className="rail-toggle focus-ring" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Mở rộng menu' : 'Rút gọn menu'}>
                {collapsed ? <IconChevronRight size={14} stroke={2.2} /> : <IconChevronLeft size={14} stroke={2.2} />}
              </button>
            </Tooltip>
          )}
        </nav>
        {!mobile && (
          <Splitter
            className="rail-resizer"
            target={app}
            cssVar="--rail-w"
            orientation="vertical"
            value={railWidth}
            min={RAIL.min}
            max={RAIL.max}
            resetTo={RAIL.initial}
            onCommit={setRailWidth}
            label="Độ rộng menu"
            title="Kéo hoặc dùng phím mũi tên để đổi độ rộng menu, kéo hẳn sang trái để thu gọn, bấm đúp để về mặc định"
            collapse={{
              collapsed,
              size: RAIL.collapsed,
              below: RAIL.collapseBelow,
              preview: (c) => rail.current?.setAttribute('data-collapsed', String(c)),
              onChange: setCollapsed,
            }}
          />
        )}
        <main id="main" className="app-main">
          <Outlet />
        </main>
      </div>
      <ChangePasswordModal opened={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}
