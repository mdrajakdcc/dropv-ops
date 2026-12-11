import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export type HomeCard = {
  title: string;
  description: string;
  image: string;
};

export type HomeReel = {
  url: string;
  image: string;
};

export type HomeHighlight = {
  title: string;
  body: string;
  bullets: string[];
  image: string;
};

export interface IHome extends Document {
  _id: mongoose.Types.ObjectId;
  key: string;
  status: boolean;
  brochureUrl: string;
  footerTagline: string;
  hero: {
    title: string;
    subtitle: string;
    badges: string[];
    ctaLabel: string;
    ctaUrl: string;
    image: string;
    videoUrl: string;
  };
  whatIs: {
    title: string;
    body: string;
    image: string;
    videoUrl: string;
  };
  howItWorks: {
    title: string;
    items: HomeCard[];
  };
  reels: {
    title: string;
    items: HomeReel[];
  };
  comparison: {
    title: string;
    beforeTitle: string;
    afterTitle: string;
    beforeItems: string[];
    afterItems: string[];
    beforeImage: string;
    afterImage: string;
  };
  highlights: HomeHighlight[];
  app: {
    title: string;
    body: string;
    items: HomeCard[];
  };
  eventsIntro: {
    title: string;
    body: string;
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

const reelSchema = new Schema(
  {
    url: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const highlightSchema = new Schema(
  {
    title: { type: String, default: '', trim: true },
    body: { type: String, default: '', trim: true },
    bullets: { type: [String], default: [] },
    image: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const HomeSchema = new Schema<IHome>(
  {
    key: { type: String, required: true, trim: true, default: 'website' },
    status: { type: Boolean, default: true },
    brochureUrl: { type: String, default: '', trim: true },
    footerTagline: { type: String, default: '', trim: true },
    hero: {
      title: { type: String, default: '', trim: true },
      subtitle: { type: String, default: '', trim: true },
      badges: { type: [String], default: [] },
      ctaLabel: { type: String, default: '', trim: true },
      ctaUrl: { type: String, default: '', trim: true },
      image: { type: String, default: '', trim: true },
      videoUrl: { type: String, default: '', trim: true },
    },
    whatIs: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      image: { type: String, default: '', trim: true },
      videoUrl: { type: String, default: '', trim: true },
    },
    howItWorks: {
      title: { type: String, default: '', trim: true },
      items: { type: [cardSchema], default: [] },
    },
    reels: {
      title: { type: String, default: '', trim: true },
      items: { type: [reelSchema], default: [] },
    },
    comparison: {
      title: { type: String, default: '', trim: true },
      beforeTitle: { type: String, default: '', trim: true },
      afterTitle: { type: String, default: '', trim: true },
      beforeItems: { type: [String], default: [] },
      afterItems: { type: [String], default: [] },
      beforeImage: { type: String, default: '', trim: true },
      afterImage: { type: String, default: '', trim: true },
    },
    highlights: { type: [highlightSchema], default: [] },
    app: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
      items: { type: [cardSchema], default: [] },
    },
    eventsIntro: {
      title: { type: String, default: '', trim: true },
      body: { type: String, default: '', trim: true },
    },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

HomeSchema.index({ key: 1 }, { unique: true });

export const Home = mongoose.model<IHome>('Home', HomeSchema);
