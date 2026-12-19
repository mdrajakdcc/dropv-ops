import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';
import { PRODUCT_AVAILABILITY, PRODUCT_INSTALLATION_TYPES } from './product.model';

const pathSchema = z.string().trim().max(2000).optional().default('');
const stringList = z.array(z.string().trim().min(1).max(300)).optional().default([]);
const money = z.number().min(0).finite().optional().default(0);
const promoCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine((value) => value === '' || /^[A-Z0-9_-]{3,40}$/.test(value), {
    message: 'Promo code must be 3-40 letters, digits, - or _',
  });
const promoType = z.enum(['percent', 'amount']);

const specSchema = z.object({
  key: z.string().trim().max(120).optional().default(''),
  value: z.string().trim().max(500).optional().default(''),
});

const faqSchema = z.object({
  question: z.string().trim().max(300).optional().default(''),
  answer: z.string().trim().max(4000).optional().default(''),
});

const colorPartSchema = z.object({
  name: z.string().trim().max(120).optional().default(''),
  color: z.string().trim().max(40).optional().default(''),
});

const colorImageSchema = z.object({
  name: z.string().trim().max(120).optional().default(''),
  key: z.string().trim().max(120).optional().default(''),
  image: pathSchema,
  color: z.string().trim().max(40).optional().default(''),
  note: z.string().trim().max(120).optional().default(''),
  parts: z.array(colorPartSchema).max(20).optional().default([]),
});

const featureSchema = z.object({
  title: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
  icon: z.string().trim().max(2000).optional().default(''),
});

const availability = z.enum(PRODUCT_AVAILABILITY);
const installationTypes = z.array(z.enum(PRODUCT_INSTALLATION_TYPES));

const productBody = {
  id: z.number().int().positive().optional(),
  name: z.string().min(1).max(120).trim(),
  nameKey: z.string().trim().max(120).optional().default(''),
  descriptionKey: z.string().trim().max(120).optional().default(''),
  slug: z.string().trim().max(120).optional(),
  model: z.string().trim().max(80).optional().default(''),
  subtitle: z.string().trim().max(120).optional().default(''),
  bestFor: z.string().trim().max(200).optional().default(''),
  lockerCount: z.number().int().min(0).max(50).optional().default(1),
  availability: availability.optional().default('available'),
  priceLabel: z.string().trim().max(120).optional().default(''),
  sortOrder: z.number().int().optional().default(0),
  features: z.array(featureSchema).optional().default([]),
  price: money,
  customColorPrice: money,
  customColorPriceTwoWay: money,
  priceTwoWay: money,
  stripePriceId: z.string().trim().max(200).optional().default(''),
  stripePriceIdTwoWay: z.string().trim().max(200).optional().default(''),
  discountPrice: money,
  discountPriceTwoWay: money,
  discountPriceId: z.string().trim().max(200).optional().default(''),
  discountPriceIdTwoWay: z.string().trim().max(200).optional().default(''),
  promoCode: promoCode.optional().default(''),
  promoType: promoType.optional().default('percent'),
  promoValue: money,
  promoActive: z.boolean().optional().default(false),
  promoFreeInstallation: z.boolean().optional().default(false),
  depositPriceId: z.string().trim().max(200).optional().default(''),
  depositPriceIdTwoWay: z.string().trim().max(200).optional().default(''),
  customColorPriceId: z.string().trim().max(200).optional().default(''),
  customColorPriceIdTwoWay: z.string().trim().max(200).optional().default(''),
  status: z.boolean().optional().default(true),
  stock: z.number().int().min(0).optional().default(0),
  stockTwoWay: z.number().int().min(0).optional().default(0),
  showOneWay: z.boolean().optional().default(true),
  showTwoWay: z.boolean().optional().default(true),
  hasTypes: z.boolean().optional().default(false),
  customColor: z.boolean().optional().default(false),
  customColorImage: pathSchema,
  image: pathSchema,
  bannerImage: pathSchema,
  bannerImageMobile: pathSchema,
  instructionGuide: pathSchema,
  description: z.string().max(8000).optional().default(''),
  mobileSliders: stringList,
  tags: stringList,
  tagKeys: stringList,
  comes: stringList,
  comesKeys: stringList,
  specifications: z.array(specSchema).optional().default([]),
  faqs: z.array(faqSchema).optional().default([]),
  accessories: stringList,
  carouselImages: stringList,
  colorBanners: z.record(z.string().trim().max(2000)).optional().default({}),
  colorImages: z.array(colorImageSchema).optional().default([]),
  accessTypeBanners: z.record(z.string().trim().max(2000)).optional().default({}),
  accessTypes: z.array(colorImageSchema).optional().default([]),
  payments: z.array(z.string().trim().min(1).max(80)).optional().default(['depositPayment', 'cardPayment']),
  installationTypes: installationTypes
    .optional()
    .default(['wall_mounted', 'floor_standing', 'wall_insert']),
  seo: websiteSeoZod.optional(),
};

export const createProductSchema = z.object(productBody).refine(
  (data) => data.showOneWay !== false || data.showTwoWay !== false,
  { message: 'Show at least one type on the website', path: ['showOneWay'] }
);

export const updateProductSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().min(1).max(120).trim().optional(),
    nameKey: z.string().trim().max(120).optional(),
    descriptionKey: z.string().trim().max(120).optional(),
    slug: z.string().trim().max(120).optional(),
    model: z.string().trim().max(80).optional(),
    subtitle: z.string().trim().max(120).optional(),
    bestFor: z.string().trim().max(200).optional(),
    lockerCount: z.number().int().min(0).max(50).optional(),
    availability: availability.optional(),
    priceLabel: z.string().trim().max(120).optional(),
    sortOrder: z.number().int().optional(),
    features: z.array(featureSchema).optional(),
    price: z.number().min(0).finite().optional(),
    customColorPrice: z.number().min(0).finite().optional(),
    customColorPriceTwoWay: z.number().min(0).finite().optional(),
    priceTwoWay: z.number().min(0).finite().optional(),
    stripePriceId: z.string().trim().max(200).optional(),
    stripePriceIdTwoWay: z.string().trim().max(200).optional(),
    discountPrice: z.number().min(0).finite().optional(),
    discountPriceTwoWay: z.number().min(0).finite().optional(),
    discountPriceId: z.string().trim().max(200).optional(),
    discountPriceIdTwoWay: z.string().trim().max(200).optional(),
    promoCode: promoCode.optional(),
    promoType: promoType.optional(),
    promoValue: z.number().min(0).finite().optional(),
    promoActive: z.boolean().optional(),
    promoFreeInstallation: z.boolean().optional(),
    depositPriceId: z.string().trim().max(200).optional(),
    depositPriceIdTwoWay: z.string().trim().max(200).optional(),
    customColorPriceId: z.string().trim().max(200).optional(),
    customColorPriceIdTwoWay: z.string().trim().max(200).optional(),
    status: z.boolean().optional(),
    stock: z.number().int().min(0).optional(),
    stockTwoWay: z.number().int().min(0).optional(),
    showOneWay: z.boolean().optional(),
    showTwoWay: z.boolean().optional(),
    hasTypes: z.boolean().optional(),
    customColor: z.boolean().optional(),
    customColorImage: z.string().trim().max(2000).optional(),
    image: z.string().trim().max(2000).optional(),
    bannerImage: z.string().trim().max(2000).optional(),
    bannerImageMobile: z.string().trim().max(2000).optional(),
    instructionGuide: z.string().trim().max(2000).optional(),
    description: z.string().max(8000).optional(),
    mobileSliders: z.array(z.string().trim().min(1).max(300)).optional(),
    tags: z.array(z.string().trim().min(1).max(300)).optional(),
    tagKeys: z.array(z.string().trim().min(1).max(300)).optional(),
    comes: z.array(z.string().trim().min(1).max(300)).optional(),
    comesKeys: z.array(z.string().trim().min(1).max(300)).optional(),
    specifications: z.array(specSchema).optional(),
    faqs: z.array(faqSchema).optional(),
    accessories: z.array(z.string().trim().min(1).max(300)).optional(),
    carouselImages: z.array(z.string().trim().min(1).max(300)).optional(),
    colorBanners: z.record(z.string().trim().max(2000)).optional(),
    colorImages: z.array(colorImageSchema).optional(),
    accessTypeBanners: z.record(z.string().trim().max(2000)).optional(),
    accessTypes: z.array(colorImageSchema).optional(),
    payments: z.array(z.string().trim().min(1).max(80)).optional(),
    installationTypes: installationTypes.optional(),
    seo: websiteSeoZod.optional(),
  })
  .refine((data) => !(data.showOneWay === false && data.showTwoWay === false), {
    message: 'Show at least one type on the website',
    path: ['showOneWay'],
  });

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const slugParamsSchema = z.object({ slug: z.string().min(1).max(120) });
export const productModelNameSchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export const productModelNameParamsSchema = z.object({
  name: z.string().min(1).max(80),
});
