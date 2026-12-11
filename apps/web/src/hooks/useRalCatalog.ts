import { useEffect, useState } from 'react';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { formatRalLabel, type RalCatalogItem } from '../lib/ral';

/** Load RAL colours from the Ops catalog for display labels. */
export function useRalCatalog() {
  const { user } = useAuth();
  const canRead = can(
    user,
    'catalog:read',
    'catalog:manage',
    'jobs:read',
    'jobs:read_own',
    'jobs:export',
    'dashboard:read',
    'dashboard:export',
    'leads:read',
    'leads:read_own',
    'leads:create',
    'leads:update_own'
  );
  const [items, setItems] = useState<RalCatalogItem[]>([]);

  useEffect(() => {
    if (!canRead) {
      setItems([]);
      return;
    }
    let cancelled = false;
    api<{ data: RalCatalogItem[] }>('/catalog/ral-colors')
      .then((res) => {
        if (cancelled) return;
        setItems(res.data || []);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canRead]);

  return {
    ralCatalog: items,
    formatRal: (code: string | null | undefined) => formatRalLabel(code, items),
  };
}
