import { Accessory, type IAccessory } from './accessory.model';
import { toWebsiteSeo } from '../Website/website.seo';

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'accessory';
}

export async function uniqueSlug(base: string, excludeId?: string) {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  for (;;) {
    const existing = await Accessory.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!existing) return slug;
    slug = `${root}-${n++}`;
  }
}

export async function nextAccessoryId() {
  const last = await Accessory.findOne().sort({ id: -1 }).select('id').lean();
  return (last?.id || 0) + 1;
}

export function toWebsiteAccessory(item: IAccessory) {
  return {
    id: item.id,
    name: item.name,
    slug: item.slug,
    description: item.description || '',
    price: item.price || 0,
    stripePriceId: item.stripePriceId || '',
    discountPrice: item.discountPrice || 0,
    discountPriceId: item.discountPriceId || '',
    status: Boolean(item.status),
    stock: item.stock || 0,
    image: item.bannerImage || item.image || '',
    bannerImage: item.bannerImage || item.image || '',
    carouselImages: item.carouselImages || [],
    seo: toWebsiteSeo(item.seo),
  };
}
