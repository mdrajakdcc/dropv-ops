import { Request, Response } from 'express';
import { WebsiteNewsletter, type NewsletterSource } from './website.newsletter.model';

type Signup = {
  email: string;
  source: NewsletterSource;
  productSlug?: string;
  planSlug?: string;
};

function toPublic(
  item: { _id: { toString(): string }; email: string; sources?: string[]; createdAt: Date },
  alreadySubscribed: boolean
) {
  return {
    _id: item._id.toString(),
    email: item.email,
    sources: item.sources || [],
    createdAt: item.createdAt,
    alreadySubscribed,
  };
}

async function upsertSignup(input: Signup) {
  const email = input.email.trim().toLowerCase();
  const addToSet: Record<string, string> = { sources: input.source };
  if (input.productSlug) addToSet.productSlugs = input.productSlug;
  if (input.planSlug) addToSet.planSlugs = input.planSlug;
  const update = { $setOnInsert: { email }, $addToSet: addToSet };
  try {
    const result = await WebsiteNewsletter.findOneAndUpdate({ email }, update, {
      upsert: true,
      new: true,
      includeResultMetadata: true,
    });
    const alreadySubscribed = Boolean(result.lastErrorObject?.updatedExisting);
    return { item: result.value!, alreadySubscribed };
  } catch (err: any) {
    // Two signups with the same email at once: the loser of the upsert race retries as an update.
    if (err?.code !== 11000) throw err;
    const item = await WebsiteNewsletter.findOneAndUpdate({ email }, { $addToSet: addToSet }, { new: true });
    if (!item) throw err;
    return { item, alreadySubscribed: true };
  }
}

class WebsiteNewsletterController {
  async subscribe(req: Request, res: Response) {
    const { item, alreadySubscribed } = await upsertSignup(req.body);
    res.status(alreadySubscribed ? 200 : 201).json({ success: true, data: toPublic(item, alreadySubscribed) });
  }

  async notifyMe(req: Request, res: Response) {
    const { item, alreadySubscribed } = await upsertSignup({ ...req.body, source: 'notify_me' });
    res.status(alreadySubscribed ? 200 : 201).json({ success: true, data: toPublic(item, alreadySubscribed) });
  }

  async list(req: Request, res: Response) {
    const filter = typeof req.query.source === 'string' ? { sources: req.query.source } : {};
    const items = await WebsiteNewsletter.find(filter).sort({ createdAt: -1 }).limit(1000);
    res.json({ success: true, data: items });
  }
}

export const websiteNewsletterController = new WebsiteNewsletterController();
