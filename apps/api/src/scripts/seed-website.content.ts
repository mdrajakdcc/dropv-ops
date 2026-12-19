/**
 * Content of the live dropv.com website (taken from the published pages and their bundled data).
 * Media are referenced by file name in apps/api/seed-data/website/media; the seed uploads them and
 * swaps each name for its /api/v1/website/file URL. Legal page bodies are in seed-data/website/legal.
 */

export type MediaRef = (fileName: string) => string;

const APP_FEATURES = [
  {
    title: 'Notifications',
    description: 'Real-time notifications about deliveries, device status, and security incidents',
    icon: 'delivery-alert',
  },
  {
    title: 'Family Sharing',
    description: 'Share device access with family members for added convenience.',
    icon: 'mobile-app',
  },
  {
    title: 'Ownership Transfer',
    description: 'Seamlessly transfer ownership between users',
    icon: 'access-control',
  },
  {
    title: 'Box Control',
    description: 'Easily control the box from the mobile application',
    icon: 'smart-lock',
  },
  {
    title: 'Live Preview',
    description: 'Stream real-time video from the box’s camera directly in the mobile app.',
    icon: 'status-monitor',
  },
  {
    title: 'Offline OTP',
    description:
      'Generate a one-time passcode to access the box even when it’s offline due to connectivity issues.',
    icon: 'key-override',
  },
];

const FAQS = [
  {
    question: 'What is DropV?',
    answer:
      'DropV is a secure package-protection system for homes and businesses. It gives couriers a locked place to leave deliveries, helping protect them from theft, weather, and missed handoffs.',
  },
  {
    question: 'How does DropV work?',
    answer:
      "DropV operates autonomously, using scheduled delivery windows, real-time video monitoring, and a mobile app to manage parcel drop-offs — even when you're not home.",
  },
  {
    question: 'Is DropV secure?',
    answer:
      'Yes. DropV features AI-enabled live video monitoring, secure cloud storage for video footage, anti-tamper electronic locks, 2FA and OTP-based mobile access, and physical backup keys.',
  },
  {
    question: 'Can I manage DropV remotely?',
    answer:
      'Absolutely. The DropV mobile app allows you to manage multiple devices, share access with family or guests, receive real-time delivery notifications, and adjust security and scheduling settings.',
  },
  {
    question: 'What types of deliveries does it support?',
    answer:
      'DropV can receive deliveries from Amazon, Walmart, UPS, FedEx, USPS, and other couriers. You can register tracking numbers or provide secure access without meeting the driver at the door.',
  },
  {
    question: 'What happens if the internet goes down?',
    answer: 'DropV has an Offline Mode that maintains basic functionality even without internet connectivity.',
  },
  {
    question: 'Can guests or family members use the box?',
    answer: 'Yes. You can easily add guest users and share device access with family members via the mobile app.',
  },
  {
    question: 'What are the dimensions of the DropV box?',
    answer:
      'Drop V1 stands 74.8 in tall, 39.4 in wide and 25.6 in deep (190 × 100 × 65 cm), with two lockers: a shorter one on top and a tall one below. Drop V2 is 42.5 in tall, 31.1 in wide at the roof and 23.6 in deep (108 × 79 × 60 cm); that height is the box alone, which mounts on a post. Drop V3 is 42.5 in tall, 27.6 in wide and 23.6 in deep (108 × 70 × 60 cm): the same box size as Drop V2, standing straight on the ground with no post, for apartments and small spaces.',
  },
  {
    question: 'What materials is the box made of?',
    answer:
      'DropV is built from Stainless Steel with Double Powder Coated Paint, rated IP65 for weather and dust resistance.',
  },
  {
    question: 'Is the device weatherproof?',
    answer:
      'Yes. The IP65 rating ensures the box is resistant to water and dust, making it suitable for outdoor use.',
  },
  {
    question: 'What connectivity does DropV use?',
    answer: 'It supports both Ethernet and Wi-Fi connections for seamless operation and communication.',
  },
  {
    question: 'What power source is required?',
    answer: 'DropV operates on 110–120V AC (US standard) and consumes approximately 75 Watts.',
  },
  {
    question: 'What are the mounting options?',
    answer: 'You can install the DropV box as floor-standing, wall-mounted, or wall-inserted.',
  },
  {
    question: 'What size is the built-in touchscreen?',
    answer: 'DropV features a 7.0-inch Android-powered touchscreen for user control and delivery interactions.',
  },
  {
    question: 'Does DropV provide customer support?',
    answer: "Yes, We're here to address your questions and offer full support during business hours on weekdays.",
  },
  {
    question: 'Is my deposit refundable?',
    answer: 'Yes, your deposit is refundable if you cancel before installation.',
  },
];

const OBSIDIAN = '#232929';
const OYSTER = '#E6E8E8';
const CUSTOM = '#5C6466';

function finishes(slug: string, parts: string[], m: MediaRef) {
  const obsidian = m(`${slug}-obsidian.jpg`);
  const oyster = m(`${slug}-oyster.jpg`);
  return {
    colorBanners: { 'Obsidian Black': obsidian, 'Oyster White': oyster, 'Custom Color': oyster },
    colorImages: [
      {
        name: 'Obsidian Black',
        key: 'Obsidian Black',
        image: obsidian,
        color: OBSIDIAN,
        note: 'Included',
        parts: parts.map((name) => ({ name, color: OBSIDIAN })),
      },
      {
        name: 'Oyster White',
        key: 'Oyster White',
        image: oyster,
        color: OYSTER,
        note: 'Included',
        parts: parts.map((name) => ({ name, color: OYSTER })),
      },
      {
        name: 'Custom Color',
        key: 'Custom Color',
        image: oyster,
        color: CUSTOM,
        note: 'Made to order',
        parts: [],
      },
    ],
  };
}

function specs(dimensions: string, capacity: string, power: string, installation: string) {
  return [
    { key: 'Material', value: 'Stainless Steel, IP65' },
    { key: 'Dimensions', value: dimensions },
    { key: 'Capacity', value: capacity },
    { key: 'Operating voltage', value: '110–120V AC' },
    { key: 'Power Consumption', value: power },
    { key: 'Network', value: 'Cellular / Wi-Fi / Ethernet' },
    { key: 'Touchscreen Size', value: '7.0-inch Android' },
    { key: 'Installation type', value: installation },
  ];
}

function productSeo(name: string, banner: string) {
  return {
    metaTitle: `${name} Smart Parcel Box | DropV`,
    metaDescription: `Protect deliveries from theft, weather, and missed handoffs with ${name}—secure package receiving for American homes and businesses.`,
    ogTitle: `${name} Smart Parcel Box | DropV`,
    ogDescription: `Protect deliveries from theft, weather, and missed handoffs with ${name}—secure package receiving for American homes and businesses.`,
    ogImage: banner,
    ogType: 'website',
  };
}

export function websiteProducts(m: MediaRef) {
  const shared = {
    availability: 'pre_order' as const,
    priceLabel: '',
    status: true,
    stock: 50,
    hasTypes: false,
    showOneWay: true,
    showTwoWay: false,
    customColor: true,
    payments: ['depositPayment', 'cardPayment'],
    accessories: [] as string[],
    features: APP_FEATURES,
    faqs: FAQS,
  };
  return [
    {
      ...shared,
      id: 1,
      slug: 'drop-v1',
      price: 2499,
      name: 'Drop V1',
      nameKey: 'productLightName',
      descriptionKey: 'productLightDescription',
      model: 'DROP_V1',
      subtitle: 'Dual-Vault Tower',
      bestFor: 'Large households / businesses',
      lockerCount: 2,
      sortOrder: 1,
      description:
        'Maximum protection for busy homes and businesses—secure multiple deliveries, larger orders, and packages that arrive while you’re away.',
      tags: ['Multi-compartment', 'Theft deterrence'],
      tagKeys: ['tagMultiUnit', 'tagAdvancedSecurity'],
      comes: ['1-year warranty', 'Multi-compartment', 'Theft deterrence'],
      comesKeys: ['tagTwoYearWarranty', 'tagMultiUnit', 'tagAdvancedSecurity'],
      image: m('drop-v1.jpg'),
      bannerImage: m('drop-v1-cedar-entry.jpg'),
      bannerImageMobile: m('drop-v1-cedar-entry.jpg'),
      carouselImages: [
        m('drop-v1-obsidian.jpg'),
        m('drop-v1-oyster.jpg'),
        m('drop-v1-cedar-entry.jpg'),
        m('drop-v1-stone-entry.jpg'),
        m('drop-v1-studio.jpg'),
      ],
      ...finishes('drop-v1', ['Body', 'Locker 1', 'Locker 2'], m),
      installationTypes: ['floor_standing', 'wall_mounted', 'wall_insert'],
      specifications: specs(
        'H 74.8 in × W 39.4 in × D 25.6 in (190 × 100 × 65 cm)',
        'Large households / businesses',
        '~75 W',
        'Floor Standing / Wall Mount / Wall Insert'
      ),
      seo: productSeo('Drop V1', m('drop-v1-cedar-entry.jpg')),
    },
    {
      ...shared,
      id: 2,
      slug: 'drop-v2',
      price: 1999,
      name: 'Drop V2',
      nameKey: 'productMiniName',
      descriptionKey: 'productMiniDescription',
      model: 'DROP_V2',
      subtitle: 'Pedestal Gable Box',
      bestFor: 'Homes / small businesses',
      lockerCount: 1,
      sortOrder: 2,
      description:
        'Everyday package protection without the bulk—ideal for homes and small businesses that want deliveries kept out of sight.',
      tags: ['Space-saving', 'Home protection', 'Simple setup', 'Theft deterrence'],
      tagKeys: ['tagCompact', 'tagResidential', 'tagEasySetup', 'tagAdvancedSecurity'],
      comes: ['1-year warranty', 'Space-saving', 'Theft deterrence'],
      comesKeys: ['tagTwoYearWarranty', 'tagCompact', 'tagAdvancedSecurity'],
      image: m('drop-v2.jpg'),
      bannerImage: m('drop-v2-walkway.jpg'),
      bannerImageMobile: m('drop-v2-walkway.jpg'),
      carouselImages: [
        m('drop-v2-obsidian.jpg'),
        m('drop-v2-oyster.jpg'),
        m('drop-v2-walkway.jpg'),
        m('drop-v2-brick-entry.jpg'),
        m('drop-v2-studio.jpg'),
      ],
      ...finishes('drop-v2', ['Body', 'Locker door'], m),
      installationTypes: ['floor_standing', 'wall_mounted', 'wall_insert', 'ground_insert'],
      specifications: specs(
        'H 42.5 in × W 31.1 in × D 23.6 in (108 × 79 × 60 cm), box excl. pedestal',
        'Homes / small businesses',
        '~75 W',
        'Floor Standing / Wall Mount / Wall Insert / Ground Insert'
      ),
      seo: productSeo('Drop V2', m('drop-v2-walkway.jpg')),
    },
    {
      ...shared,
      id: 3,
      slug: 'drop-v3',
      price: 1499,
      name: 'Drop V3',
      nameKey: 'productOneName',
      descriptionKey: 'productOneDescription',
      model: 'DROP_V3',
      subtitle: 'Monolithic Vault',
      bestFor: 'Townhomes / compact entries',
      lockerCount: 1,
      sortOrder: 3,
      description:
        'Serious package protection for smaller spaces—made for townhomes, apartments, and compact American entryways.',
      tags: ['Space-saving', 'Home protection', 'Simple setup', 'Theft deterrence'],
      tagKeys: ['tagCompact', 'tagResidential', 'tagEasySetup', 'tagAdvancedSecurity'],
      comes: ['1-year warranty', 'Space-saving', 'Theft deterrence'],
      comesKeys: ['tagTwoYearWarranty', 'tagCompact', 'tagAdvancedSecurity'],
      image: m('drop-v3.jpg'),
      bannerImage: m('drop-v3-concrete-entry.jpg'),
      bannerImageMobile: m('drop-v3-concrete-entry.jpg'),
      carouselImages: [
        m('drop-v3-obsidian.jpg'),
        m('drop-v3-oyster.jpg'),
        m('drop-v3-concrete-entry.jpg'),
        m('drop-v3-studio.jpg'),
      ],
      ...finishes('drop-v3', ['Body', 'Locker door'], m),
      installationTypes: ['floor_standing', 'wall_mounted', 'wall_insert'],
      specifications: specs(
        'H 42.5 in × W 27.6 in × D 23.6 in (108 × 70 × 60 cm)',
        'Townhomes / compact entries',
        '~50 W',
        'Floor Standing / Wall Mount / Wall Insert'
      ),
      seo: productSeo('Drop V3', m('drop-v3-concrete-entry.jpg')),
    },
  ];
}

export const WEBSITE_PLANS = [
  {
    id: 1,
    slug: 'basic',
    name: 'Basic',
    popular: false,
    badge: '',
    priceLabel: 'Included',
    includesPlan: '',
    featuresHeading: 'Key Features',
    features: [
      'Live streaming',
      'App Door Control',
      'Real-time notifications',
      '1 day recording history',
      'PIN Management',
      'Create shipments with scanning',
    ],
  },
  {
    id: 2,
    slug: 'pro',
    name: 'Pro',
    popular: true,
    badge: 'Most Popular',
    priceLabel: 'Monthly and yearly, revealed at launch',
    includesPlan: 'basic',
    featuresHeading: 'Everything in Basic, and',
    features: [
      'OTP via WhatsApp',
      'Offline OTPs',
      '30 days extended recordings',
      'Share device with upto 5 users',
      'Premium support',
    ],
  },
  {
    id: 3,
    slug: 'ultimate',
    name: 'Ultimate',
    popular: false,
    badge: '',
    priceLabel: 'Monthly and yearly, revealed at launch',
    includesPlan: 'pro',
    featuresHeading: 'Everything in Professional, and',
    features: ['90 days extended recordings', 'Parcel detection', 'Unlimited device sharing', 'AI Detection'],
  },
].map((plan) => ({
  ...plan,
  status: true,
  seo: {
    metaTitle: 'Subscriptions | DropV',
    metaDescription:
      "Explore DropV's subscription plans for smart delivery solutions. Find the right plan for your home or business and enjoy secure, efficient package delivery.",
    ogType: 'website',
  },
}));

export const WEBSITE_CONTACT = {
  key: 'website',
  address: '1018 Murphy Dr, Great Falls, VA 22066, USA',
  phone: '+1 571 224 7360',
  email: 'hello@dropv.com',
  whatsapp: '+1 571 224 7360',
  website: 'https://dropv.com',
  mapUrl:
    'https://www.google.com/maps/search/?api=1&query=1018+Murphy+Dr%2C+Great+Falls%2C+VA+22066%2C+USA',
  title: 'Get In Touch With Us',
  intro: 'Whether you have a question, need support, or just want to say hello, we’re here to help.',
  formTitle: 'Send Us a Message',
  newsletterTitle: 'Stay Connected with DropV',
  newsletterBody: 'Subscribe for latest updates, demos & events',
  socialLinks: [],
  businessHours: [],
  status: true,
  seo: {
    metaTitle: 'Contact Us | DropV',
    metaDescription:
      "Contact DropV for support, inquiries, or feedback about our smart delivery solutions. We're here to help you!",
    ogType: 'website',
  },
};

export function websiteHome(m: MediaRef) {
  return {
    key: 'website',
    status: true,
    footerTagline: 'Architectural smart parcel boxes for modern homes. Drop it. Lock it. Done.',
    hero: {
      title: 'Drop it. Lock it. Done.',
      subtitle:
        'Three steel-built smart vaults that accept every delivery, lock it away from porch pirates and weather, and tell you the moment it lands.',
      badges: ['Porch-pirate proof', 'Instant alerts', 'IP65 weatherproof'],
      ctaLabel: 'Explore Drop V2',
      ctaUrl: '/products/drop-v2',
      secondaryCtaLabel: 'Compare all three',
      secondaryCtaUrl: '/products',
      image: m('drop-v-lineup.jpg'),
      videoUrl: '',
    },
    stats: [
      { label: 'Weather rating', value: 'IP65' },
      { label: 'Vault capacity', value: '390 L' },
      { label: 'Touchscreen', value: '7.0 in' },
    ],
    compare: {
      title: 'Compare V1, V2 & V3',
      body: 'Specifications of Drop V1, Drop V2 and Drop V3',
      productSlugs: ['drop-v1', 'drop-v2', 'drop-v3'],
      specKeys: [
        'Dimensions',
        'Capacity',
        'Material',
        'Installation type',
        'Network',
        'Touchscreen Size',
        'Operating voltage',
        'Power Consumption',
      ],
    },
    lookbook: {
      title: 'Built to belong at your front door.',
      items: [
        { title: 'Drop V1 · Cedar entry', image: m('drop-v1-cedar-entry.jpg'), productSlug: 'drop-v1' },
        { title: 'Drop V3 · Concrete entry', image: m('drop-v3-concrete-entry.jpg'), productSlug: 'drop-v3' },
        { title: 'Drop V2 · Brick entry', image: m('drop-v2-brick-entry.jpg'), productSlug: 'drop-v2' },
      ],
    },
    fitGuide: {
      title: 'Will it fit your entry?',
      body: 'Each vault is shown next to a 5 ft 9 in person and an 80 in door.',
      items: [
        { productSlug: 'drop-v1', label: 'Height', value: '74.8 in' },
        { productSlug: 'drop-v1', label: 'Width', value: '39.4 in' },
        { productSlug: 'drop-v1', label: 'Depth', value: '25.6 in' },
        { productSlug: 'drop-v2', label: 'Height', value: '42.5 in' },
        { productSlug: 'drop-v2', label: 'Width', value: '31.1 in' },
        { productSlug: 'drop-v2', label: 'Depth', value: '23.6 in' },
        { productSlug: 'drop-v3', label: 'Height', value: '42.5 in' },
        { productSlug: 'drop-v3', label: 'Width', value: '27.6 in' },
        { productSlug: 'drop-v3', label: 'Depth', value: '23.6 in' },
      ],
    },
    howItWorks: {
      title: 'Drop it. Lock it. Done.',
      items: [
        {
          title: 'Courier Drops Off',
          description: 'Your driver places the package inside instead of leaving it on the porch.',
          image: '',
        },
        {
          title: 'Package Locks In',
          description: 'The compartment locks, keeping your delivery out of sight and protected.',
          image: '',
        },
        {
          title: 'You Get Notified',
          description: 'Receive an instant alert and collect your package when it works for you.',
          image: '',
        },
      ],
    },
    faq: {
      title: 'Good to know.',
      body: 'More questions?',
      ctaLabel: 'Talk to our team',
      ctaUrl: '/contact',
      // The home page shows the first six of the product FAQs.
      items: FAQS.slice(0, 6),
    },
    app: {
      title: 'Watch every drop land, from anywhere.',
      body: 'Give couriers a simple, secure drop-off without giving anyone access to your home.',
      image: m('v1-cabinet.webp'),
      badges: ['Locked away from porch pirates', 'Instant delivery alerts', 'Weather-resistant, IP65 rated'],
      items: [
        {
          title: 'Let Couriers In—Not Thieves',
          description: 'Grant secure access from your phone wherever you are',
          image: m('v1-cabinet.webp'),
        },
        {
          title: 'See Every Delivery',
          description: 'Check live video when a package arrives',
          image: m('v2-cabinet-oyster.webp'),
        },
        {
          title: 'Know It’s Safe',
          description: 'Get an instant alert as soon as your parcel is delivered',
          image: m('v3-cabinet.webp'),
        },
        {
          title: 'Protect the Whole Household',
          description: 'Share trusted access with family and guests',
          image: m('dropv-app-icon.png'),
        },
      ],
    },
    seo: {
      metaTitle: 'DropV | Smart Residential Parcel Boxes',
      metaDescription:
        'Drop it. Lock it. Done. Architectural smart parcel boxes that keep every delivery secure at home.',
      ogTitle: 'DropV | Smart Residential Parcel Boxes',
      ogDescription:
        'Drop it. Lock it. Done. Architectural smart parcel boxes that keep every delivery secure at home.',
      ogImage: m('og-image.png'),
      ogUrl: 'https://dropv.com',
      ogType: 'website',
    },
  };
}
