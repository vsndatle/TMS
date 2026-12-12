import { ActionIcon, Badge, Button, Group, Modal, PasswordInput, Stack, Switch, TextInput, Tooltip } from '@mantine/core';
import { IconEdit, IconKey, IconPlus, IconSearch } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable, OptionSelect, PageHeader, Panel, notifyError, notifyOk, type Column } from '../components/ui';
import { api, qs } from '../lib/api';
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
const fmtDateTime = (v: string | null) => (v ? new Date(v).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '');

export function UsersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [reset, setReset] = useState<{ user: UserRow; password: string } | null>(null);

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

  const columns: Column<UserRow>[] = [
    { key: 'username', title: 'Tên đăng nhập', render: (r) => r.username, width: 150 },
    { key: 'name', title: 'Họ tên', render: (r) => r.fullName, minWidth: 180 },
    { key: 'phone', title: 'Số điện thoại', render: (r) => r.phone ?? '', width: 120 },
    { key: 'dept', title: 'Bộ phận', render: (r) => r.department ?? '', minWidth: 140 },
    { key: 'role', title: 'Vai trò', render: (r) => ROLE_LABEL[r.role], width: 170 },
    {
      key: 'status',
      title: 'Trạng thái',
      width: 150,
      render: (r) => (
        <Group gap={4}>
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
    },
    { key: 'last', title: 'Đăng nhập gần nhất', render: (r) => fmtDateTime(r.lastLoginAt), width: 150 },
    {
      key: 'act',
      title: '',
      width: 90,
      align: 'right',
      render: (r) => (
        <Group gap={4} justify="flex-end" wrap="nowrap">
          <Tooltip label="Sửa">
            <ActionIcon
              variant="subtle"
              onClick={() => setForm({ id: r.id, username: r.username, password: '', fullName: r.fullName, phone: r.phone ?? '', department: r.department ?? '', role: r.role, isActive: r.isActive })}
            >
              <IconEdit size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Đặt lại mật khẩu">
            <ActionIcon variant="subtle" color="orange" onClick={() => setReset({ user: r, password: '' })}>
              <IconKey size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng"
        crumb="Quản trị / Người dùng"
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setForm({ id: null, username: '', password: '', fullName: '', phone: '', department: '', role: 'REQUESTER', isActive: true })}>
            Thêm người dùng
          </Button>
        }
      />
      <Panel>
        <Group mb="sm">
          <TextInput placeholder="Tìm theo tên đăng nhập, họ tên" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && setSearch(q)} w={320} />
          <Button variant="light" onClick={() => setSearch(q)}>
            Tìm kiếm
          </Button>
        </Group>
        <DataTable columns={columns} rows={list.data ?? []} loading={list.isLoading} rowKey={(r) => r.id} minWidth={1100} />
      </Panel>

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
    </>
  );
}
