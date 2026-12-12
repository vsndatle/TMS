import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api';

export type CatalogKind = 'customers' | 'locations' | 'cost-types' | 'carriers' | 'accounting-units' | 'invoice-companies';

export interface CatalogItem {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  taxCode?: string | null;
  source?: string;
}

export const catalogKey = (kind: CatalogKind) => ['catalog-options', kind];

/** Toàn bộ mục của danh mục (cả mục ngừng dùng để hiện tên ở chứng từ cũ) */
export function useCatalog(kind: CatalogKind) {
  const q = useQuery({ queryKey: catalogKey(kind), queryFn: () => api<CatalogItem[]>(`/catalogs/${kind}/options`), staleTime: 60_000 });
  return useMemo(() => {
    const items = q.data ?? [];
    const byId = new Map(items.map((i) => [i.id, i]));
    return {
      items,
      loading: q.isLoading,
      name: (id: number | null | undefined) => (id ? (byId.get(id)?.name ?? `#${id}`) : ''),
      /** Dữ liệu cho Select: mục đang dùng + mục ngừng dùng đang được chọn (để không mất tên) */
      options: (selected?: (number | null | undefined)[]) =>
        items.filter((i) => i.isActive || selected?.includes(i.id)).map((i) => ({ value: String(i.id), label: i.isActive ? i.name : `${i.name} (ngừng dùng)` })),
    };
  }, [q.data, q.isLoading]);
}
