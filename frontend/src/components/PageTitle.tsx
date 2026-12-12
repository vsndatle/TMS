import { Group, Title, Tooltip, VisuallyHidden } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/**
 * Tiêu đề màn hình (như MES). Chú thích (màn này dùng để làm gì) không chiếm một dòng riêng: rê chuột, chạm vào tiêu đề hoặc Tab tới
 * nút ⓘ thì hiện. Trình đọc màn hình vẫn đọc chú thích ngay sau tiêu đề. Chú thích chỉ là chữ: không đặt link, nút vào đây.
 */
export function PageTitle({ title, description, infoLabel = 'Màn này dùng để làm gì' }: { title: string; description?: ReactNode; infoLabel?: string }) {
  const heading = (
    <Title order={1} className="page-title-text">
      {title}
    </Title>
  );
  if (!description) return heading;
  return (
    <Tooltip
      label={description}
      multiline
      w={420}
      position="bottom-start"
      withArrow
      openDelay={150}
      events={{ hover: true, focus: true, touch: true }}
      styles={{ tooltip: { maxWidth: 'calc(100vw - 32px)', lineHeight: 1.45 } }}
    >
      <Group gap={6} wrap="nowrap" className="page-title">
        {heading}
        <button type="button" className="page-title-btn focus-ring" aria-label={infoLabel}>
          <IconInfoCircle size={16} stroke={1.6} className="page-title-info" aria-hidden />
        </button>
        <VisuallyHidden>{description}</VisuallyHidden>
      </Group>
    </Tooltip>
  );
}
