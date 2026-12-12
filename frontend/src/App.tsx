import { Center, Loader, MantineProvider } from '@mantine/core';
import { DatesProvider } from '@mantine/dates';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import 'dayjs/locale/vi';
import { Fragment, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { bootstrap, queryClient } from './lib/api';
import { useSession, type Role } from './lib/session';
import { BookingDetailReportPage } from './pages/BookingDetailReportPage';
import { BookingEditorPage } from './pages/BookingEditorPage';
import { BookingsPage } from './pages/BookingsPage';
import { CatalogPage } from './pages/CatalogPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RateCardsPage } from './pages/RateCardsPage';
import { TransportReportPage } from './pages/TransportReportPage';
import { TripEditorPage } from './pages/TripEditorPage';
import { TripsPage } from './pages/TripsPage';
import { UsersPage } from './pages/UsersPage';
import { theme } from './theme';

const D: Role[] = ['ADMIN', 'DISPATCHER'];

/** Chặn vào trang khi vai trò không đủ (API vẫn kiểm quyền lần nữa) */
function Only({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const role = useSession((s) => s.user?.role);
  return role && roles.includes(role) ? <>{children}</> : <Navigate to="/" replace />;
}

/** Màn sửa chứng từ dựng lại khi đổi đường dẫn (/bookings/new → /bookings/5 → /bookings/6) để không giữ dữ liệu phiếu trước */
function ByPath({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Fragment key={pathname}>{children}</Fragment>;
}

function AppRoutes() {
  const status = useSession((s) => s.status);
  useEffect(() => {
    void bootstrap();
  }, []);

  if (status === 'loading') {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }
  if (status === 'anonymous') {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="customers" element={<Only roles={D}><CatalogPage kind="customers" /></Only>} />
        <Route path="locations" element={<Only roles={D}><CatalogPage kind="locations" /></Only>} />
        <Route path="cost-types" element={<Only roles={D}><CatalogPage kind="cost-types" /></Only>} />
        <Route path="carriers" element={<Only roles={D}><CatalogPage kind="carriers" /></Only>} />
        <Route path="accounting-units" element={<Only roles={D}><CatalogPage kind="accounting-units" /></Only>} />
        <Route path="invoice-companies" element={<Only roles={D}><CatalogPage kind="invoice-companies" /></Only>} />
        <Route path="rate-cards" element={<Only roles={D}><RateCardsPage /></Only>} />
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="bookings/new" element={<ByPath><BookingEditorPage /></ByPath>} />
        <Route path="bookings/:id" element={<ByPath><BookingEditorPage /></ByPath>} />
        <Route path="trips" element={<Only roles={D}><TripsPage /></Only>} />
        <Route path="trips/new" element={<Only roles={D}><ByPath><TripEditorPage /></ByPath></Only>} />
        <Route path="trips/:id" element={<Only roles={D}><ByPath><TripEditorPage /></ByPath></Only>} />
        <Route path="reports/booking-detail" element={<BookingDetailReportPage />} />
        <Route path="reports/transport" element={<Only roles={D}><TransportReportPage /></Only>} />
        <Route path="users" element={<Only roles={['ADMIN']}><UsersPage /></Only>} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <MantineProvider theme={theme} defaultColorScheme="light">
      <DatesProvider settings={{ locale: 'vi', firstDayOfWeek: 1 }}>
        <QueryClientProvider client={queryClient}>
          <ModalsProvider labels={{ confirm: 'Đồng ý', cancel: 'Hủy' }}>
            <Notifications position="top-right" />
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </ModalsProvider>
        </QueryClientProvider>
      </DatesProvider>
    </MantineProvider>
  );
}
