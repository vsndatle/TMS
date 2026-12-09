import { QueryClient } from '@tanstack/react-query';
import { useSession, type SessionUser } from './session';

const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown = null,
  ) {
    super(message);
  }
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2, refetchOnWindowFocus: false, staleTime: 15_000 },
  },
});

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  noRefresh?: boolean;
}

interface LoginResult {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

let refreshing: Promise<boolean> | null = null;

function send(path: string, opts: Options, token: string | null) {
  return fetch(BASE + path, {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

/** Xin access token mới bằng cookie refresh; nhiều request cùng hết hạn dùng chung một lần gọi */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
      if (!res.ok) return false;
      const data = (await res.json()) as LoginResult;
      useSession.getState().set({ status: 'ready', accessToken: data.accessToken, user: data.user });
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export function endSession(notice: string | null = null) {
  queryClient.clear();
  useSession.getState().reset(notice);
  void fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
}

async function sendAuthed(path: string, opts: Options): Promise<Response> {
  let res = await send(path, opts, useSession.getState().accessToken);
  if (res.status === 401 && !opts.noRefresh && useSession.getState().status === 'ready') {
    if (await refreshSession()) res = await send(path, opts, useSession.getState().accessToken);
    if (res.status === 401) endSession('Phiên đăng nhập đã kết thúc. Hãy đăng nhập lại.');
  }
  return res;
}

async function toError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => null);
  const e = body?.error;
  return new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? `Lỗi máy chủ (${res.status}).`, e?.details ?? null);
}

export async function api<T = void>(path: string, opts: Options = {}): Promise<T> {
  const res = await sendAuthed(path, opts);
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Tải file (xuất Excel): lấy tên file từ Content-Disposition */
export async function download(path: string, fallbackName: string) {
  const res = await sendAuthed(path, {});
  if (!res.ok) throw await toError(res);
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function login(username: string, password: string) {
  const res = await send('/auth/login', { method: 'POST', body: { username, password } }, null);
  if (!res.ok) throw await toError(res);
  const data = (await res.json()) as LoginResult;
  useSession.getState().set({ status: 'ready', accessToken: data.accessToken, user: data.user, notice: null });
}

/** Mở trang: khôi phục phiên từ cookie refresh */
export async function bootstrap() {
  if (!(await refreshSession())) useSession.getState().reset(useSession.getState().notice);
}

/** Chuỗi truy vấn từ object, bỏ giá trị rỗng */
export function qs(params: Record<string, unknown>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
