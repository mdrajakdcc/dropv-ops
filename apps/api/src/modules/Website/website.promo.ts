import { HttpException } from '../../core/error-handlers/httpException';
import { Product, type IProduct, type ProductPromoType } from '../Products/product.model';
import { isInsertInstallation } from '../Products/installationType';

/** One product's settings for a code; the same code can be set on several products. */
export type WebsitePromoRule = {
  productSlug: string;
  type: ProductPromoType;
  /** Off the product price; always 0 for a free-installation promo. */
  value: number;
  /** Waives the insert (wall or ground) civil work fee, and nothing else, for this product. */
  freeInstallation: boolean;
};

export type WebsitePromo = {
  code: string;
  /**
   * Rules for every active product with this code, so items added to the cart later still get
   * theirs. The website applies each rule only to qualifying items.
   */
  products: WebsitePromoRule[];
};

function roundAed(value: number) {
  return Math.round(value * 100) / 100;
}

export function normalizePromoCode(raw?: string | null) {
  return String(raw || '').trim().toUpperCase();
}

function toPromoRule(product: IProduct): WebsitePromoRule {
  const freeInstallation = Boolean(product.promoFreeInstallation);
  return {
    productSlug: product.slug,
    type: product.promoType,
    // A free-installation promo only takes off the installation fee, never the product price.
    value: freeInstallation ? 0 : product.promoValue,
    freeInstallation,
  };
}

/** A product in the cart, with what the free-installation rule needs to know. */
export type PromoCartProduct = {
  slug: string;
  installationType?: string;
  civilWork?: string;
};

export type PromoError = 'invalid_promo_code' | 'promo_requires_wall_insert';

const PROMO_ERROR_MESSAGES: Record<PromoError, string> = {
  invalid_promo_code: 'This promo code is not valid for the items in your cart',
  promo_requires_wall_insert:
    'This promo code is only for Wall Insert or Ground Insert with dropV team installation',
};

/** Free installation waives the insert (wall or ground) civil work fee, so the product must be set up that way. */
export function qualifiesForFreeInstallation(row: Pick<PromoCartProduct, 'installationType' | 'civilWork'>) {
  return isInsertInstallation(row.installationType) && row.civilWork === 'company_team';
}

/** Products whose promo settings make this code usable on the website. */
export function activePromoProductsQuery(code: string) {
  return {
    promoCode: code,
    promoActive: true,
    $or: [{ promoValue: { $gt: 0 } }, { promoFreeInstallation: true }],
    status: true,
  };
}

/**
 * Checks a code against the cart. The code can be set on several products. When cart products
 * are given, at least one rule must be usable now: its product in the cart (an empty list never
 * matches), and set to Wall Insert with dropV team civil work for a free-installation rule.
 * Pass undefined to skip the cart checks. The result lists every rule for the code.
 */
export async function lookupWebsitePromo(
  rawCode?: string | null,
  cart?: PromoCartProduct[]
): Promise<{ promo: WebsitePromo; error?: undefined } | { promo?: undefined; error: PromoError }> {
  const code = normalizePromoCode(rawCode);
  if (!code) return { error: 'invalid_promo_code' };
  const products = await Product.find(activePromoProductsQuery(code));
  if (!products.length) return { error: 'invalid_promo_code' };
  const promo = { code, products: products.map(toPromoRule) };
  if (!cart) return { promo };

  const cartRows = (slug: string) => cart.filter((row) => String(row.slug || '').trim() === slug);
  const inCart = promo.products.filter((rule) => cartRows(rule.productSlug).length > 0);
  if (!inCart.length) return { error: 'invalid_promo_code' };
  const usable = inCart.some(
    (rule) => !rule.freeInstallation || cartRows(rule.productSlug).some(qualifiesForFreeInstallation)
  );
  if (!usable) return { error: 'promo_requires_wall_insert' };
  return { promo };
}

/** The promo when the cart qualifies, otherwise null. */
export async function findWebsitePromo(rawCode?: string | null, cart?: PromoCartProduct[]) {
  return (await lookupWebsitePromo(rawCode, cart)).promo ?? null;
}

/** Same as findWebsitePromo, but rejects with a 400 that says why. */
export async function requireWebsitePromo(rawCode?: string | null, cart?: PromoCartProduct[]) {
  const result = await lookupWebsitePromo(rawCode, cart);
  if (!result.promo) throw promoHttpError(result.error, 400);
  return result.promo;
}

export function promoHttpError(error: PromoError, status: number) {
  return new HttpException(status, error, PROMO_ERROR_MESSAGES[error]);
}

type CartGroupRow = {
  slug?: string;
  kind?: string;
  type?: string;
  installationType?: string;
  civilWork?: string;
} | null | undefined;

/**
 * Cart products named in a checkout or order body (product groups, else product lines).
 * Undefined when the body names none, e.g. the Stripe create-session call, which sends only the amount.
 */
export function promoCartProducts(body: {
  products?: CartGroupRow[];
  items?: CartGroupRow[];
  installationType?: string;
  civilWork?: string;
}): PromoCartProduct[] | undefined {
  const rows: PromoCartProduct[] = [];
  for (const group of body.products || []) {
    const slug = String(group?.slug || '').trim();
    if (slug) rows.push({ slug, installationType: group?.installationType, civilWork: group?.civilWork });
  }
  if (!rows.length) {
    const items = body.items || [];
    const hasCivilLine = items.some((row) => (row?.kind || row?.type) === 'civil_work');
    for (const row of items) {
      const kind = String(row?.kind || row?.type || 'product');
      const slug = String(row?.slug || '').trim();
      if (kind !== 'product' || !slug) continue;
      rows.push({
        slug,
        installationType: row?.installationType || body.installationType,
        civilWork: body.civilWork || (hasCivilLine ? 'company_team' : undefined),
      });
    }
  }
  return rows.length ? rows : undefined;
}

/** USD taken off one unit priced at `price`. A fixed amount never exceeds the price. */
export function promoUnitDiscount(price: number, promo: Pick<WebsitePromoRule, 'type' | 'value'>) {
  const base = Math.max(0, Number(price) || 0);
  const value = Math.max(0, Number(promo.value) || 0);
  if (promo.type === 'percent') return roundAed((base * Math.min(value, 100)) / 100);
  return roundAed(Math.min(value, base));
}
