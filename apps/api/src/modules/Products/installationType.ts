import { PRODUCT_INSTALLATION_TYPES, type ProductInstallationType } from './product.model';

export { PRODUCT_INSTALLATION_TYPES, type ProductInstallationType };

/** Mountings that need civil work (cutting into a wall or the ground). */
export const INSERT_INSTALLATION_TYPES: readonly ProductInstallationType[] = ['wall_insert', 'ground_insert'];

export function isInsertInstallation(value?: string | null): boolean {
  return INSERT_INSTALLATION_TYPES.includes(value as ProductInstallationType);
}

/**
 * Reads an installation type from any spelling the website or Stripe metadata uses:
 * "ground_insert", "Ground Insert", "Wall Insert", "Wall Mount", "Floor Standing", "on-wall"...
 */
export function normalizeInstallationType(raw?: unknown): ProductInstallationType | undefined {
  const value = String(raw ?? '').trim();
  if (!value) return undefined;
  if ((PRODUCT_INSTALLATION_TYPES as readonly string[]).includes(value)) return value as ProductInstallationType;
  const normalized = value.toLowerCase().replace(/[-_\s]/g, '');
  if (normalized.includes('ground')) return 'ground_insert';
  if (normalized.includes('insert')) return 'wall_insert';
  if (normalized.includes('floor')) return 'floor_standing';
  if (normalized.includes('wall')) return 'wall_mounted';
  return undefined;
}

export const INSTALLATION_TYPE_LABELS: Record<ProductInstallationType, string> = {
  wall_mounted: 'wall mounted',
  floor_standing: 'floor standing',
  wall_insert: 'wall insert',
  ground_insert: 'ground insert',
};
