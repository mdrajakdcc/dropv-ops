import { Request, Response } from 'express';
import { Product } from '../Products/product.model';
import { toWebsiteProduct } from '../Products/product.service';
import { Subscription } from '../Subscriptions/subscription.model';
import { ContactInfo } from '../Contact/contact.model';
import { toWebsiteContact } from '../Contact/contact.controller';
import { ensureHome, toWebsiteHome } from '../Home/home.controller';
import { LEGAL_PAGES } from '../Legal/legal.constants';
import { LegalPage } from '../Legal/legal.model';
import { HttpException } from '../../core/error-handlers/httpException';

const CONTACT_KEY = 'website';

/** Specification key without case/spacing differences, so "Power  consumption" matches "power consumption". */
function specId(key: string) {
  return key.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Builds the compare table: one row per spec key, one column per product. */
export function buildCompare(
  products: ReturnType<typeof toWebsiteProduct>[],
  specKeys: string[]
) {
  const keys: string[] = [];
  const seen = new Set<string>();
  const addKey = (key: string) => {
    const id = specId(key);
    if (!id || seen.has(id)) return;
    seen.add(id);
    keys.push(key);
  };
  if (specKeys.length) specKeys.forEach(addKey);
  else products.forEach((p) => p.specifications.forEach((row) => addKey(row.key)));

  return {
    products: products.map((p) => ({
      slug: p.slug,
      name: p.name,
      subtitle: p.subtitle,
      image: p.image,
      bestFor: p.bestFor,
      lockerCount: p.lockerCount,
      availability: p.availability,
      price: p.price,
      priceLabel: p.priceLabel,
      priceHidden: p.priceHidden,
      installationTypes: p.installationTypes,
    })),
    rows: keys.map((key) => ({
      key,
      values: products.map((p) => {
        const row = p.specifications.find((spec) => specId(spec.key) === specId(key));
        return row?.value || '';
      }),
    })),
  };
}

async function loadCompare(slugs: string[], specKeys: string[]) {
  const filter: Record<string, unknown> = { status: true };
  if (slugs.length) filter.slug = { $in: slugs };
  const rows = await Product.find(filter).sort({ sortOrder: 1, id: 1 });
  const products = rows.map(toWebsiteProduct);
  if (slugs.length) products.sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
  return buildCompare(products, specKeys);
}

/** Footer legal links: every known page except ones switched off, using the stored title when renamed. */
async function visibleLegalPages() {
  const stored = await LegalPage.find().select('slug title status').lean();
  const bySlug = new Map(stored.map((row) => [row.slug, row]));
  return LEGAL_PAGES.filter((page) => bySlug.get(page.slug)?.status !== false).map((page) => ({
    slug: page.slug,
    title: bySlug.get(page.slug)?.title || page.title,
    url: `/${page.slug}`,
  }));
}

function queryList(value: unknown) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

class WebsiteContentController {
  /**
   * Everything the header and footer need on every page:
   * product menu, contact details, legal links, footer tagline.
   */
  async site(_req: Request, res: Response) {
    const [home, contact, products, planCount, legal] = await Promise.all([
      ensureHome(),
      ContactInfo.findOne({ key: CONTACT_KEY, status: true }),
      Product.find({ status: true }).sort({ sortOrder: 1, id: 1 }).select('slug name subtitle image availability'),
      Subscription.countDocuments({ status: true }),
      visibleLegalPages(),
    ]);
    res.json({
      success: true,
      data: {
        footerTagline: home.footerTagline || '',
        products: products.map((p) => ({
          slug: p.slug,
          name: p.name,
          subtitle: p.subtitle || '',
          image: p.image || '',
          availability: p.availability || 'available',
          url: `/products/${p.slug}`,
        })),
        hasSubscriptions: planCount > 0,
        contact: contact ? toWebsiteContact(contact) : null,
        legal,
      },
    });
  }

  async home(_req: Request, res: Response) {
    const item = await ensureHome();
    if (!item.status) throw new HttpException(404, 'not_found', 'Home page not found');
    const home = toWebsiteHome(item);
    const compare = await loadCompare(home.compare?.productSlugs || [], home.compare?.specKeys || []);
    res.json({
      success: true,
      data: { ...home, compare: { ...home.compare, table: compare } },
    });
  }

  /** GET /compare?products=drop-v1,drop-v2&specs=Capacity,Material */
  async compare(req: Request, res: Response) {
    let slugs = queryList(req.query.products);
    let specKeys = queryList(req.query.specs);
    if (!slugs.length && !specKeys.length) {
      const home = await ensureHome();
      slugs = home.compare?.productSlugs || [];
      specKeys = home.compare?.specKeys || [];
    }
    res.json({ success: true, data: await loadCompare(slugs, specKeys) });
  }

  async legalList(_req: Request, res: Response) {
    res.json({ success: true, data: await visibleLegalPages() });
  }
}

export const websiteContentController = new WebsiteContentController();
