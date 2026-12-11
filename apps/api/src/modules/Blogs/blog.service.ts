import { Blog, type IBlog } from './blog.model';
import { toWebsiteSeo } from '../Website/website.seo';

export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'blog';
}

export async function uniqueSlug(base: string, excludeId?: string) {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  for (;;) {
    const existing = await Blog.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!existing) return slug;
    slug = `${root}-${n++}`;
  }
}

export async function nextBlogId() {
  const last = await Blog.findOne().sort({ id: -1 }).select('id').lean();
  return (last?.id || 0) + 1;
}

function publishedAt(item: IBlog) {
  return item.publishedAt || item.createdAt || null;
}

export function toWebsiteBlogCard(item: IBlog) {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    excerpt: item.excerpt || '',
    image: item.image || '',
    publishedAt: publishedAt(item),
    status: Boolean(item.status),
    seo: toWebsiteSeo(item.seo),
  };
}

export function toWebsiteBlog(item: IBlog) {
  return {
    ...toWebsiteBlogCard(item),
    content: item.content || '',
  };
}
