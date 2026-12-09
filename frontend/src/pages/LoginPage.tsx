import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconTruckDelivery } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { login } from '../lib/api';
import { errorText } from '../lib/format';
import { useSession } from '../lib/session';

export function LoginPage() {
  const notice = useSession((s) => s.notice);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Center mih="100vh" className="login-bg" p="md">
      <Paper withBorder shadow="md" radius="lg" p="xl" w={400} maw="100%">
        <form onSubmit={submit}>
          <Stack>
            <Stack gap={4} align="center">
              <IconTruckDelivery size={44} color="var(--mantine-color-blue-7)" />
              <Title order={2}>TMS HQ5_VSN</Title>
              <Text size="sm" c="dimmed">
                Quản lý booking vận chuyển
              </Text>
            </Stack>
            {notice && !error && (
              <Alert color="yellow" variant="light">
                {notice}
              </Alert>
            )}
            {error && (
              <Alert color="red" variant="light">
                {error}
              </Alert>
            )}
            <TextInput label="Tên đăng nhập" value={username} onChange={(e) => setUsername(e.currentTarget.value)} autoComplete="username" autoFocus required />
            <PasswordInput label="Mật khẩu" value={password} onChange={(e) => setPassword(e.currentTarget.value)} autoComplete="current-password" required />
            <Button type="submit" loading={busy} fullWidth size="md">
              Đăng nhập
            </Button>
            <Text size="xs" c="dimmed" ta="center">
              Quên mật khẩu: liên hệ quản trị hệ thống để đặt lại.
            </Text>
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}
