import { Badge, Group, Input, Pagination, Paper, Table, Text, Title } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import type { ReactNode } from 'react';
import { errorText } from '../lib/format';
import type { GroupedOption } from '../lib/options';
import { DateField } from './DateField';
import { TreeSelect, type TreeSelectProps } from './TreeSelect';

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

type PickProps = Omit<TreeSelectProps, 'options' | 'value' | 'onChange' | 'withAsterisk'> & {
  data: GroupedOption[];
  /** Ô bắt buộc: dấu * cạnh nhãn */
  required?: boolean;
  /** Vẽ dấu * hay không, thay cho `required` (FieldHint tự vẽ dấu * trước dấu "?" nên truyền false) */
  withAsterisk?: boolean;
};

const NOT_FOUND = 'Không có dữ liệu khớp. Gõ một phần tên hoặc mã, không cần dấu.';

/**
 * Ô chọn danh mục theo Id, tìm như ô chọn của MES (TreeSelect): gõ không cần dấu, khớp đầu một từ của tên hoặc mã ("ha noi" ra
 * "Kho Hà Nội"), Enter chọn kết quả đầu, vào ô là bôi đen chữ để gõ thay luôn. Trả về number | null.
 */
export function IdSelect({ data, value, onChange, required, withAsterisk, clearable = true, ...rest }: PickProps & { value: number | null | undefined; onChange: (v: number | null) => void }) {
  return (
    <TreeSelect
      nothingFoundMessage={NOT_FOUND}
      emptyMessage="Chưa có dữ liệu"
      {...rest}
      options={data}
      value={value ? String(value) : null}
      onChange={(v) => onChange(v ? Number(v) : null)}
      // FieldHint tự vẽ dấu * trước dấu "?" và truyền withAsterisk={false}
      withAsterisk={withAsterisk ?? required}
      clearable={clearable}
      searchByValue={false}
    />
  );
}

/** Ô chọn trong danh sách cố định (trạng thái, mức độ ưu tiên...): cùng cách tìm như IdSelect, giá trị là chuỗi */
export function OptionSelect({ data, value, onChange, required, withAsterisk, ...rest }: PickProps & { value: string | null | undefined; onChange: (v: string | null) => void }) {
  return <TreeSelect nothingFoundMessage={NOT_FOUND} {...rest} options={data} value={value ?? null} onChange={onChange} withAsterisk={withAsterisk ?? required} searchByValue={false} />;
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
        <DateField aria-label={`${label}: từ ngày`} placeholder="Từ ngày" clearable={clearable} value={from} onChange={(v) => onChange(v || null, to)} w={w} />
        <Text c="dimmed" size="sm">
          –
        </Text>
        <DateField aria-label={`${label}: đến ngày`} placeholder="Đến ngày" clearable={clearable} value={to} minDate={from ?? undefined} onChange={(v) => onChange(from, v || null)} w={w} />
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
