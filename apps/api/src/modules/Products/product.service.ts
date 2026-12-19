import { Product, type IProduct, type IProductColorImage } from './product.model';
import { Accessory } from '../Accessories/accessory.model';
import { toWebsiteAccessory } from '../Accessories/accessory.service';
import { toWebsiteSeo } from '../Website/website.seo';
import { logger } from '../../core/logger';

/**
 * An earlier build made promoCode unique; codes can now be shared by several products.
 * Drops that unique index once so autoIndex can rebuild it non-unique.
 */
export async function ensureProductPromoIndex() {
  try {
    const indexes = await Product.collection.indexes();
    const old = indexes.find((index) => index.name === 'promoCode_1' && index.unique);
    if (!old) return;
    await Product.collection.dropIndex('promoCode_1');
    await Product.createIndexes();
    logger.info('Replaced unique promoCode index with a non-unique one');
  } catch (error: any) {
    // Fresh database: the products collection doesn't exist yet, so there is no old index to fix
    if (error?.code === 26 || error?.codeName === 'NamespaceNotFound') return;
    logger.error('Could not update the promoCode index', error);
  }
}

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'product';
}

export async function uniqueSlug(base: string, excludeId?: string) {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  for (;;) {
    const existing = await Product.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!existing) return slug;
    slug = `${root}-${n++}`;
  }
}

export async function nextProductId() {
  const last = await Product.findOne().sort({ id: -1 }).select('id').lean();
  return (last?.id || 0) + 1;
}

export function colorBannersFromImages(colors: IProductColorImage[]) {
  const banners: Record<string, string> = {};
  for (const color of colors || []) {
    if (color.key && color.image) banners[color.key] = color.image;
  }
  return banners;
}

function specKey(row: { key?: string; label?: string; labelKey?: string }) {
  return String(row.key || row.label || row.labelKey || '').trim();
}

export function toWebsiteProduct(item: IProduct) {
  const colors = item.colorImages || [];
  const storedBanners = item.colorBanners && typeof item.colorBanners === 'object' ? item.colorBanners : {};
  const colorBanners =
    storedBanners && Object.keys(storedBanners).length ? storedBanners : colorBannersFromImages(colors);
  const accessTypes = item.accessTypes || [];
  const storedAccessBanners =
    item.accessTypeBanners && typeof item.accessTypeBanners === 'object' ? item.accessTypeBanners : {};
  const accessTypeBanners =
    storedAccessBanners && Object.keys(storedAccessBanners).length
      ? storedAccessBanners
      : colorBannersFromImages(accessTypes);
  const showOneWay = item.showOneWay !== false;
  const showTwoWay = item.showTwoWay !== false;
  const types = [
    ...(showOneWay ? (['oneWay'] as const) : []),
    ...(showTwoWay ? (['twoWay'] as const) : []),
  ];

  return {
    id: item.id,
    name: item.name,
    nameKey: item.nameKey || '',
    descriptionKey: item.descriptionKey || '',
    slug: item.slug,
    model: item.model || '',
    subtitle: item.subtitle || '',
    bestFor: item.bestFor || '',
    lockerCount: item.lockerCount ?? 1,
    availability: item.availability || 'available',
    priceLabel: item.priceLabel || '',
    /** True while the website should show priceLabel instead of a number. */
    priceHidden: !(item.price > 0),
    sortOrder: item.sortOrder || 0,
    features: (item.features || [])
      .map((row) => ({
        title: row.title || '',
        description: row.description || '',
        icon: row.icon || '',
      }))
      .filter((row) => row.title),
    price: item.price || 0,
    customColorPrice: item.customColorPrice || 0,
    customColorPriceTwoWay: item.customColorPriceTwoWay || 0,
    priceTwoWay: item.priceTwoWay || 0,
    stripePriceId: item.stripePriceId || '',
    stripePriceIdTwoWay: item.stripePriceIdTwoWay || '',
    discountPrice: item.discountPrice || 0,
    discountPriceTwoWay: item.discountPriceTwoWay || 0,
    discountPriceId: item.discountPriceId || '',
    discountPriceIdTwoWay: item.discountPriceIdTwoWay || '',
    depositPriceId: item.depositPriceId || '',
    depositPriceIdTwoWay: item.depositPriceIdTwoWay || '',
    customColorPriceId: item.customColorPriceId || '',
    customColorPriceIdTwoWay: item.customColorPriceIdTwoWay || '',
    status: Boolean(item.status),
    stock: item.stock || 0,
    stockTwoWay: item.stockTwoWay || 0,
    showOneWay,
    showTwoWay,
    types,
    hasTypes: Boolean(item.hasTypes),
    customColor: Boolean(item.customColor),
    customColorImage: item.customColorImage || '',
    image: item.image || '',
    bannerImage: item.bannerImage || '',
    bannerImageMobile: item.bannerImageMobile || '',
    instructionGuide: item.instructionGuide || '',
    description: item.description || '',
    mobileSliders: item.mobileSliders || [],
    tags: item.tags || [],
    tagKeys: item.tagKeys?.length ? item.tagKeys : item.tags || [],
    comes: item.comes || [],
    comesKeys: item.comesKeys?.length ? item.comesKeys : item.comes || [],
    specifications: (item.specifications || [])
      .map((row) => ({
        key: specKey(row),
        value: String(row.value || '').trim(),
      }))
      .filter((row) => row.key || row.value),
    faqs: (item.faqs || [])
      .map((row) => ({
        question: row.question || '',
        answer: row.answer || '',
      }))
      .filter((row) => row.question || row.answer),
    accessories: item.accessories || [],
    carouselImages: item.carouselImages || [],
    colorBanners,
    colorImages: colors.map((row) => ({
      name: row.name || '',
      key: row.key || '',
      image: row.image || '',
      color: row.color || '',
      note: row.note || '',
      parts: (row.parts || []).map((part) => ({ name: part.name || '', color: part.color || '' })),
    })),
    accessTypeBanners,
    accessTypes: accessTypes.map((row) => ({
      name: row.name || '',
      key: row.key || '',
      image: row.image || '',
      color: row.color || '',
      note: row.note || '',
    })),
    payments: item.payments?.length ? item.payments : ['depositPayment', 'cardPayment'],
    installationTypes: item.installationTypes?.length
      ? item.installationTypes
      : ['wall_mounted', 'floor_standing', 'wall_insert'],
    seo: toWebsiteSeo(item.seo),
    createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : null,
  };
}

export async function withWebsiteAccessories<T extends { accessories?: string[] }>(product: T) {
  const slugs = (product.accessories || []).map((slug) => String(slug || '').trim()).filter(Boolean);
  if (!slugs.length) return { ...product, accessories: [] };
  const rows = await Accessory.find({ slug: { $in: slugs } });
  const bySlug = new Map(rows.map((row) => [row.slug, toWebsiteAccessory(row)]));
  return {
    ...product,
    accessories: slugs.map((slug) => bySlug.get(slug)).filter((row): row is NonNullable<typeof row> => Boolean(row)),
  };
}
