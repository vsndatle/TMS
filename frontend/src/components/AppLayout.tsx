import { AppShell, Avatar, Burger, Group, Menu, NavLink, ScrollArea, Text, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconBuildingWarehouse,
  IconChartBar,
  IconChevronDown,
  IconClipboardList,
  IconCoin,
  IconFileAnalytics,
  IconFileInvoice,
  IconHome,
  IconKey,
  IconLogout,
  IconMapPin,
  IconReceipt2,
  IconRoute,
  IconTruck,
  IconTruckDelivery,
  IconUsers,
  IconUserShield,
} from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { endSession } from '../lib/api';
import { ROLE_LABEL, useSession, type Role } from '../lib/session';
import { ChangePasswordModal } from './ChangePasswordModal';

interface Item {
  to: string;
  label: string;
  icon: ReactNode;
  roles?: Role[];
}
const D: Role[] = ['ADMIN', 'DISPATCHER'];

/** Menu theo tài liệu Blueprint: Danh mục master data, Danh mục chức năng, Báo cáo */
export const MENU: { group: string | null; items: Item[] }[] = [
  { group: null, items: [{ to: '/', label: 'Trang chủ', icon: <IconHome size={18} /> }] },
  {
    group: 'Danh mục master data',
    items: [
      { to: '/customers', label: 'Khách hàng', icon: <IconUsers size={18} />, roles: D },
      { to: '/locations', label: 'Danh mục địa điểm', icon: <IconMapPin size={18} />, roles: D },
      { to: '/cost-types', label: 'Danh mục loại chi phí', icon: <IconCoin size={18} />, roles: D },
      { to: '/carriers', label: 'Danh mục nhà vận chuyển', icon: <IconTruck size={18} />, roles: D },
      { to: '/accounting-units', label: 'Đơn vị hạch toán', icon: <IconBuildingWarehouse size={18} />, roles: D },
      { to: '/invoice-companies', label: 'Công ty xuất hóa đơn', icon: <IconFileInvoice size={18} />, roles: D },
    ],
  },
  {
    group: 'Danh mục chức năng',
    items: [
      { to: '/rate-cards', label: 'Tuyến và giá cước', icon: <IconRoute size={18} />, roles: D },
      { to: '/bookings', label: 'Yêu cầu book xe', icon: <IconClipboardList size={18} /> },
      { to: '/trips', label: 'Chuyến vận chuyển', icon: <IconTruckDelivery size={18} />, roles: D },
    ],
  },
  {
    group: 'Báo cáo',
    items: [
      { to: '/reports/booking-detail', label: 'Báo cáo chi tiết yêu cầu book xe', icon: <IconFileAnalytics size={18} /> },
      { to: '/reports/transport', label: 'Báo cáo vận chuyển', icon: <IconChartBar size={18} />, roles: D },
    ],
  },
  { group: 'Quản trị', items: [{ to: '/users', label: 'Người dùng', icon: <IconUserShield size={18} />, roles: ['ADMIN'] }] },
];

export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure();
  const [pwOpen, setPwOpen] = useState(false);
  const user = useSession((s) => s.user)!;
  const { pathname } = useLocation();
  const active = (to: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 270, breakpoint: 'md', collapsed: { mobile: !opened } }} padding="md">
      <AppShell.Header className="app-header">
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" color="white" aria-label="Mở menu" />
            <IconReceipt2 size={26} />
            <Text fw={800} size="lg">
              TMS
            </Text>
            <Text size="sm" opacity={0.85} visibleFrom="sm">
              HQ5_VSN · Quản lý vận chuyển
            </Text>
          </Group>
          <Menu position="bottom-end" width={240}>
            <Menu.Target>
              <UnstyledButton className="user-button">
                <Group gap={8} wrap="nowrap">
                  <Avatar size={30} radius="xl" color="white" variant="filled">
                    <Text c="blue.8" fw={700} size="sm">
                      {user.fullName.trim().split(/\s+/).pop()?.[0] ?? 'U'}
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
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs">
        <AppShell.Section grow component={ScrollArea}>
          {MENU.map((g) => {
            const items = g.items.filter((i) => !i.roles || i.roles.includes(user.role));
            if (!items.length) return null;
            return (
              <div key={g.group ?? 'home'}>
                {g.group && <Text className="nav-group">{g.group}</Text>}
                {items.map((i) => (
                  <NavLink key={i.to} component={Link} to={i.to} label={i.label} leftSection={i.icon} active={active(i.to)} onClick={close} className="nav-link" />
                ))}
              </div>
            );
          })}
        </AppShell.Section>
        <Text size="xs" c="dimmed" ta="center" py={6}>
          TMS HQ5_VSN · v1.0
        </Text>
      </AppShell.Navbar>
      <AppShell.Main className="app-main">
        <Outlet />
      </AppShell.Main>
      <ChangePasswordModal opened={pwOpen} onClose={() => setPwOpen(false)} />
    </AppShell>
  );
}
