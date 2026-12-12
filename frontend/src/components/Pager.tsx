import { Group, NativeSelect, Pagination, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { fmtNum } from '../lib/format';

/** Số dòng mỗi trang chọn được (máy chủ nhận tối đa 200) */
export const PAGE_SIZES = [20, 50, 100, 200] as const;

interface Props {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  /** Bên cạnh số dòng: tổng tiền theo điều kiện lọc... */
  extra?: ReactNode;
  pageSizes?: readonly number[];
  onPageSize?: (size: number) => void;
}

const CONTROL_LABEL: Record<string, string> = { first: 'Trang đầu', previous: 'Trang trước', next: 'Trang sau', last: 'Trang cuối' };

/** Chân lưới (như MES): "Hiển thị 1–20 trong 36 dòng", chọn số dòng mỗi trang, phân trang */
export function Pager({ page, pageSize, total, onPage, extra, pageSizes, onPageSize }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const to = Math.min(total, page * pageSize);
  // Trang vượt trang cuối (vừa xóa dòng cuối): không hiện "41–40"
  const from = total === 0 ? 0 : Math.min((page - 1) * pageSize + 1, to);
  const choosable = !!pageSizes?.length && !!onPageSize;
  return (
    <Group justify="space-between" px="sm" py={6} gap="xs" className="grid-foot">
      <Group gap="md">
        <Text size="sm">
          Hiển thị{' '}
          <b>
            {fmtNum(from)}–{fmtNum(to)}
          </b>{' '}
          trong <b>{fmtNum(total)}</b> dòng
        </Text>
        {extra}
      </Group>
      {(pages > 1 || choosable) && (
        <Group gap="sm" wrap="wrap">
          {choosable && (
            <NativeSelect
              size="xs"
              aria-label="Số dòng mỗi trang"
              data={pageSizes!.map((n) => ({ value: String(n), label: `${fmtNum(n)} / trang` }))}
              value={String(pageSize)}
              onChange={(e) => onPageSize!(Number(e.currentTarget.value))}
            />
          )}
          <nav aria-label="Phân trang">
            <Pagination
              size="sm"
              total={pages}
              value={page}
              onChange={onPage}
              getControlProps={(c) => ({ 'aria-label': CONTROL_LABEL[c] })}
              getItemProps={(p) => ({ 'aria-label': `Trang ${p}` })}
            />
          </nav>
        </Group>
      )}
    </Group>
  );
}
