import { Badge, Button, Group, Modal, SegmentedControl, Stack, Switch, TextInput } from '@mantine/core';
import { IconEdit, IconFilterOff, IconPlus, IconRefresh, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { PICK_ROW } from '../components/ActionButton';
import { DataGrid, type Column } from '../components/DataGrid';
import { EmptyState } from '../components/EmptyState';
import { PAGE_SIZES, Pager } from '../components/Pager';
import { ToolButton, ToolSep, Toolbar } from '../components/Toolbar';
import { WorkPage } from '../components/WorkPage';
import { confirmDelete, notifyError, notifyOk } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { catalogKey, type CatalogItem, type CatalogKind } from '../lib/catalogs';
import { errorText } from '../lib/format';

interface KindInfo {
  title: string;
  label: string;
  /** Mã do hệ thống tự sinh */
  autoCode: boolean;
  taxCode?: boolean;
  source?: boolean;
  codeLabel: string;
  nameLabel: string;
}

const INFO: Record<CatalogKind, KindInfo> = {
  customers: { title: 'Khách hàng', label: 'khách hàng', autoCode: false, source: true, codeLabel: 'Mã khách hàng', nameLabel: 'Tên khách hàng' },
  locations: { title: 'Danh mục địa điểm', label: 'địa điểm', autoCode: true, codeLabel: 'Mã địa điểm', nameLabel: 'Tên địa điểm' },
  'cost-types': { title: 'Danh mục loại chi phí', label: 'loại chi phí', autoCode: true, codeLabel: 'Mã chi phí', nameLabel: 'Tên loại chi phí' },
  carriers: { title: 'Danh mục nhà vận chuyển', label: 'nhà vận chuyển', autoCode: true, taxCode: true, codeLabel: 'Mã nhà vận chuyển', nameLabel: 'Tên nhà vận chuyển' },
  'accounting-units': { title: 'Đơn vị hạch toán', label: 'đơn vị hạch toán', autoCode: false, source: true, codeLabel: 'Mã đơn vị', nameLabel: 'Tên đơn vị hạch toán' },
  'invoice-companies': {
    title: 'Công ty xuất hóa đơn',
    label: 'công ty xuất hóa đơn',
    autoCode: false,
    taxCode: true,
    source: true,
    codeLabel: 'Mã công ty (theo BRAVO)',
    nameLabel: 'Tên công ty',
  },
};

interface Form {
  id: number | null;
  code: string;
  name: string;
  taxCode: string;
  isActive: boolean;
}
const EMPTY: Form = { id: null, code: '', name: '', taxCode: '', isActive: true };

const toForm = (r: CatalogItem): Form => ({ id: r.id, code: r.code, name: r.name, taxCode: r.taxCode ?? '', isActive: r.isActive });

export function CatalogPage({ kind }: { kind: CatalogKind }) {
  const info = INFO[kind];
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<Form | null>(null);

  // Đổi danh mục (cùng component) thì xóa bộ lọc
  useEffect(() => {
    setQ('');
    setSearch('');
    setStatus('all');
    setPage(1);
    setSelected(null);
    setForm(null);
  }, [kind]);

  const list = useQuery({
    queryKey: ['catalog', kind, search, status, page, pageSize],
    queryFn: () => api<Paged<CatalogItem>>(`/catalogs/${kind}${qs({ q: search, status: status === 'all' ? '' : status, page, pageSize })}`),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  const sel = rows.find((r) => r.id === selected) ?? null;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['catalog', kind] });
    void qc.invalidateQueries({ queryKey: catalogKey(kind) });
  };

  const save = useMutation({
    mutationFn: (f: Form) => {
      const body = { code: info.autoCode ? null : f.code, name: f.name, isActive: f.isActive, ...(info.taxCode ? { taxCode: f.taxCode } : {}) };
      return f.id ? api(`/catalogs/${kind}/${f.id}`, { method: 'PUT', body }) : api(`/catalogs/${kind}`, { method: 'POST', body });
    },
    onSuccess: () => {
      notifyOk('Đã lưu.');
      setForm(null);
      refresh();
    },
    onError: notifyError,
  });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/catalogs/${kind}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifyOk('Đã xóa.');
      setSelected(null);
      refresh();
    },
    onError: notifyError,
  });

  const columns = useMemo<Column<CatalogItem>[]>(
    () => [
      { key: 'code', title: info.codeLabel, format: 'code' },
      { key: 'name', title: info.nameLabel, maxWidth: 420 },
      ...(info.taxCode ? [{ key: 'taxCode', title: 'Mã số thuế' }] : []),
      ...(info.source ? [{ key: 'source', title: 'Nguồn', render: (r: CatalogItem) => (r.source === 'MANUAL' ? 'Nhập tay' : (r.source ?? '')) }] : []),
      {
        key: 'isActive',
        title: 'Trạng thái',
        render: (r) => (
          <Badge variant="light" color={r.isActive ? 'teal' : 'gray'} style={{ textTransform: 'none' }}>
            {r.isActive ? 'Đang dùng' : 'Ngừng dùng'}
          </Badge>
        ),
      },
    ],
    [info],
  );

  const applySearch = () => {
    setSearch(q);
    setPage(1);
  };
  const filtered = search !== '' || status !== 'all';
  const clear = () => {
    setQ('');
    setSearch('');
    setStatus('all');
    setPage(1);
  };

  return (
    <WorkPage
      title={info.title}
      subtitle={`Danh mục ${info.label}. Bấm một dòng để chọn rồi dùng thanh công cụ; bấm đúp (hoặc Enter) để sửa.${info.autoCode ? ' Mã do hệ thống tự sinh.' : ''}`}
      toolbar={
        <Toolbar label={`Thao tác với ${info.label}`}>
          <ToolButton icon={IconPlus} tone="blue" onClick={() => setForm(EMPTY)}>
            Thêm mới
          </ToolButton>
          <ToolButton icon={IconEdit} blockedReason={sel ? null : PICK_ROW} onClick={() => sel && setForm(toForm(sel))}>
            Sửa
          </ToolButton>
          <ToolButton icon={IconTrash} tone="red" blockedReason={sel ? null : PICK_ROW} loading={remove.isPending} onClick={() => sel && confirmDelete(`${info.label} "${sel.name}"`, () => remove.mutate(sel.id))}>
            Xóa
          </ToolButton>
          <ToolSep />
          <ToolButton icon={IconRefresh} loading={list.isFetching && !list.isLoading} onClick={() => void list.refetch()}>
            Làm mới
          </ToolButton>
        </Toolbar>
      }
      filters={
        <Group align="flex-end" gap="sm" wrap="wrap">
          <TextInput
            label="Tìm kiếm"
            placeholder={`Mã, tên${info.taxCode ? ', mã số thuế' : ''}`}
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && applySearch()}
            w={300}
          />
          <Button leftSection={<IconSearch size={16} />} onClick={applySearch}>
            Tìm kiếm
          </Button>
          <SegmentedControl
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            data={[
              { value: 'all', label: 'Tất cả' },
              { value: 'active', label: 'Đang dùng' },
              { value: 'inactive', label: 'Ngừng dùng' },
            ]}
          />
          {filtered && (
            <Button variant="subtle" color="gray" leftSection={<IconFilterOff size={16} />} onClick={clear}>
              Xóa lọc
            </Button>
          )}
        </Group>
      }
    >
      <DataGrid
        label={`Danh sách ${info.label}`}
        widthKey={`catalog-${kind}`}
        fill
        dense
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        indexOffset={(page - 1) * pageSize}
        selectedKey={selected}
        onRowClick={(r) => setSelected(r.id)}
        onRowDoubleClick={(r) => setForm(toForm(r))}
        loading={list.isFetching}
        error={list.isError ? errorText(list.error) : null}
        onRetry={() => void list.refetch()}
        empty={<EmptyState filtered={filtered} what={info.label} onClear={clear} hint={`Chưa có ${info.label}. Bấm Thêm mới trên thanh công cụ để tạo.`} />}
        footer={
          <Pager
            page={page}
            pageSize={pageSize}
            total={list.data?.total ?? 0}
            onPage={setPage}
            pageSizes={PAGE_SIZES}
            onPageSize={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        }
      />

      <Modal opened={!!form} onClose={() => setForm(null)} title={form?.id ? `Sửa ${info.label}` : `Thêm ${info.label}`} centered>
        {form && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(form);
            }}
          >
            <Stack>
              <TextInput
                label={info.codeLabel}
                value={info.autoCode && !form.id ? '(Tự động)' : form.code}
                disabled={info.autoCode}
                required={!info.autoCode}
                maxLength={30}
                onChange={(e) => setForm({ ...form, code: e.currentTarget.value })}
              />
              <TextInput label={info.nameLabel} required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} data-autofocus />
              {info.taxCode && <TextInput label="Mã số thuế" maxLength={30} value={form.taxCode} onChange={(e) => setForm({ ...form, taxCode: e.currentTarget.value })} />}
              <Switch label="Đang sử dụng" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.currentTarget.checked })} />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setForm(null)}>
                  Hủy
                </Button>
                <Button type="submit" loading={save.isPending}>
                  Lưu
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Modal>
    </WorkPage>
  );
}
