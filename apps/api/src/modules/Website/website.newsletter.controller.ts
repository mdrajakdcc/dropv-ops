import { Request, Response } from 'express';
import { WebsiteNewsletter } from './website.newsletter.model';

function toPublic(item: { _id: { toString(): string }; email: string; createdAt: Date }, alreadySubscribed: boolean) {
  return {
    _id: item._id.toString(),
    email: item.email,
    createdAt: item.createdAt,
    alreadySubscribed,
  };
}

class WebsiteNewsletterController {
  async subscribe(req: Request, res: Response) {
    const email = String(req.body.email || '').trim().toLowerCase();
    try {
      const item = await WebsiteNewsletter.create({ email });
      res.status(201).json({ success: true, data: toPublic(item, false) });
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
      const existing = await WebsiteNewsletter.findOne({ email });
      if (!existing) throw err;
      res.json({ success: true, data: toPublic(existing, true) });
    }
  }

  async list(_req: Request, res: Response) {
    const items = await WebsiteNewsletter.find().sort({ createdAt: -1 }).limit(1000);
    res.json({ success: true, data: items });
  }
}

export const websiteNewsletterController = new WebsiteNewsletterController();
