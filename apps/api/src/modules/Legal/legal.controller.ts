import { Request, Response } from 'express';
import { LegalPage } from './legal.model';
import { LEGAL_PAGES, legalPageBySlug } from './legal.constants';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { applySeo, toWebsiteSeo, type WebsiteSeo } from '../Website/website.seo';

function toWebsiteLegal(item: {
  slug: string;
  title: string;
  content: string;
  status: boolean;
  seo?: Partial<WebsiteSeo> | null;
  updatedAt?: Date;
}) {
  return {
    slug: item.slug,
    title: item.title,
    content: item.content || '',
    status: Boolean(item.status),
    seo: toWebsiteSeo(item.seo),
    updatedAt: item.updatedAt,
  };
}

async function ensurePage(slug: string) {
  const meta = legalPageBySlug(slug);
  if (!meta) throw new HttpException(404, 'not_found', 'Legal page not found');
  const existing = await LegalPage.findOne({ slug });
  if (existing) return existing;
  return LegalPage.create({
    slug: meta.slug,
    title: meta.title,
    content: '',
    status: true,
  });
}

class LegalController {
  async listPublic(_req: Request, res: Response) {
    const items = await LegalPage.find({ status: true }).sort({ title: 1 });
    res.json({ success: true, data: items.map(toWebsiteLegal) });
  }

  async getPublic(req: Request, res: Response) {
    const item = await ensurePage(req.params.slug);
    if (!item.status) throw new HttpException(404, 'not_found', 'Legal page not found');
    res.json({ success: true, data: toWebsiteLegal(item) });
  }

  async list(_req: Request, res: Response) {
    const items = [];
    for (const page of LEGAL_PAGES) {
      items.push(await ensurePage(page.slug));
    }
    res.json({ success: true, data: items });
  }

  async get(req: Request, res: Response) {
    const item = await ensurePage(req.params.slug);
    res.json({ success: true, data: item });
  }

  async update(req: Request, res: Response) {
    const item = await ensurePage(req.params.slug);
    const before = item.toObject();
    if (typeof req.body.title === 'string') item.title = req.body.title.trim();
    if (typeof req.body.content === 'string') item.content = req.body.content;
    if (typeof req.body.status === 'boolean') item.status = req.body.status;
    applySeo(item, req.body.seo);
    await item.save();
    await writeAudit({
      req,
      action: 'update',
      resource: 'legal',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }
}

export const legalController = new LegalController();
