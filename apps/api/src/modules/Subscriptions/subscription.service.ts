import { Subscription, type ISubscription } from './subscription.model';
import { toWebsiteSeo } from '../Website/website.seo';

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'subscription';
}

export async function uniqueSlug(base: string, excludeId?: string) {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  for (;;) {
    const existing = await Subscription.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!existing) return slug;
    slug = `${root}-${n++}`;
  }
}

export async function nextSubscriptionId() {
  const last = await Subscription.findOne().sort({ id: -1 }).select('id').lean();
  return (last?.id || 0) + 1;
}

/**
 * @param planNames slug -> name of the plans that may be referenced by includesPlan.
 *   Without it, the heading uses the stored featuresHeading only.
 */
export function toWebsiteSubscription(item: ISubscription, planNames?: Map<string, string>) {
  const monthlyPrice = item.monthlyPrice || 0;
  const yearlyPrice = item.yearlyPrice || 0;
  const priceLabel = (item.priceLabel || '').trim();
  const includesPlan = (item.includesPlan || '').trim();
  const includesPlanName = includesPlan ? planNames?.get(includesPlan) || '' : '';
  const featuresHeading =
    includesPlanName ? `Everything in ${includesPlanName}, and` : item.featuresHeading || '';
  return {
    id: item.id,
    name: item.name,
    slug: item.slug,
    monthlyPrice,
    yearlyPrice,
    // A plan with no price is "Included" unless it carries a label such as "Price coming soon".
    included: monthlyPrice <= 0 && yearlyPrice <= 0 && !priceLabel,
    priceLabel,
    popular: Boolean(item.popular),
    badge: (item.badge || '').trim() || (item.popular ? 'Most Popular' : ''),
    includesPlan: includesPlanName ? includesPlan : '',
    includesPlanName,
    featuresHeading,
    features: (item.features || []).map((row) => String(row || '').trim()).filter(Boolean),
    status: Boolean(item.status),
    seo: toWebsiteSeo(item.seo),
  };
}
