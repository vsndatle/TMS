import { Button, Kbd, Tooltip } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import type { Icon } from '@tabler/icons-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { guardedLeave } from '../lib/leaveGuard';

/**
 * Thanh công cụ của màn: các thao tác cơ bản (Danh sách, Thêm mới, Sửa, Lưu, Xóa, Làm mới…) và thao tác riêng của màn (Lấy dữ liệu, Lấy
 * báo giá, Xuất Excel) nằm chung một dải gọn ở đầu màn, cùng một kiểu nút: chữ đậm vừa, biểu tượng màu chữ phụ (xanh: tạo mới, đỏ: xóa).
 * Màn sửa chứng từ dài thì dải dính trên cùng khi cuộn (WorkPage `scroll`), nút Lưu luôn trong tầm tay.
 */
export function Toolbar({ label, children, end }: { label: string; children: ReactNode; /** Phần bên phải dải (ghi chú, trạng thái) */ end?: ReactNode }) {
  return (
    <div role="toolbar" aria-label={label} className="toolbar">
      <div className="toolbar-main">{children}</div>
      {end && <div className="toolbar-end">{end}</div>}
    </div>
  );
}

/** Bấm thường vào liên kết của khung: đi qua guardedLeave (hỏi lại khi còn thay đổi chưa lưu); Ctrl, Shift + bấm vẫn mở tab mới */
export function leaveTo(e: MouseEvent<HTMLAnchorElement>, to: string, navigate: (to: string) => void) {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  guardedLeave(() => navigate(to));
}

/** Vạch ngăn giữa các nhóm nút */
export function ToolSep() {
  return <span className="toolbar-sep" aria-hidden />;
}

type Tone = 'blue' | 'red' | 'gray';

interface ToolButtonProps {
  icon: Icon;
  children: ReactNode;
  /** Màu biểu tượng: xanh cho thao tác tạo mới của màn, đỏ cho xóa; còn lại xám (màu chữ phụ) để thanh công cụ không thành dải nhiều màu */
  tone?: Tone;
  /** Thao tác chính của màn (Lưu): nền đặc, mỗi màn tối đa một nút */
  primary?: boolean;
  onClick?: () => void;
  /** Liên kết (Danh sách, Thêm mới): Ctrl + bấm mở tab mới như liên kết thường; còn thay đổi chưa lưu thì hỏi lại trước khi rời màn */
  to?: string;
  loading?: boolean;
  /** Có lý do thì nút trông như bị khóa, bấm không làm gì, rê chuột hoặc Tab tới thì hiện lý do (như ActionButton) */
  blockedReason?: string | null;
  /** Chú thích khi rê chuột */
  tip?: ReactNode;
  /** Phím tắt hiện trong chú thích, ví dụ "Ctrl+S" (màn tự gắn phím bằng useToolHotkeys) */
  shortcut?: string;
}

export function ToolButton({ icon: IconC, children, tone = 'gray', primary, onClick, to, loading, blockedReason, tip, shortcut }: ToolButtonProps) {
  const navigate = useNavigate();
  const blocked = !!blockedReason;
  const label = blockedReason ?? tip ?? (shortcut ? children : null);
  const tooltip = label ? (
    <span className="toolbar-tip">
      {label}
      {shortcut && !blocked && <Kbd size="xs">{shortcut}</Kbd>}
    </span>
  ) : null;
  const common = {
    size: 'compact-sm' as const,
    variant: primary ? ('filled' as const) : ('subtle' as const),
    color: primary ? 'blue' : 'dark',
    className: 'toolbar-btn',
    'data-tone': primary ? undefined : tone,
    leftSection: <IconC size={16} stroke={1.6} />,
    loading,
    'data-disabled': blocked || undefined,
    'aria-disabled': blocked || undefined,
  };
  const button =
    to && !blocked ? (
      <Button {...common} component={Link} to={to} onClick={(e: MouseEvent<HTMLAnchorElement>) => leaveTo(e, to, navigate)}>
        {children}
      </Button>
    ) : (
      <Button
        {...common}
        onClick={(e) => {
          if (blocked) e.preventDefault();
          else onClick?.();
        }}
      >
        {children}
      </Button>
    );
  // Luôn bọc Tooltip (tắt khi không có chú thích): đổi khóa/mở không dựng lại nút, focus bàn phím vẫn còn
  return (
    <Tooltip label={tooltip} disabled={!tooltip} multiline maw={320} openDelay={blocked ? 150 : 500} events={{ hover: true, focus: true, touch: blocked }}>
      {button}
    </Tooltip>
  );
}

/**
 * Phím tắt của thanh công cụ, bấm được cả khi đang gõ trong ô nhập, ô lưới: Ctrl+S lưu (không mở hộp lưu trang của trình duyệt).
 * `null`: thao tác đang không dùng được (không gắn phím)
 */
export function useToolHotkeys(keys: { save?: (() => void) | null }) {
  useHotkeys(keys.save ? [['mod+S', () => keys.save?.()]] : [], []);
}
