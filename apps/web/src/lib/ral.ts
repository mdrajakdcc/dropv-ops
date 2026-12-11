export type RalCatalogItem = {
  code: string;
  name?: string;
  hex?: string;
  kind?: string;
};

/** Display "RAL7016 — Anthracite grey" when catalog name is known. */
export function formatRalLabel(
  code: string | null | undefined,
  catalog?: RalCatalogItem[] | null
): string {
  const raw = String(code || '').trim();
  if (!raw) return '—';
  if (!catalog?.length) return raw;

  const normalized = raw.toUpperCase().replace(/\s+/g, '');
  const item = catalog.find((c) => {
    const cNorm = String(c.code || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    return cNorm === normalized || cNorm === `RAL${normalized}` || `RAL${cNorm}` === normalized;
  });

  if (item?.name?.trim()) {
    return `${item.code || raw} — ${item.name.trim()}`;
  }
  return raw;
}
