import { Event, type IEvent } from './event.model';
import { EVENT_DEFAULTS } from './event.defaults';
import { toWebsiteSeo } from '../Website/website.seo';

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'event';
}

export async function uniqueSlug(base: string, excludeId?: string) {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  for (;;) {
    const existing = await Event.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!existing) return slug;
    slug = `${root}-${n++}`;
  }
}

export async function nextEventId() {
  const last = await Event.findOne().sort({ id: -1 }).select('id').lean();
  return (last?.id || 0) + 1;
}

export function toWebsiteEvent(item: IEvent) {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    dateLabel: item.dateLabel || '',
    description: item.description || '',
    image: item.image || '',
    videoUrl: item.videoUrl || '',
    sort: item.sort || 0,
    status: Boolean(item.status),
    seo: toWebsiteSeo(item.seo),
  };
}

export async function ensureDefaultEvents() {
  const count = await Event.countDocuments();
  if (count > 0) return;
  let id = 1;
  for (const row of EVENT_DEFAULTS) {
    await Event.create({
      ...row,
      id: id++,
      slug: await uniqueSlug(row.slug || row.title),
    });
  }
}
