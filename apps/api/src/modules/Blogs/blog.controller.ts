import { Request, Response } from 'express';
import { Blog } from './blog.model';
import { nextBlogId, slugify, toWebsiteBlog, toWebsiteBlogCard, uniqueSlug } from './blog.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function duplicateMessage(err: any) {
  const key = Object.keys(err?.keyPattern || {})[0];
  if (key === 'slug') return 'A blog with this slug already exists';
  if (key === 'id') return 'A blog with this id already exists';
  return 'A blog with this value already exists';
}

function parsePublishedAt(value: unknown) {
  if (value === null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return undefined;
}

function withDates(body: Record<string, unknown>) {
  const next = { ...body };
  if ('publishedAt' in next) {
    const parsed = parsePublishedAt(next.publishedAt);
    if (parsed !== undefined) next.publishedAt = parsed;
    else delete next.publishedAt;
  }
  return next;
}

class BlogController {
  async listPublic(_req: Request, res: Response) {
    const items = await Blog.find({ status: true }).sort({ publishedAt: -1, id: -1 });
    res.json({ success: true, data: items.map(toWebsiteBlogCard) });
  }

  async getPublic(req: Request, res: Response) {
    const item = await Blog.findOne({ slug: req.params.slug, status: true });
    if (!item) throw new HttpException(404, 'not_found', 'Blog not found');
    res.json({ success: true, data: toWebsiteBlog(item) });
  }

  async list(req: Request, res: Response) {
    const filter: Record<string, unknown> = {};
    if (req.query.active === 'true' || req.query.status === 'true') filter.status = true;
    if (req.query.active === 'false' || req.query.status === 'false') filter.status = false;

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { slug: rx }, { excerpt: rx }];
    }

    const items = await Blog.find(filter).sort({ publishedAt: -1, id: -1 });
    res.json({ success: true, data: items });
  }

  async create(req: Request, res: Response) {
    try {
      const body = withDates(req.body);
      const slug = await uniqueSlug((body.slug as string) || (body.title as string));
      const id = (body.id as number) || (await nextBlogId());
      if (!body.publishedAt) body.publishedAt = new Date();
      const item = await Blog.create({
        ...body,
        id,
        slug,
      });
      await writeAudit({
        req,
        action: 'create',
        resource: 'blogs',
        resourceId: item._id.toString(),
        after: item.toObject() as any,
      });
      res.status(201).json({ success: true, data: item });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', duplicateMessage(err));
      }
      throw err;
    }
  }

  async update(req: Request, res: Response) {
    const item = await Blog.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Blog not found');
    const before = item.toObject();
    const body = withDates(req.body);
    if (typeof body.slug === 'string' && body.slug.trim()) {
      body.slug = await uniqueSlug(slugify(body.slug), item._id.toString());
    } else if (typeof body.title === 'string' && body.title.trim() && body.title.trim() !== item.title) {
      body.slug = await uniqueSlug(body.title, item._id.toString());
    }
    Object.assign(item, body);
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
      resource: 'blogs',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }

  async remove(req: Request, res: Response) {
    const item = await Blog.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Blog not found');
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'blogs',
      resourceId: item._id.toString(),
      before: item.toObject() as any,
    });
    res.json({ success: true, message: 'Blog deleted' });
  }
}

export const blogController = new BlogController();
