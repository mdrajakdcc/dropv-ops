export const LEGAL_PAGES = [
  { slug: 'privacy-policy', title: 'Privacy Policy' },
  { slug: 'terms-of-use', title: 'Terms of Use' },
  { slug: 'cookie-policy', title: 'Cookie Policy' },
  { slug: 'disclaimer', title: 'Disclaimer' },
  { slug: 'intellectual-property', title: 'Intellectual Property' },
  { slug: 'cancellation-policy', title: 'Cancellation Policy' },
] as const;

export type LegalSlug = (typeof LEGAL_PAGES)[number]['slug'];

export function legalPageBySlug(slug: string) {
  return LEGAL_PAGES.find((page) => page.slug === slug);
}
