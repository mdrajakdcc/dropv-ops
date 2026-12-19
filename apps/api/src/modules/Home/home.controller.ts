import { Request, Response } from 'express';
import { Home } from './home.model';
import { HOME_DEFAULTS } from './home.defaults';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { applySeo, toWebsiteSeo } from '../Website/website.seo';

const HOME_KEY = 'website';

export function toWebsiteHome(item: InstanceType<typeof Home>) {
  const row = item.toObject();
  return {
    status: Boolean(row.status),
    footerTagline: row.footerTagline || '',
    hero: row.hero,
    stats: row.stats || [],
    compare: row.compare,
    lookbook: row.lookbook,
    fitGuide: row.fitGuide,
    howItWorks: row.howItWorks,
    faq: {
      title: row.faq?.title || '',
      body: row.faq?.body || '',
      ctaLabel: row.faq?.ctaLabel || '',
      ctaUrl: row.faq?.ctaUrl || '',
      items: (row.faq?.items || []).filter((item) => item.question && item.answer),
    },
    app: row.app,
    seo: toWebsiteSeo(row.seo),
    updatedAt: row.updatedAt,
  };
}

export async function ensureHome() {
  const existing = await Home.findOne({ key: HOME_KEY });
  if (existing) return existing;
  return Home.create({
    key: HOME_KEY,
    ...HOME_DEFAULTS,
  });
}

class HomeController {
  async getPublic(_req: Request, res: Response) {
    const item = await ensureHome();
    if (!item.status) throw new HttpException(404, 'not_found', 'Home page not found');
    res.json({ success: true, data: toWebsiteHome(item) });
  }

  async get(_req: Request, res: Response) {
    const item = await ensureHome();
    res.json({ success: true, data: item });
  }

  async update(req: Request, res: Response) {
    const item = await ensureHome();
    const before = item.toObject();
    const body = req.body || {};
    if (typeof body.status === 'boolean') item.status = body.status;
    if (typeof body.footerTagline === 'string') item.footerTagline = body.footerTagline.trim();
    if (body.hero && typeof body.hero === 'object') Object.assign(item.hero, body.hero);
    if (body.howItWorks && typeof body.howItWorks === 'object') {
      if (typeof body.howItWorks.title === 'string') item.howItWorks.title = body.howItWorks.title;
      if (Array.isArray(body.howItWorks.items)) item.howItWorks.items = body.howItWorks.items;
    }
    if (Array.isArray(body.stats)) item.stats = body.stats;
    if (body.compare && typeof body.compare === 'object') Object.assign(item.compare, body.compare);
    if (body.lookbook && typeof body.lookbook === 'object') {
      if (typeof body.lookbook.title === 'string') item.lookbook.title = body.lookbook.title;
      if (Array.isArray(body.lookbook.items)) item.lookbook.items = body.lookbook.items;
    }
    if (body.fitGuide && typeof body.fitGuide === 'object') {
      if (typeof body.fitGuide.title === 'string') item.fitGuide.title = body.fitGuide.title;
      if (typeof body.fitGuide.body === 'string') item.fitGuide.body = body.fitGuide.body;
      if (Array.isArray(body.fitGuide.items)) item.fitGuide.items = body.fitGuide.items;
    }
    if (body.faq && typeof body.faq === 'object') {
      for (const key of ['title', 'body', 'ctaLabel', 'ctaUrl'] as const) {
        if (typeof body.faq[key] === 'string') item.faq[key] = body.faq[key];
      }
      if (Array.isArray(body.faq.items)) item.faq.items = body.faq.items;
    }
    if (body.app && typeof body.app === 'object') {
      if (typeof body.app.title === 'string') item.app.title = body.app.title;
      if (typeof body.app.body === 'string') item.app.body = body.app.body;
      if (typeof body.app.image === 'string') item.app.image = body.app.image;
      if (Array.isArray(body.app.badges)) item.app.badges = body.app.badges;
      if (Array.isArray(body.app.items)) item.app.items = body.app.items;
    }
    applySeo(item, body.seo);
    item.markModified('hero');
    item.markModified('howItWorks');
    item.markModified('stats');
    item.markModified('compare');
    item.markModified('lookbook');
    item.markModified('fitGuide');
    item.markModified('faq');
    item.markModified('app');
    item.markModified('seo');
    await item.save();
    await writeAudit({
      req,
      action: 'update',
      resource: 'home',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }
}

export const homeController = new HomeController();
