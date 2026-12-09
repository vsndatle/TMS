import { create } from 'zustand';

export type Role = 'ADMIN' | 'DISPATCHER' | 'REQUESTER';

export interface SessionUser {
  id: number;
  username: string;
  fullName: string;
  phone: string | null;
  role: Role;
}

interface SessionState {
  status: 'loading' | 'anonymous' | 'ready';
  accessToken: string | null;
  user: SessionUser | null;
  notice: string | null;
  set: (s: Partial<Omit<SessionState, 'set' | 'reset'>>) => void;
  reset: (notice?: string | null) => void;
}

/** Access token chỉ giữ trong bộ nhớ; refresh token nằm trong cookie httpOnly do máy chủ đặt */
export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  accessToken: null,
  user: null,
  notice: null,
  set: (s) => set(s),
  reset: (notice = null) => set({ status: 'anonymous', accessToken: null, user: null, notice }),
}));

export const isDispatcher = (u: SessionUser | null) => u?.role === 'ADMIN' || u?.role === 'DISPATCHER';
export const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Quản trị', DISPATCHER: 'Điều phối vận chuyển', REQUESTER: 'Người yêu cầu' };
