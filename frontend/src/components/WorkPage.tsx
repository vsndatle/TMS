import { Group } from '@mantine/core';
import type { ReactNode } from 'react';
import { PageTitle } from './PageTitle';

interface Props {
  title: string;
  /** Chú thích của màn: hiện khi rê chuột vào tiêu đề (nút ⓘ) */
  subtitle?: ReactNode;
  /** Cạnh tiêu đề: trạng thái chứng từ, nhãn nhỏ */
  meta?: ReactNode;
  /** Thanh công cụ (`<Toolbar>`) */
  toolbar?: ReactNode;
  /** Dải điều kiện lọc (nền xám) dưới thanh công cụ */
  filters?: ReactNode;
  /**
   * Màn dài cuộn cả trang (màn sửa chứng từ): tiêu đề và thanh công cụ dính trên cùng khi cuộn. Mặc định (màn danh sách) trang vừa khít
   * vùng nội dung, lưới kéo kín đến chân trang và tự cuộn bên trong
   */
  scroll?: boolean;
  children: ReactNode;
}

/**
 * Trang làm việc (như WorkPage của MES): tiêu đề, thanh công cụ, dải lọc, phần thân. Không còn dòng "TMS / nhóm / màn": menu bên trái đã
 * cho biết đang ở đâu.
 */
export function WorkPage({ title, subtitle, meta, toolbar, filters, scroll, children }: Props) {
  return (
    <div className="work-page" data-scroll={scroll || undefined}>
      <div className="work-top">
        <header className="work-head">
          <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
            <PageTitle title={title} description={subtitle} />
            {meta}
          </Group>
        </header>
        {toolbar}
      </div>
      {filters && <div className="work-filters">{filters}</div>}
      <div className="work-body">{children}</div>
    </div>
  );
}
