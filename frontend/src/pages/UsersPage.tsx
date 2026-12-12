import { Badge, Button, Group, Modal, PasswordInput, Stack, Switch, TextInput } from '@mantine/core';
import { IconEdit, IconFilterOff, IconKey, IconRefresh, IconSearch, IconUserPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PICK_ROW } from '../components/ActionButton';
import { type Column } from '../components/DataGrid';
import { EmptyState } from '../components/EmptyState';
import { LocalDataGrid } from '../components/LocalDataGrid';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { OptionSelect, notifyError, notifyOk } from '../components/ui';
import { api, qs } from '../lib/api';
import { errorText, fmtNum } from '../lib/format';
import { ROLE_LABEL, type Role } from '../lib/session';

interface UserRow {
  id: number;
  username: string;
  fullName: string;
  phone: string | null;
  department: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  locked: boolean;
}
interface Form {
  id: number | null;
  username: string;
  password: string;
  fullName: string;
  phone: string;
  department: string;
  role: Role;
  isActive: boolean;
}

const MIN_PASSWORD = 8;
const roleOptions = (Object.keys(ROLE_LABEL) as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }));
const statusText = (r: UserRow) => `${r.isActive ? 'Hoạt động' : 'Ngừng'}${r.locked ? ', tạm khóa' : ''}`;

// Mọi người dùng tải về một lần: lọc theo cột ngay tại máy (mũi tên trên tiêu đề cột)
const COLUMNS: Column<UserRow>[] = [
  { key: 'username', title: 'Tên đăng nhập', format: 'code' },
  { key: 'fullName', title: 'Họ tên', maxWidth: 240 },
  { key: 'phone', title: 'Số điện thoại' },
  { key: 'department', title: 'Bộ phận', maxWidth: 220 },
  { key: 'role', title: 'Vai trò', render: (r) => ROLE_LABEL[r.role], filterValue: (r) => ROLE_LABEL[r.role] },
  {
    key: 'status',
    title: 'Trạng thái',
    render: (r) => (
      <Group gap={4} wrap="nowrap">
        <Badge variant="light" color={r.isActive ? 'teal' : 'gray'} style={{ textTransform: 'none' }}>
          {r.isActive ? 'Hoạt động' : 'Ngừng'}
        </Badge>
        {r.locked && (
          <Badge variant="light" color="red" style={{ textTransform: 'none' }}>
            Tạm khóa
          </Badge>
        )}
      </Group>
    ),
    filterValue: statusText,
  },
  { key: 'lastLoginAt', title: 'Đăng nhập gần nhất', format: 'datetime' },
];
const toForm = (r: UserRow): Form => ({ id: r.id, username: r.username, password: '', fullName: r.fullName, phone: r.phone ?? '', department: r.department ?? '', role: r.role, isActive: r.isActive });
const NEW_USER: Form = { id: null, username: '', password: '', fullName: '', phone: '', department: '', role: 'REQUESTER', isActive: true };

export function UsersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [reset, setReset] = useState<{ user: UserRow; password: string } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const list = useQuery({ queryKey: ['users', search], queryFn: () => api<UserRow[]>(`/users${qs({ q: search })}`) });

  const save = useMutation({
    mutationFn: (f: Form) => {
      const body = { fullName: f.fullName, phone: f.phone, department: f.department, role: f.role, isActive: f.isActive };
      return f.id ? api(`/users/${f.id}`, { method: 'PUT', body }) : api('/users', { method: 'POST', body: { ...body, username: f.username, password: f.password } });
    },
    onSuccess: () => {
      notifyOk('Đã lưu người dùng.');
      setForm(null);
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: notifyError,
  });

  const resetPw = useMutation({
    mutationFn: (r: { user: UserRow; password: string }) => api(`/users/${r.user.id}/reset-password`, { method: 'POST', body: { password: r.password } }),
    onSuccess: () => {
      notifyOk('Đã đặt lại mật khẩu, mở khóa và đăng xuất các phiên của người dùng.');
      setReset(null);
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: notifyError,
  });

  const rows = list.data ?? [];
  const sel = rows.find((r) => r.id === selected) ?? null;
  const applySearch = () => setSearch(q);
  const clear = () => {
    setQ('');
    setSearch('');
  };

  return (
    <WorkPage
      title="Người dùng"
      subtitle="Tài khoản đăng nhập TMS và vai trò. Bấm một dòng để chọn rồi dùng thanh công cụ; bấm đúp (hoặc Enter) để sửa. Lọc thêm bằng mũi tên trên tiêu đề cột."
      toolbar={
        <Toolbar label="Thao tác với người dùng">
          <ToolButton icon={IconUserPlus} tone="blue" onClick={() => setForm(NEW_USER)}>
            Thêm người dùng
          </ToolButton>
          <ToolButton icon={IconEdit} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && setForm(toForm(sel))}>
            Sửa
          </ToolButton>
          <ToolButton icon={IconKey} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && setReset({ user: sel, password: '' })} tip="Đặt mật khẩu mới, mở khóa và đăng xuất các phiên của người dùng">
            Đặt lại mật khẩu
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={list.isFetching && !list.isLoading} onClick={() => void list.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          <TextInput label="Tìm kiếm" placeholder="Tên đăng nhập, họ tên" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && applySearch()} w={300} />
          <Button leftSection={<IconSearch size={16} />} onClick={applySearch}>
            Tìm kiếm
          </Button>
          {search && (
            <Button variant="subtle" color="gray" leftSection={<IconFilterOff size={16} />} onClick={clear}>
              Xóa lọc
            </Button>
          )}
        </Group>
      }
    >
      <LocalDataGrid
        label="Danh sách người dùng"
        fill
        dense
        columns={COLUMNS}
        rows={rows}
        rowKey={(r) => r.id}
        selectedKey={selected}
        onRowClick={(r) => setSelected(r.id)}
        onRowDoubleClick={(r) => setForm(toForm(r))}
        loading={list.isFetching}
        error={list.isError ? errorText(list.error) : null}
        onRetry={() => void list.refetch()}
        empty={<EmptyState filtered={!!search} what="người dùng" onClear={clear} hint="Chưa có người dùng." />}
        footer={
          <Group px="sm" py={6} className="grid-foot">
            <span style={{ fontSize: 'var(--mantine-font-size-sm)' }}>
              Tổng <b>{fmtNum(rows.length)}</b> người dùng
            </span>
          </Group>
        }
      />

      <Modal opened={!!form} onClose={() => setForm(null)} title={form?.id ? 'Sửa người dùng' : 'Thêm người dùng'} centered>
        {form && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(form);
            }}
          >
            <Stack>
              <TextInput label="Tên đăng nhập" required disabled={!!form.id} value={form.username} onChange={(e) => setForm({ ...form, username: e.currentTarget.value })} description={form.id ? undefined : 'Chữ không dấu, số, dấu chấm, gạch; 3–50 ký tự'} />
              {!form.id && (
                <PasswordInput label="Mật khẩu" required value={form.password} onChange={(e) => setForm({ ...form, password: e.currentTarget.value })} description={`Tối thiểu ${MIN_PASSWORD} ký tự`} autoComplete="new-password" />
              )}
              <TextInput label="Họ tên" required maxLength={150} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.currentTarget.value })} />
              <TextInput label="Số điện thoại" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.currentTarget.value })} />
              <TextInput label="Bộ phận" maxLength={150} value={form.department} onChange={(e) => setForm({ ...form, department: e.currentTarget.value })} />
              <OptionSelect label="Vai trò" required clearable={false} data={roleOptions} value={form.role} onChange={(v) => v && setForm({ ...form, role: v as Role })} />
              <Switch label="Đang hoạt động" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.currentTarget.checked })} />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setForm(null)}>
                  Hủy
                </Button>
                <Button type="submit" loading={save.isPending} disabled={!form.id && form.password.length < MIN_PASSWORD}>
                  Lưu
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Modal>

      <Modal opened={!!reset} onClose={() => setReset(null)} title={`Đặt lại mật khẩu: ${reset?.user.username ?? ''}`} centered>
        {reset && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              resetPw.mutate(reset);
            }}
          >
            <Stack>
              <PasswordInput label="Mật khẩu mới" required value={reset.password} onChange={(e) => setReset({ ...reset, password: e.currentTarget.value })} description={`Tối thiểu ${MIN_PASSWORD} ký tự`} autoComplete="new-password" data-autofocus />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setReset(null)}>
                  Hủy
                </Button>
                <Button type="submit" color="orange" loading={resetPw.isPending} disabled={reset.password.length < MIN_PASSWORD}>
                  Đặt lại
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Modal>
    </WorkPage>
  );
}
