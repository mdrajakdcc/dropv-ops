import crypto from 'crypto';
import { ShortLink } from './shortLink.model';
import { RESERVED_SLUGS, SLUG_CHARS } from './shortLink.constants';

const SLUG_LENGTH = 7;
const MAX_ATTEMPTS = 8;

export function randomSlug(length = SLUG_LENGTH) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += SLUG_CHARS[bytes[i] % SLUG_CHARS.length];
  }
  return out;
}

export async function allocateSlug(preferred?: string) {
  if (preferred) {
    if (RESERVED_SLUGS.has(preferred)) {
      return { ok: false as const, reason: 'reserved' as const };
    }
    const taken = await ShortLink.exists({ slug: preferred });
    if (taken) return { ok: false as const, reason: 'taken' as const };
    return { ok: true as const, slug: preferred };
  }

  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const slug = randomSlug();
    if (RESERVED_SLUGS.has(slug)) continue;
    const taken = await ShortLink.exists({ slug });
    if (!taken) return { ok: true as const, slug };
  }

  return { ok: false as const, reason: 'exhausted' as const };
}
