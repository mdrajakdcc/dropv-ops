import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export type HomeCard = {
  title: string;
  description: string;
  image: string;
};

export type HomeStat = {
  label: string;
  value: string;
};

export type HomeLookbookItem = {
  title: string;
  image: string;
  productSlug: string;
};

export type HomeFitItem = {
  productSlug: string;
  label: string;
  value: string;
};

export interface HomeFaq {
  question: string;
  answer: string;
}

export interface IHome extends Document {
  _id: mongoose.Types.ObjectId;
  key: string;
  status: boolean;
  footerTagline: string;
  hero: {
    title: string;
    subtitle: string;
    badges: string[];
    ctaLabel: string;
    ctaUrl: string;
    secondaryCtaLabel: string;
    secondaryCtaUrl: string;
    image: string;
    videoUrl: string;
  };
  /** Spec callouts, e.g. Weather rating / IP65. */
  stats: HomeStat[];
  /** "Compare V1, V2 & V3": the table is built from these products' specifications. */
  compare: {
    title: string;
    body: string;
    productSlugs: string[];
    /** Specification keys to show, in order. Empty = every key found. */
    specKeys: string[];
  };
  lookbook: {
    title: string;
    items: HomeLookbookItem[];
  };
  fitGuide: {
    title: string;
    body: string;
    items: HomeFitItem[];
  };
  howItWorks: {
    title: string;
    items: HomeCard[];
  };
  /** "Good to know" FAQ list on the home page. */
  faq: {
    title: string;
    body: string;
    ctaLabel: string;
    ctaUrl: string;
    items: HomeFaq[];
  };
  app: {
    title: string;
    body: string;
    image: string;
    badges: string[];
    items: HomeCard[];
  };
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const cardSchema = new Schema(
  {
    title: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const statSchema = new Schema(
  {
    label: { type: String, default: '', trim: true },
    value: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const lookbookSchema = new Schema(
  {
    title: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
    productSlug: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const fitSchema = new Schema(
  {
    productSlug: { type: String, default: '', trim: true },
    label: { type: String, default: '', trim: true },
    value: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const faqSchema = new Schema(
  {
    question: { type: String, default: '', trim: true },
    answer: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const HomeSchema = new Schema<IHome>(
  {
    key: { type: String, required: true, trim: true, default: 'website' },
    status: { type: Boolean, default: true },
    footerTagline: { type: String, default: '', trim: true },
    hero: {
      title: { type: String, default: '', trim: true },
      subtitle: { type: String, default: '', trim: true },
      badges: { type: [String], default: [] },
      ctaLabel: { type: String, default: '', trim: true },
      ctaUrl: { type: String, default: '', trim: true },
      secondaryCtaLabel: { type: String, default: '', trim: true },
      secondaryCtaUrl: { type: String, default: '', trim: true },
      image: { type: String, default: '', trim: true },
      videoUrl: { type: String, default: '', trim: true },
    },
    stats: { type: [statSchema], default: [] },
    compare: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      productSlugs: { type: [String], default: [] },
      specKeys: { type: [String], default: [] },
    },
    lookbook: {
      title: { type: String, default: '', trim: true },
      items: { type: [lookbookSchema], default: [] },
    },
    fitGuide: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      items: { type: [fitSchema], default: [] },
    },
    howItWorks: {
      title: { type: String, default: '', trim: true },
      items: { type: [cardSchema], default: [] },
    },
    faq: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      ctaLabel: { type: String, default: '', trim: true },
      ctaUrl: { type: String, default: '', trim: true },
      items: { type: [faqSchema], default: [] },
    },
    app: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      image: { type: String, default: '', trim: true },
      badges: { type: [String], default: [] },
      items: { type: [cardSchema], default: [] },
    },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

HomeSchema.index({ key: 1 }, { unique: true });

export const Home = mongoose.model<IHome>('Home', HomeSchema);
