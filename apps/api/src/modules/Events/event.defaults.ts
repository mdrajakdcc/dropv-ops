/**
 * Events seeded into an empty collection. Intentionally empty for dropV:
 * add real trade shows / launches from the admin Events page.
 */
export const EVENT_DEFAULTS: Array<{
  title: string;
  slug?: string;
  dateLabel: string;
  description: string;
  image: string;
  videoUrl: string;
  sort: number;
  status: boolean;
}> = [];
