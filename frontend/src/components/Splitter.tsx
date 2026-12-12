import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

// Kích thước khung kéo được (độ rộng cột trái, chiều cao khối cây của Nhân sự; độ rộng thanh bên), nhớ trên trình duyệt này

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));

/** Kích thước lưu ở localStorage (bọc try: chế độ riêng tư, chặn lưu trữ thì vẫn chạy với giá trị mặc định) */
export function useStoredSize(key: string, initial: number, min: number, max: number) {
  const [size, setSize] = useState(() => {
    try {
      const v = Number(localStorage.getItem(key));
      return Number.isFinite(v) && v >= min && v <= max ? v : initial;
    } catch {
      return initial;
    }
  });
  const save = useCallback(
    (v: number) => {
      const next = clamp(v, min, max);
      setSize(next);
      try {
        localStorage.setItem(key, String(next));
      } catch {
        // Không lưu được thì chỉ mất ghi nhớ khi tải lại trang
      }
    },
    [key, min, max],
  );
  return [size, save] as const;
}

/** Kéo để thu gọn (thanh bên): kéo nhỏ hơn `below` thì thu gọn; đang thu gọn thì kéo ra quá `below` là mở lại */
export interface SplitterCollapse {
  collapsed: boolean;
  /** Kích thước khi thu gọn: điểm bắt đầu kéo lúc đang thu gọn */
  size: number;
  below: number;
  /** Lúc kéo: hiện trước trạng thái sẽ có khi thả tay, đổi thẳng trên DOM (không vẽ lại cả màn mỗi lần chuột di) */
  preview: (collapsed: boolean) => void;
  onChange: (collapsed: boolean) => void;
}

interface SplitterProps {
  /** Khung chứa biến CSS kích thước: lúc kéo chỉ đổi biến này, thả tay mới lưu (không vẽ lại cả màn mỗi lần chuột di) */
  target: RefObject<HTMLElement | null>;
  cssVar: string;
  /** vertical: thanh dọc đổi độ rộng cột; horizontal: thanh ngang đổi chiều cao khối trên */
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  /** Tên đọc của thanh (vai trò separator) */
  label: string;
  /** Chú thích khi rê chuột: cách dùng. Không có thì dùng `label` */
  title?: string;
  /** Bấm đúp thì về kích thước này (đang thu gọn thì mở lại) */
  resetTo?: number;
  collapse?: SplitterCollapse;
  className?: string;
  /**
   * Kích thước đang hiện của khung (px). Có khi khung co nhỏ hơn `value` đã lưu (cột `minmax` ở màn hẹp): kéo, phím mũi tên bắt đầu từ
   * kích thước đang thấy, không nhảy (Cập nhật cụm, phase 5.64)
   */
  measure?: () => number | null | undefined;
}

/**
 * Thanh kéo đổi kích thước: chuột, chạm, hoặc Tab tới rồi dùng phím mũi tên (Shift: bước lớn; Home, End: nhỏ nhất, lớn nhất).
 * Có `collapse`: mũi tên giảm ở mức nhỏ nhất thì thu gọn, mũi tên tăng hoặc End lúc đang thu gọn thì mở lại.
 */
export function Splitter({ target, cssVar, orientation, value, min, max, onCommit, label, title, resetTo, collapse, className, measure }: SplitterProps) {
  const drag = useRef<{ start: number; base: number; current: number; collapsed: boolean } | null>(null);
  const handle = useRef<HTMLDivElement>(null);
  const pos = (e: PointerEvent) => (orientation === 'vertical' ? e.clientX : e.clientY);
  const shown = () => {
    const m = measure?.();
    return m != null && Number.isFinite(m) && m > 0 ? clamp(m, min, max) : value;
  };
  // Bị gỡ giữa lúc kéo (phiên hết hạn chuyển trang): không để cả ứng dụng kẹt con trỏ kéo, không bôi đen được chữ
  useEffect(
    () => () => {
      if (drag.current) delete document.body.dataset.resizing;
    },
    [],
  );
  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    delete document.body.dataset.resizing;
    if (handle.current) delete handle.current.dataset.dragging;
    if (!collapse) return onCommit(d.current);
    // Trạng thái trên DOM về đúng trạng thái sau khi thả (React không vẽ lại khi trạng thái không đổi)
    collapse.preview(d.collapsed);
    if (d.collapsed !== collapse.collapsed) collapse.onChange(d.collapsed);
    if (d.collapsed) {
      // Thả tay ở trạng thái thu gọn: giữ kích thước cũ cho lần mở lại, trả biến CSS đã đổi lúc kéo
      target.current?.style.setProperty(cssVar, `${value}px`);
    } else {
      onCommit(d.current);
    }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const less = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const more = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (collapse?.collapsed) {
      if (e.key !== more && e.key !== 'End') return;
      e.preventDefault();
      return collapse.onChange(false);
    }
    if (collapse && e.key === less && value <= min) {
      e.preventDefault();
      return collapse.onChange(true);
    }
    const step = e.shiftKey ? 64 : 16;
    const now = shown();
    const next = e.key === less ? now - step : e.key === more ? now + step : e.key === 'Home' ? min : e.key === 'End' ? max : null;
    if (next === null) return;
    e.preventDefault();
    onCommit(clamp(next, min, max));
  };
  const collapsedNow = !!collapse?.collapsed;
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuenow={collapsedNow ? collapse!.size : value}
      aria-valuemin={collapse ? collapse.size : min}
      aria-valuemax={max}
      aria-valuetext={collapsedNow ? 'Đang thu gọn' : `${value} px`}
      title={title ?? label}
      ref={handle}
      className={['splitter', 'focus-ring', className].filter(Boolean).join(' ')}
      data-orientation={orientation}
      onKeyDown={key}
      onDoubleClick={
        resetTo == null
          ? undefined
          : () => {
              if (collapse?.collapsed) collapse.onChange(false);
              onCommit(resetTo);
            }
      }
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        // jsdom không có setPointerCapture
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const now = shown();
        drag.current = { start: pos(e), base: collapsedNow ? collapse!.size : now, current: now, collapsed: collapsedNow };
        document.body.dataset.resizing = orientation;
        // Chỉ thanh đang kéo sáng lên (body[data-resizing] chung cho mọi thanh)
        e.currentTarget.dataset.dragging = '';
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        // Đã thả nút mà không nhận được pointerup (Alt+Tab, thông báo hệ thống chiếm focus khi đang giữ chuột): kết thúc kéo
        if (e.buttons === 0) return end();
        const raw = d.base + pos(e) - d.start;
        if (collapse) {
          const folded = raw < collapse.below;
          if (folded !== d.collapsed) {
            d.collapsed = folded;
            collapse.preview(folded);
            // Đang thu gọn: các phần đi theo biến (ô logo) về độ rộng cũ như khi bấm nút rút gọn, không nhảy lúc thả tay
            if (folded) target.current?.style.setProperty(cssVar, `${value}px`);
          }
          if (folded) return;
        }
        d.current = clamp(raw, min, max);
        target.current?.style.setProperty(cssVar, `${d.current}px`);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    />
  );
}
