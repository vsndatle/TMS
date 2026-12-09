import { Button, Group, Modal, PasswordInput, Stack } from '@mantine/core';
import { useState } from 'react';
import { api } from '../lib/api';
import { notifyError, notifyOk } from './ui';

export function ChangePasswordModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== next;

  const submit = async () => {
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      notifyOk('Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.');
      setCurrent('');
      setNext('');
      setConfirm('');
      onClose();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Đổi mật khẩu" centered>
      <Stack>
        <PasswordInput label="Mật khẩu hiện tại" value={current} onChange={(e) => setCurrent(e.currentTarget.value)} required />
        <PasswordInput label="Mật khẩu mới" description="Ít nhất 8 ký tự" value={next} onChange={(e) => setNext(e.currentTarget.value)} required />
        <PasswordInput label="Nhập lại mật khẩu mới" value={confirm} onChange={(e) => setConfirm(e.currentTarget.value)} error={mismatch ? 'Không khớp mật khẩu mới' : undefined} required />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={submit} loading={busy} disabled={!current || next.length < 8 || next !== confirm}>
            Đổi mật khẩu
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
