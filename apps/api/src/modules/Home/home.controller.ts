import { Request, Response } from 'express';
import { Home } from './home.model';
import { HOME_DEFAULTS } from './home.defaults';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { applySeo, toWebsiteSeo } from '../Website/website.seo';

const HOME_KEY = 'website';

function toWebsiteHome(item: InstanceType<typeof Home>) {
  const row = item.toObject();
  return {
    status: Boolean(row.status),
    brochureUrl: row.brochureUrl || '',
    footerTagline: row.footerTagline || '',
    hero: row.hero,
    whatIs: row.whatIs,
    howItWorks: row.howItWorks,
    reels: row.reels,
    comparison: row.comparison,
    highlights: row.highlights || [],
    app: row.app,
    eventsIntro: row.eventsIntro,
    seo: toWebsiteSeo(row.seo),
    updatedAt: row.updatedAt,
  };
}

async function ensureHome() {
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
    if (typeof body.brochureUrl === 'string') item.brochureUrl = body.brochureUrl.trim();
    if (typeof body.footerTagline === 'string') item.footerTagline = body.footerTagline.trim();
    if (body.hero && typeof body.hero === 'object') Object.assign(item.hero, body.hero);
    if (body.whatIs && typeof body.whatIs === 'object') Object.assign(item.whatIs, body.whatIs);
    if (body.howItWorks && typeof body.howItWorks === 'object') {
      if (typeof body.howItWorks.title === 'string') item.howItWorks.title = body.howItWorks.title;
      if (Array.isArray(body.howItWorks.items)) item.howItWorks.items = body.howItWorks.items;
    }
    if (body.reels && typeof body.reels === 'object') {
      if (typeof body.reels.title === 'string') item.reels.title = body.reels.title;
      if (Array.isArray(body.reels.items)) item.reels.items = body.reels.items;
    }
    if (body.comparison && typeof body.comparison === 'object') Object.assign(item.comparison, body.comparison);
    if (Array.isArray(body.highlights)) item.highlights = body.highlights;
    if (body.app && typeof body.app === 'object') {
      if (typeof body.app.title === 'string') item.app.title = body.app.title;
      if (typeof body.app.body === 'string') item.app.body = body.app.body;
      if (Array.isArray(body.app.items)) item.app.items = body.app.items;
    }
    if (body.eventsIntro && typeof body.eventsIntro === 'object') Object.assign(item.eventsIntro, body.eventsIntro);
    applySeo(item, body.seo);
    item.markModified('hero');
    item.markModified('whatIs');
    item.markModified('howItWorks');
    item.markModified('reels');
    item.markModified('comparison');
    item.markModified('highlights');
    item.markModified('app');
    item.markModified('eventsIntro');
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
