import { ActionIcon, Badge, Button, Group, Modal, SegmentedControl, Stack, Switch, TextInput, Tooltip } from '@mantine/core';
import { IconEdit, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DataTable, PageHeader, Panel, confirmDelete, notifyError, notifyOk, type Column } from '../components/ui';
import { api, qs, type Paged } from '../lib/api';
import { catalogKey, type CatalogItem, type CatalogKind } from '../lib/catalogs';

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

export function CatalogPage({ kind }: { kind: CatalogKind }) {
  const info = INFO[kind];
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<Form | null>(null);

  // Đổi danh mục (cùng component) thì xóa bộ lọc
  useEffect(() => {
    setQ('');
    setSearch('');
    setStatus('all');
    setPage(1);
    setForm(null);
  }, [kind]);

  const list = useQuery({
    queryKey: ['catalog', kind, search, status, page],
    queryFn: () => api<Paged<CatalogItem>>(`/catalogs/${kind}${qs({ q: search, status: status === 'all' ? '' : status, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });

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
      refresh();
    },
    onError: notifyError,
  });

  const columns: Column<CatalogItem>[] = [
    { key: 'code', title: info.codeLabel, render: (r) => r.code, width: 160 },
    { key: 'name', title: info.nameLabel, render: (r) => r.name, minWidth: 260 },
    ...(info.taxCode ? [{ key: 'tax', title: 'Mã số thuế', render: (r: CatalogItem) => r.taxCode ?? '', width: 160 }] : []),
    ...(info.source ? [{ key: 'src', title: 'Nguồn', render: (r: CatalogItem) => (r.source === 'MANUAL' ? 'Nhập tay' : (r.source ?? '')), width: 110 }] : []),
    {
      key: 'active',
      title: 'Trạng thái',
      width: 130,
      render: (r) => (
        <Badge variant="light" color={r.isActive ? 'teal' : 'gray'} style={{ textTransform: 'none' }}>
          {r.isActive ? 'Đang dùng' : 'Ngừng dùng'}
        </Badge>
      ),
    },
    {
      key: 'act',
      title: '',
      width: 90,
      align: 'right',
      render: (r) => (
        <Group gap={4} justify="flex-end" wrap="nowrap">
          <Tooltip label="Sửa">
            <ActionIcon variant="subtle" onClick={() => setForm({ id: r.id, code: r.code, name: r.name, taxCode: r.taxCode ?? '', isActive: r.isActive })}>
              <IconEdit size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Xóa">
            <ActionIcon variant="subtle" color="red" onClick={() => confirmDelete(`${info.label} "${r.name}"`, () => remove.mutate(r.id))}>
              <IconTrash size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      ),
    },
  ];

  const data = list.data;
  return (
    <>
      <PageHeader
        title={info.title}
        crumb={`Danh mục master data / ${info.title}`}
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setForm(EMPTY)}>
            Thêm mới
          </Button>
        }
      />
      <Panel>
        <Group mb="sm" wrap="wrap">
          <TextInput
            placeholder={`Tìm theo mã, tên${info.taxCode ? ', mã số thuế' : ''}`}
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setSearch(q);
                setPage(1);
              }
            }}
            w={320}
          />
          <Button
            variant="light"
            onClick={() => {
              setSearch(q);
              setPage(1);
            }}
          >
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
        </Group>
        <DataTable columns={columns} rows={data?.items ?? []} total={data?.total} page={page} pageSize={20} onPage={setPage} loading={list.isLoading} rowKey={(r) => r.id} minWidth={700} />
      </Panel>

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
    </>
  );
}
