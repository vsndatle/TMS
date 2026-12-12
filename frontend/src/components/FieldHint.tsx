import { Tooltip } from '@mantine/core';
import { IconHelpCircle } from '@tabler/icons-react';
import { cloneElement, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from 'react';

const HINT_STYLES = { tooltip: { maxWidth: 'min(300px, calc(100vw - 32px))', lineHeight: 1.45 } };

interface HintableProps {
  label?: ReactNode;
  description?: ReactNode;
  withAsterisk?: boolean;
  required?: boolean;
  classNames?: Record<string, string>;
  onKeyUp?: (e: KeyboardEvent<HTMLElement>) => void;
  onBlur?: (e: FocusEvent<HTMLElement>) => void;
}

/**
 * Chú thích của một ô trong popup (quy tắc nhập, ý nghĩa ô tích, lý do bị khóa) đặt sau dấu "?" cạnh nhãn thay vì dòng mô tả dưới nhãn: dòng
 * mô tả dài làm ô đó cao hơn, các ô, ô tích cùng hàng lệch nhau (task 5.171). Rê chuột hoặc chạm vào dấu "?" thì hiện; Tab tới ô cũng hiện (bấm
 * chuột vào ô, ô tự focus khi mở popup thì không). Chú thích vẫn gắn vào ô làm `description` (ẩn khỏi mắt) để trình đọc màn hình đọc; ô đã có
 * `description` riêng (lý do khóa theo phân quyền, trạng thái đang tải) thì giữ hiện, chú thích chỉ ở dấu "?". Không thêm thẻ bọc: lưới, `Group
 * grow` vẫn nhận đúng ô
 */
export function FieldHint({ hint, children }: { hint?: ReactNode; children: ReactElement<HintableProps> }) {
  const [hover, setHover] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  if (!hint) return children;
  const p = children.props;
  const star = p.withAsterisk ?? p.required;
  const mark = (
    <Tooltip label={hint} opened={hover || keyboard} multiline withArrow position="top-start" styles={HINT_STYLES}>
      <span
        className="field-hint"
        aria-hidden
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        // Nằm trong <label>: bấm, chạm không đưa focus vào ô, không đổi ô tích; chạm trên điện thoại thì mở, chạm chỗ khác thì đóng
        onClick={(e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          setHover(true);
        }}
      >
        <IconHelpCircle size={15} stroke={1.75} />
      </span>
    </Tooltip>
  );
  return cloneElement(children, {
    // Dấu * tự vẽ trước dấu "?" (Mantine đặt dấu * sau cùng nhãn)
    label: (
      <>
        {p.label}
        {star && (
          <span className="field-hint-star" aria-hidden>
            {' *'}
          </span>
        )}
        {mark}
      </>
    ),
    // Ô tích không có withAsterisk: không truyền xuống (React báo thuộc tính lạ trên thẻ input)
    ...(star !== undefined ? { withAsterisk: false } : {}),
    ...(p.description ? {} : { description: hint, classNames: { ...p.classNames, description: 'field-hint-sr' } }),
    onKeyUp: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Tab') setKeyboard(true);
      p.onKeyUp?.(e);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      setKeyboard(false);
      p.onBlur?.(e);
    },
  });
}
