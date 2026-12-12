import { Badge, Group, Input, Pagination, Paper, Select, Table, Text, Title, type SelectProps } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import type { ReactNode } from 'react';
import { errorText } from '../lib/format';

/** Tiêu đề trang: đường dẫn nhỏ + tên trang + nút thao tác bên phải */
export function PageHeader({ title, crumb, actions }: { title: string; crumb?: string; actions?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" mb="md" wrap="wrap">
      <div>
        <Text size="xs" c="dimmed">
          TMS / {crumb ?? title}
        </Text>
        <Title order={2}>{title}</Title>
      </div>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}

/** Khung trắng có viền cho từng khối nội dung */
export function Panel({ title, right, children, p = 'md' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; p?: string }) {
  return (
    <Paper withBorder radius="md" p={p} mb="md">
      {(title || right) && (
        <Group justify="space-between" mb="sm" wrap="wrap">
          {title ? <Text className="panel-title">{title}</Text> : <span />}
          {right && <Group gap="xs">{right}</Group>}
        </Group>
      )}
      {children}
    </Paper>
  );
}

export function StatusBadge({ map, value }: { map: Record<number, { label: string; color: string }>; value: number | null | undefined }) {
  if (!value || !map[value]) return null;
  return (
    <Badge color={map[value].color} variant="light" radius="sm" style={{ textTransform: 'none' }}>
      {map[value].label}
    </Badge>
  );
}

/** Ô chọn mã số (Id) dùng chuỗi cho Mantine, trả về number | null */
export function IdSelect({ value, onChange, ...rest }: Omit<SelectProps, 'value' | 'onChange'> & { value: number | null | undefined; onChange: (v: number | null) => void }) {
  return <Select searchable clearable nothingFoundMessage="Không có dữ liệu" {...rest} value={value ? String(value) : null} onChange={(v) => onChange(v ? Number(v) : null)} />;
}

/**
 * Khoảng ngày "từ – đến" trong bộ lọc: hai ô luôn nằm cùng một dòng dưới một nhãn (phản hồi BA đợt 1: trước đây hai ô
 * riêng nên khi xuống dòng bị tách "từ" một dòng, "đến" dòng dưới).
 */
export function DateRangeInput({
  label,
  from,
  to,
  onChange,
  clearable = true,
  w = 140,
}: {
  label: string;
  from: string | null;
  to: string | null;
  onChange: (from: string | null, to: string | null) => void;
  clearable?: boolean;
  w?: number;
}) {
  return (
    <Input.Wrapper label={label}>
      <Group gap={6} wrap="nowrap">
        <DateInput aria-label={`${label}: từ ngày`} placeholder="Từ ngày" valueFormat="DD/MM/YYYY" clearable={clearable} value={from} onChange={(v) => onChange(v, to)} w={w} />
        <Text c="dimmed" size="sm">
          –
        </Text>
        <DateInput aria-label={`${label}: đến ngày`} placeholder="Đến ngày" valueFormat="DD/MM/YYYY" clearable={clearable} value={to} onChange={(v) => onChange(from, v)} w={w} />
      </Group>
    </Input.Wrapper>
  );
}

export interface Column<T> {
  key: string;
  title: ReactNode;
  render: (row: T, index: number) => ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  minWidth?: number;
}

/** Bảng danh sách có STT, cuộn ngang, phân trang */
export function DataTable<T>({
  columns,
  rows,
  total,
  page,
  pageSize,
  onPage,
  loading,
  rowKey,
  footer,
  minWidth = 900,
  onRowClick,
}: {
  columns: Column<T>[];
  rows: T[];
  total?: number;
  page?: number;
  pageSize?: number;
  onPage?: (p: number) => void;
  loading?: boolean;
  rowKey: (r: T) => string | number;
  footer?: ReactNode;
  minWidth?: number;
  onRowClick?: (r: T) => void;
}) {
  const start = page && pageSize ? (page - 1) * pageSize : 0;
  const pages = total && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <>
      <Table.ScrollContainer minWidth={minWidth} type="native">
        <Table striped highlightOnHover withTableBorder verticalSpacing={8} className="data-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={56}>STT</Table.Th>
              {columns.map((c) => (
                <Table.Th key={c.key} style={{ textAlign: c.align ?? 'left', width: c.width, minWidth: c.minWidth }}>
                  {c.title}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r, i) => (
              <Table.Tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                <Table.Td>{start + i + 1}</Table.Td>
                {columns.map((c) => (
                  <Table.Td key={c.key} style={{ textAlign: c.align ?? 'left' }}>
                    {c.render(r, i)}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
            {!rows.length && (
              <Table.Tr>
                <Table.Td colSpan={columns.length + 1}>
                  <Text c="dimmed" ta="center" py="md">
                    {loading ? 'Đang tải...' : 'Không có dữ liệu'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {(total !== undefined || footer) && (
        <Group justify="space-between" mt="sm" wrap="wrap">
          <Text size="sm" c="dimmed">
            {total !== undefined ? (total ? `Hiển thị ${start + 1} – ${start + rows.length} của ${total} dòng` : '0 dòng') : null}
          </Text>
          {footer}
          {onPage && pages > 1 && <Pagination size="sm" total={pages} value={page} onChange={onPage} />}
        </Group>
      )}
    </>
  );
}

export const notifyOk = (message: string) => notifications.show({ color: 'teal', message });
export const notifyError = (e: unknown) => notifications.show({ color: 'red', title: 'Không thực hiện được', message: errorText(e), autoClose: 8000 });

export function confirmDelete(what: string, onConfirm: () => void) {
  modals.openConfirmModal({
    title: 'Xác nhận xóa',
    children: <Text size="sm">Xóa {what}? Thao tác này không hoàn tác được.</Text>,
    labels: { confirm: 'Xóa', cancel: 'Hủy' },
    confirmProps: { color: 'red' },
    onConfirm,
  });
}
