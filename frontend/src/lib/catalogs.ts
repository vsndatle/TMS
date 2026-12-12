import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api';
import { fold } from './format';
import type { GroupedOption } from './options';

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
export type Catalog = ReturnType<typeof useCatalog>;

export function useCatalog(kind: CatalogKind) {
  const q = useQuery({ queryKey: catalogKey(kind), queryFn: () => api<CatalogItem[]>(`/catalogs/${kind}/options`), staleTime: 60_000 });
  return useMemo(() => {
    const items = q.data ?? [];
    const byId = new Map(items.map((i) => [i.id, i]));
    // Tìm được theo tên, mã, mã số thuế (TreeSelect tìm cả trong keywords)
    const toOption = (i: CatalogItem): GroupedOption => ({
      value: String(i.id),
      label: i.isActive ? i.name : `${i.name} (ngừng dùng)`,
      keywords: [i.code, i.taxCode].filter(Boolean).join(' '),
    });
    const active = items.filter((i) => i.isActive).map(toOption);
    const activeIds = new Set(items.filter((i) => i.isActive).map((i) => i.id));
    return {
      items,
      loading: q.isLoading,
      name: (id: number | null | undefined) => (id ? (byId.get(id)?.name ?? `#${id}`) : ''),
      /** Lựa chọn cho ô chọn (IdSelect): mục đang dùng + mục ngừng dùng đang được chọn (để không mất tên) */
      options: (selected?: (number | null | undefined)[]): GroupedOption[] => items.filter((i) => i.isActive || selected?.includes(i.id)).map(toOption),
      /**
       * Lựa chọn của một ô trong lưới nhập: mục đang dùng (cùng một mảng cho mọi dòng, lưới không dựng lại cột mỗi phím gõ) + mục ngừng
       * dùng ô đang giữ
       */
      rowOptions: (id: number | null | undefined): GroupedOption[] => {
        const item = id ? byId.get(id) : undefined;
        return item && !activeIds.has(item.id) ? [...active, toOption(item)] : active;
      },
    };
  }, [q.data, q.isLoading]);
}

/**
 * Dán chữ vào cột chọn danh mục của lưới (từ Excel, kéo điền): khớp đúng tên hoặc đúng mã, không phân biệt hoa thường, dấu. Không khớp
 * thì ô giữ nguyên (SheetGrid). Không khớp theo Id: dán "3" không thành mục có Id 3
 */
export function matchCatalog(options: GroupedOption[], text: string): GroupedOption | undefined {
  const t = fold(text.trim());
  if (!t) return undefined;
  return options.find((o) => fold(o.label) === t) ?? options.find((o) => (o.keywords ?? '').split(' ').some((k) => k && fold(k) === t));
}
