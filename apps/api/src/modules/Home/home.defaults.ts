/**
 * Home page content used when no home document exists yet.
 * Matches the live dropv.com home page (Drop V1 / V2 / V3 launch).
 */
export const HOME_DEFAULTS = {
  status: true,
  footerTagline: 'Architectural smart parcel boxes for modern homes.',
  hero: {
    title: 'Drop it. Lock it. Done.',
    subtitle:
      'Architectural smart parcel vaults. Three steel-built smart vaults that accept every delivery and keep it locked until you get home.',
    badges: ['Porch-pirate proof', 'Instant alerts', 'IP65 weatherproof'],
    ctaLabel: 'Explore Drop V2',
    ctaUrl: '/products/drop-v2',
    secondaryCtaLabel: 'Compare all three',
    secondaryCtaUrl: '/products',
    image: '',
    videoUrl: '',
  },
  stats: [
    { label: 'Weather rating', value: 'IP65' },
    { label: 'Vault capacity', value: '390 L' },
    { label: 'Touchscreen', value: '7.0 in' },
  ],
  compare: {
    title: 'Compare V1, V2 & V3',
    body: '',
    productSlugs: ['drop-v1', 'drop-v2', 'drop-v3'],
    specKeys: [
      'Height × Width × Depth',
      'Capacity',
      'Material',
      'Network',
      'Touchscreen',
      'Operating voltage',
      'Power consumption',
    ],
  },
  lookbook: {
    title: 'Entryway lookbook',
    items: [
      { title: 'Drop V1 · Cedar entry', image: '/brand/drop-v1-cedar-entry.jpg', productSlug: 'drop-v1' },
      { title: 'Drop V3 · Concrete entry', image: '/brand/drop-v3-concrete-entry.jpg', productSlug: 'drop-v3' },
      { title: 'Drop V2 · Brick entry', image: '/brand/drop-v2-brick-entry.jpg', productSlug: 'drop-v2' },
    ],
  },
  fitGuide: {
    title: 'Will it fit your entry?',
    body: 'Check the height and width against your entryway before you reserve.',
    items: [
      { productSlug: 'drop-v1', label: 'Height', value: '74.8 in' },
      { productSlug: 'drop-v1', label: 'Width', value: '39.4 in' },
      { productSlug: 'drop-v2', label: 'Height', value: '42.5 in' },
      { productSlug: 'drop-v2', label: 'Width', value: '31.1 in' },
      { productSlug: 'drop-v3', label: 'Height', value: '42.5 in' },
      { productSlug: 'drop-v3', label: 'Width', value: '27.6 in' },
    ],
  },
  howItWorks: {
    title: 'How it works',
    items: [
      {
        title: 'Courier Drops Off',
        description: 'The courier opens the vault with a valid code, PIN or a scan of the parcel label.',
        image: '',
      },
      {
        title: 'Package Locks In',
        description: 'The door closes and the electronic lock secures your parcel inside the steel vault.',
        image: '',
      },
      {
        title: 'You Get Notified',
        description: 'You get an instant alert in the DropV app, with a live preview from the built-in camera.',
        image: '',
      },
    ],
  },
  faq: {
    title: 'Good to know.',
    body: 'More questions?',
    ctaLabel: 'Talk to our team',
    ctaUrl: '/contact',
    items: [
      {
        question: 'What is DropV?',
        answer:
          'DropV is a secure package-protection system for homes and businesses. It gives couriers a locked place to leave deliveries, helping protect them from theft, weather, and missed handoffs.',
      },
    ],
  },
  app: {
    title: 'Live in the DropV app',
    body: 'Control every vault from your phone.',
    image: '/brand/v1-cabinet.webp',
    badges: ['Porch-pirate proof', 'Instant alerts', 'IP65 weatherproof'],
    items: [
      { title: 'Notifications', description: 'Instant alerts for every delivery.', image: '' },
      { title: 'Family Sharing', description: 'Share access with the people you live with.', image: '' },
      { title: 'Ownership Transfer', description: 'Hand the box over to a new owner.', image: '' },
      { title: 'Box Control', description: 'Open and lock the box from the mobile app.', image: '' },
      { title: 'Live Preview', description: 'Stream the built-in camera in real time.', image: '' },
      { title: 'Offline OTP', description: 'One-time codes keep working without internet.', image: '' },
    ],
  },
};
