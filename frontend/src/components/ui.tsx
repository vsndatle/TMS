import { Badge, Group, Input, Paper, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import type { ReactNode } from 'react';
import { errorText } from '../lib/format';
import type { GroupedOption } from '../lib/options';
import { DateField } from './DateField';
import { TreeSelect, type TreeSelectProps } from './TreeSelect';

/** Khung trắng có viền cho từng khối nội dung */
export function Panel({ title, right, children, p = 'md' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; p?: string }) {
  return (
    <Paper withBorder radius="md" p={p}>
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

/**
 * Giá trị phân loại phụ (mức độ ưu tiên): chấm màu + chữ thường, không tô nhãn. Trên một dòng chỉ cột Trạng thái là nhãn màu, mắt tìm
 * trạng thái nhanh hơn khi cả lưới không loang màu
 */
export function DotLabel({ map, value }: { map: Record<number, { label: string; color: string }>; value: number | null | undefined }) {
  if (!value || !map[value]) return null;
  return (
    <span className="dot-label" style={{ ['--dot' as string]: `var(--mantine-color-${map[value].color}-6)` }}>
      {map[value].label}
    </span>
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
