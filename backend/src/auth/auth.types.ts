export type Role = 'ADMIN' | 'DISPATCHER' | 'REQUESTER';
export const ROLES: Role[] = ['ADMIN', 'DISPATCHER', 'REQUESTER'];

/** Người dùng của request (AuthGuard gắn vào req.user) */
export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  phone: string | null;
  role: Role;
  sessionId: string;
}

export interface JwtClaims {
  sub: number;
  usr: string;
  sid: string;
  typ: 'access';
}

/** Điều phối, quản trị: được làm mọi nghiệp vụ vận chuyển và sửa yêu cầu book xe của người khác */
export const isDispatcher = (u: AuthUser) => u.role === 'ADMIN' || u.role === 'DISPATCHER';
