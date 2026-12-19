import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IProductSpec {
  key: string;
  value: string;
}

export interface IProductFaq {
  question: string;
  answer: string;
}

export interface IProductColorPart {
  name: string;
  color: string;
}

export interface IProductColorImage {
  name: string;
  key: string;
  image: string;
  color: string;
  /** Short label next to the finish, e.g. "Included" or "Made to order". */
  note: string;
  /** Per-part colours for the finish configurator, e.g. Body / Locker door. */
  parts: IProductColorPart[];
}

export interface IProductFeature {
  title: string;
  description: string;
  icon: string;
}

export const PRODUCT_AVAILABILITY = ['available', 'pre_order', 'coming_soon', 'sold_out'] as const;
export type ProductAvailability = (typeof PRODUCT_AVAILABILITY)[number];

export const PRODUCT_INSTALLATION_TYPES = [
  'wall_mounted',
  'floor_standing',
  'wall_insert',
  'ground_insert',
] as const;
export type ProductInstallationType = (typeof PRODUCT_INSTALLATION_TYPES)[number];

export const PRODUCT_PROMO_TYPES = ['percent', 'amount'] as const;
export type ProductPromoType = (typeof PRODUCT_PROMO_TYPES)[number];

export interface IProduct extends Omit<Document, 'id' | 'model'> {
  _id: mongoose.Types.ObjectId;
  id: number;
  name: string;
  nameKey: string;
  descriptionKey: string;
  slug: string;
  model: string;
  /** Short product type shown under the name, e.g. "Dual-Vault Tower". */
  subtitle: string;
  /** Who the product suits, e.g. "Large households / businesses". */
  bestFor: string;
  lockerCount: number;
  availability: ProductAvailability;
  /** Shown instead of a price while it is 0, e.g. "Price coming soon". */
  priceLabel: string;
  sortOrder: number;
  /** Connected-app features (Notifications, Family Sharing, ...). */
  features: IProductFeature[];
  price: number;
  customColorPrice: number;
  customColorPriceTwoWay: number;
  priceTwoWay: number;
  stripePriceId: string;
  stripePriceIdTwoWay: string;
  discountPrice: number;
  discountPriceTwoWay: number;
  discountPriceId: string;
  discountPriceIdTwoWay: string;
  promoCode: string;
  promoType: ProductPromoType;
  promoValue: number;
  promoActive: boolean;
  /** The promo also waives the Wall Insert civil work (installation) fee. */
  promoFreeInstallation: boolean;
  depositPriceId: string;
  depositPriceIdTwoWay: string;
  customColorPriceId: string;
  customColorPriceIdTwoWay: string;
  status: boolean;
  stock: number;
  stockTwoWay: number;
  showOneWay: boolean;
  showTwoWay: boolean;
  hasTypes: boolean;
  customColor: boolean;
  customColorImage: string;
  image: string;
  bannerImage: string;
  bannerImageMobile: string;
  instructionGuide: string;
  description: string;
  mobileSliders: string[];
  tags: string[];
  tagKeys: string[];
  comes: string[];
  comesKeys: string[];
  specifications: IProductSpec[];
  faqs: IProductFaq[];
  accessories: string[];
  carouselImages: string[];
  colorBanners: Record<string, string>;
  colorImages: IProductColorImage[];
  accessTypeBanners: Record<string, string>;
  accessTypes: IProductColorImage[];
  payments: string[];
  installationTypes: ProductInstallationType[];
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const SpecSchema = new Schema<IProductSpec>(
  {
    key: { type: String, default: '', trim: true },
    value: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const FaqSchema = new Schema<IProductFaq>(
  {
    question: { type: String, default: '', trim: true },
    answer: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const ColorPartSchema = new Schema<IProductColorPart>(
  {
    name: { type: String, default: '', trim: true },
    color: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const ColorImageSchema = new Schema<IProductColorImage>(
  {
    name: { type: String, default: '', trim: true },
    key: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
    color: { type: String, default: '', trim: true },
    note: { type: String, default: '', trim: true },
    parts: { type: [ColorPartSchema], default: [] },
  },
  { _id: false }
);

const FeatureSchema = new Schema<IProductFeature>(
  {
    title: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    icon: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const ProductSchema = new Schema<IProduct>(
  {
    id: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, default: '', trim: true },
    descriptionKey: { type: String, default: '', trim: true },
    slug: { type: String, required: true, trim: true },
    model: { type: String, default: '', trim: true },
    subtitle: { type: String, default: '', trim: true },
    bestFor: { type: String, default: '', trim: true },
    lockerCount: { type: Number, default: 1, min: 0 },
    availability: { type: String, enum: PRODUCT_AVAILABILITY, default: 'available' },
    priceLabel: { type: String, default: '', trim: true },
    sortOrder: { type: Number, default: 0 },
    features: { type: [FeatureSchema], default: [] },
    price: { type: Number, default: 0, min: 0 },
    customColorPrice: { type: Number, default: 0, min: 0 },
    customColorPriceTwoWay: { type: Number, default: 0, min: 0 },
    priceTwoWay: { type: Number, default: 0, min: 0 },
    stripePriceId: { type: String, default: '', trim: true },
    stripePriceIdTwoWay: { type: String, default: '', trim: true },
    discountPrice: { type: Number, default: 0, min: 0 },
    discountPriceTwoWay: { type: Number, default: 0, min: 0 },
    discountPriceId: { type: String, default: '', trim: true },
    discountPriceIdTwoWay: { type: String, default: '', trim: true },
    promoCode: { type: String, default: '', trim: true, uppercase: true },
    promoType: { type: String, enum: PRODUCT_PROMO_TYPES, default: 'percent' },
    promoValue: { type: Number, default: 0, min: 0 },
    promoActive: { type: Boolean, default: false },
    promoFreeInstallation: { type: Boolean, default: false },
    depositPriceId: { type: String, default: '', trim: true },
    depositPriceIdTwoWay: { type: String, default: '', trim: true },
    customColorPriceId: { type: String, default: '', trim: true },
    customColorPriceIdTwoWay: { type: String, default: '', trim: true },
    status: { type: Boolean, default: true },
    stock: { type: Number, default: 0, min: 0 },
    stockTwoWay: { type: Number, default: 0, min: 0 },
    showOneWay: { type: Boolean, default: true },
    showTwoWay: { type: Boolean, default: true },
    hasTypes: { type: Boolean, default: false },
    customColor: { type: Boolean, default: false },
    customColorImage: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
    bannerImage: { type: String, default: '', trim: true },
    bannerImageMobile: { type: String, default: '', trim: true },
    instructionGuide: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    mobileSliders: { type: [String], default: [] },
    tags: { type: [String], default: [] },
    tagKeys: { type: [String], default: [] },
    comes: { type: [String], default: [] },
    comesKeys: { type: [String], default: [] },
    specifications: { type: [SpecSchema], default: [] },
    faqs: { type: [FaqSchema], default: [] },
    accessories: { type: [String], default: [] },
    carouselImages: { type: [String], default: [] },
    colorBanners: { type: Schema.Types.Mixed, default: {} },
    colorImages: { type: [ColorImageSchema], default: [] },
    accessTypeBanners: { type: Schema.Types.Mixed, default: {} },
    accessTypes: { type: [ColorImageSchema], default: [] },
    payments: { type: [String], default: ['depositPayment', 'cardPayment'] },
    installationTypes: {
      type: [{ type: String, enum: PRODUCT_INSTALLATION_TYPES }],
      default: ['wall_mounted', 'floor_standing', 'wall_insert'],
    },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true, id: false }
);

ProductSchema.index({ id: 1 }, { unique: true });
ProductSchema.index({ slug: 1 }, { unique: true });
ProductSchema.index({ status: 1, name: 1 });
// Not unique: the same promo code can be set on several products.
ProductSchema.index({ promoCode: 1 }, { partialFilterExpression: { promoCode: { $gt: '' } } });

export const Product = mongoose.model<IProduct>('Product', ProductSchema);

export interface IProductModelOption extends Document {
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductModelOptionSchema = new Schema<IProductModelOption>(
  {
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

ProductModelOptionSchema.index({ name: 1 }, { unique: true });

export const ProductModelOption = mongoose.model<IProductModelOption>(
  'ProductModelOption',
  ProductModelOptionSchema
);
