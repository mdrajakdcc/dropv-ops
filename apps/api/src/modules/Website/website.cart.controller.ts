import { Request, Response } from 'express';
import { WebsiteCart, type CartItemKind, type IWebsiteCart } from './website.cart.model';
import { getOrCreateWebsiteSession } from './website.session';
import { Product } from '../Products/product.model';
import { Accessory } from '../Accessories/accessory.model';
import { HttpException } from '../../core/error-handlers/httpException';

const CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function cartExpiry() {
  return new Date(Date.now() + CART_TTL_MS);
}

async function loadCart(sessionId: string): Promise<IWebsiteCart> {
  const existing = await WebsiteCart.findOne({ sessionId });
  if (existing) {
    existing.expiresAt = cartExpiry();
    return existing;
  }
  return WebsiteCart.create({
    sessionId,
    items: [],
    expiresAt: cartExpiry(),
  });
}

function unitPrice(price: number, discountPrice?: number) {
  if (Number.isFinite(discountPrice) && (discountPrice || 0) > 0) return discountPrice || 0;
  return price || 0;
}

async function resolveCatalogItem(kind: CartItemKind, slug: string) {
  if (kind === 'product') {
    const item = await Product.findOne({ slug, status: true });
    if (!item) throw new HttpException(404, 'not_found', 'Product not found');
    const stock = item.stock || 0;
    return {
      kind: 'product' as const,
      slug: item.slug,
      name: item.name,
      image: item.image || item.bannerImage || '',
      price: unitPrice(item.price, item.discountPrice),
      stock,
    };
  }

  const item = await Accessory.findOne({ slug, status: true });
  if (!item) throw new HttpException(404, 'not_found', 'Accessory not found');
  const stock = item.stock || 0;
  return {
    kind: 'accessory' as const,
    slug: item.slug,
    name: item.name,
    image: item.bannerImage || item.image || '',
    price: unitPrice(item.price, item.discountPrice),
    stock,
  };
}

async function toCartResponse(sessionId: string, cart: IWebsiteCart) {
  const items = [];
  const kept = [];
  for (const row of cart.items || []) {
    try {
      const catalog = await resolveCatalogItem(row.kind, row.slug);
      const qty = Math.max(1, Math.round(row.qty || 1));
      items.push({
        ...catalog,
        qty,
        lineTotal: catalog.price * qty,
      });
      kept.push({ kind: row.kind, slug: row.slug, qty });
    } catch {
      // Drop unpublished / missing catalog rows from the session cart.
    }
  }

  if (kept.length !== (cart.items || []).length) {
    cart.items = kept;
    cart.expiresAt = cartExpiry();
    await cart.save();
  }

  const itemCount = items.reduce((sum, row) => sum + row.qty, 0);
  const subtotal = items.reduce((sum, row) => sum + row.lineTotal, 0);
  return {
    sessionId,
    items,
    itemCount,
    subtotal,
  };
}

class WebsiteCartController {
  async add(req: Request, res: Response) {
    const sessionId = getOrCreateWebsiteSession(req, res);
    const kind = req.body.kind as CartItemKind;
    const slug = String(req.body.slug || '').trim();
    const addQty = Math.max(1, Math.round(Number(req.body.qty) || 1));
    const catalog = await resolveCatalogItem(kind, slug);
    if (catalog.stock > 0 && addQty > catalog.stock) {
      throw new HttpException(400, 'out_of_stock', `Only ${catalog.stock} in stock`);
    }

    const cart = await loadCart(sessionId);
    const existing = cart.items.find((row) => row.kind === kind && row.slug === slug);
    const nextQty = (existing?.qty || 0) + addQty;
    if (catalog.stock > 0 && nextQty > catalog.stock) {
      throw new HttpException(400, 'out_of_stock', `Only ${catalog.stock} in stock`);
    }
    if (existing) existing.qty = nextQty;
    else cart.items.push({ kind, slug, qty: addQty });
    cart.expiresAt = cartExpiry();
    await cart.save();
    res.status(201).json({ success: true, data: await toCartResponse(sessionId, cart) });
  }

  async view(req: Request, res: Response) {
    const sessionId = getOrCreateWebsiteSession(req, res);
    const cart = await loadCart(sessionId);
    res.json({ success: true, data: await toCartResponse(sessionId, cart) });
  }

  async removeItem(req: Request, res: Response) {
    const sessionId = getOrCreateWebsiteSession(req, res);
    const kind = (req.body.kind || req.params.kind) as CartItemKind;
    const slug = String(req.body.slug || req.params.slug || '').trim();
    if (kind !== 'product' && kind !== 'accessory') {
      throw new HttpException(400, 'invalid_kind', 'kind must be product or accessory');
    }
    if (!slug) throw new HttpException(400, 'invalid_slug', 'slug is required');

    const cart = await loadCart(sessionId);
    cart.items = cart.items.filter((row) => !(row.kind === kind && row.slug === slug));
    cart.expiresAt = cartExpiry();
    await cart.save();
    res.json({ success: true, data: await toCartResponse(sessionId, cart) });
  }

  async clear(req: Request, res: Response) {
    const sessionId = getOrCreateWebsiteSession(req, res);
    const cart = await loadCart(sessionId);
    cart.items = [];
    cart.expiresAt = cartExpiry();
    await cart.save();
    res.json({ success: true, data: await toCartResponse(sessionId, cart) });
  }
}

export const websiteCartController = new WebsiteCartController();
