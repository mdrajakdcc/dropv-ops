import { Request, Response } from 'express';
import { Product, ProductModelOption, type IProduct } from './product.model';
import {
  colorBannersFromImages,
  nextProductId,
  slugify,
  toWebsiteProduct,
  uniqueSlug,
  withWebsiteAccessories,
} from './product.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function duplicateMessage(err: any) {
  const key = Object.keys(err?.keyPattern || {})[0];
  if (key === 'slug') return 'A product with this slug already exists';
  if (key === 'id') return 'A product with this id already exists';
  return 'A product with this value already exists';
}

function withDerived(body: Record<string, unknown>) {
  const next = { ...body };
  if (!Array.isArray(next.tagKeys) || !(next.tagKeys as string[]).length) {
    next.tagKeys = next.tags || [];
  }
  if (!Array.isArray(next.comesKeys) || !(next.comesKeys as string[]).length) {
    next.comesKeys = next.comes || [];
  }
  const colors = Array.isArray(next.colorImages) ? (next.colorImages as any[]) : [];
  const banners = next.colorBanners as Record<string, string> | undefined;
  if (!banners || !Object.keys(banners).length) {
    next.colorBanners = colorBannersFromImages(colors);
  }
  const accessTypes = Array.isArray(next.accessTypes) ? (next.accessTypes as any[]) : [];
  const accessBanners = next.accessTypeBanners as Record<string, string> | undefined;
  if (!accessBanners || !Object.keys(accessBanners).length) {
    next.accessTypeBanners = colorBannersFromImages(accessTypes);
  }
  return next;
}

/** Checks the promo fields together, after the update is merged onto the stored product. */
function assertValidPromo(
  item: Pick<IProduct, 'promoCode' | 'promoType' | 'promoValue' | 'promoActive' | 'promoFreeInstallation'>
) {
  if (item.promoType === 'percent' && (item.promoValue || 0) > 100) {
    throw new HttpException(400, 'invalid_promo', 'Promo percentage cannot be more than 100');
  }
  if (item.promoActive && (!item.promoCode || !((item.promoValue || 0) > 0 || item.promoFreeInstallation))) {
    throw new HttpException(
      400,
      'invalid_promo',
      'An active promo needs a code and either a value above zero or free installation'
    );
  }
}

async function rememberModel(name?: string) {
  const model = (name || '').trim();
  if (!model) return;
  await ProductModelOption.updateOne({ name: model }, { $setOnInsert: { name: model } }, { upsert: true });
}

class ProductController {
  async listPublic(_req: Request, res: Response) {
    const items = await Product.find({ status: true }).sort({ sortOrder: 1, createdAt: -1, id: -1, _id: -1 });
    res.json({ success: true, data: items.map(toWebsiteProduct) });
  }

  async getPublic(req: Request, res: Response) {
    const item = await Product.findOne({ slug: req.params.slug, status: true });
    if (!item) throw new HttpException(404, 'not_found', 'Product not found');
    res.json({ success: true, data: await withWebsiteAccessories(toWebsiteProduct(item)) });
  }

  async list(req: Request, res: Response) {
    const filter: Record<string, unknown> = {};
    if (req.query.active === 'true' || req.query.status === 'true') filter.status = true;
    if (req.query.active === 'false' || req.query.status === 'false') filter.status = false;

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { slug: rx }, { model: rx }, { description: rx }];
    }

    const items = await Product.find(filter).sort({ createdAt: -1, id: -1 });
    res.json({ success: true, data: items });
  }

  async create(req: Request, res: Response) {
    try {
      const slug = await uniqueSlug(req.body.slug || req.body.name);
      const id = req.body.id || (await nextProductId());
      assertValidPromo(req.body);
      const item = await Product.create({
        ...withDerived(req.body),
        id,
        slug,
      });
      await writeAudit({
        req,
        action: 'create',
        resource: 'products',
        resourceId: item._id.toString(),
        after: item.toObject() as any,
      });
      await rememberModel(item.model);
      res.status(201).json({ success: true, data: item });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', duplicateMessage(err));
      }
      throw err;
    }
  }

  async update(req: Request, res: Response) {
    const item = await Product.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Product not found');
    const before = item.toObject();
    const body = withDerived(req.body);
    if (typeof body.slug === 'string' && body.slug.trim()) {
      body.slug = await uniqueSlug(slugify(body.slug), item._id.toString());
    } else if (typeof body.name === 'string' && body.name.trim() && body.name.trim() !== item.name) {
      body.slug = await uniqueSlug(body.name, item._id.toString());
    }
    Object.assign(item, body);
    assertValidPromo(item);
    try {
      await item.save();
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', duplicateMessage(err));
      }
      throw err;
    }
    await writeAudit({
      req,
      action: 'update',
      resource: 'products',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    await rememberModel(item.model);
    res.json({ success: true, data: item });
  }

  async remove(req: Request, res: Response) {
    const item = await Product.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Product not found');
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'products',
      resourceId: item._id.toString(),
      before: item.toObject() as any,
    });
    res.json({ success: true, message: 'Product deleted' });
  }

  async listModels(_req: Request, res: Response) {
    const used = await Product.distinct('model');
    const names = used.map((name) => String(name || '').trim()).filter(Boolean);
    if (names.length) {
      await ProductModelOption.bulkWrite(
        names.map((name) => ({
          updateOne: { filter: { name }, update: { $setOnInsert: { name } }, upsert: true },
        })),
        { ordered: false }
      );
    }
    const items = await ProductModelOption.find().sort({ name: 1 }).select('name');
    res.json({ success: true, data: items.map((row) => row.name) });
  }

  async createModel(req: Request, res: Response) {
    const name = String(req.body.name || '').trim();
    try {
      const item = await ProductModelOption.create({ name });
      await writeAudit({
        req,
        action: 'create',
        resource: 'products',
        resourceId: item._id.toString(),
        after: { model: name } as any,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', 'This model already exists');
      }
      throw err;
    }
    res.status(201).json({ success: true, data: { name } });
  }

  async removeModel(req: Request, res: Response) {
    const name = decodeURIComponent(req.params.name || '').trim();
    const item = await ProductModelOption.findOne({ name });
    if (!item) throw new HttpException(404, 'not_found', 'Model not found');
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'products',
      resourceId: item._id.toString(),
      before: { model: name } as any,
    });
    res.json({ success: true, message: 'Model deleted' });
  }
}

export const productController = new ProductController();
