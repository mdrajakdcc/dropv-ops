/**
 * Loads the live dropv.com website into Ops: Drop V1 / V2 / V3, home page, subscription plans,
 * contact page, the five legal pages, and every image (from apps/api/seed-data/website).
 * Website content is overwritten with the dropv.com values on every run.
 *
 *   npm run seed:website -w @dropv-ops/api            content + media only
 *   npm run seed:website -w @dropv-ops/api -- --reset  first back up the whole database and the upload
 *                                                     folder, then empty every collection except the
 *                                                     logins (users, roles) and settings (sales tax,
 *                                                     email), then load the content.
 *
 * Images go to S3 when AWS_S3_BUCKET is set, otherwise to the API's upload folder (UPLOAD_DIR).
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import '../config/env';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Product, ProductModelOption } from '../modules/Products/product.model';
import { Subscription } from '../modules/Subscriptions/subscription.model';
import { ContactInfo } from '../modules/Contact/contact.model';
import { Home } from '../modules/Home/home.model';
import { LegalPage } from '../modules/Legal/legal.model';
import { LEGAL_PAGES } from '../modules/Legal/legal.constants';
import { CatalogItem } from '../modules/Catalog/catalog.model';
import { Upload } from '../modules/Uploads/upload.model';
import { User } from '../modules/Users/user.model';
import { inferContentType } from '../modules/Uploads/upload.s3';
import { catalogLocalDir, storeCatalogFile, uploadRoot } from '../modules/Uploads/upload.catalog';
import { publicWebsiteFilePath } from '../modules/Website/website.upload';
import { WEBSITE_CONTACT, WEBSITE_PLANS, websiteHome, websiteProducts } from './seed-website.content';

const SEED_DIR = path.resolve(__dirname, '../../seed-data/website');
const MEDIA_DIR = path.join(SEED_DIR, 'media');
const LEGAL_DIR = path.join(SEED_DIR, 'legal');

/** Kept by --reset: logins and the settings the app needs to run. */
const KEEP_COLLECTIONS = new Set(['users', 'roles', 'salestaxrates', 'emailsettings']);

const args = new Set(process.argv.slice(2));

function backupRoot() {
  const configured = process.env.SEED_BACKUP_DIR?.trim();
  // Outside the repository, so backups are never committed.
  return configured ? path.resolve(configured) : path.resolve(__dirname, '../../../../../dropv-ops-backups');
}

async function backupAndReset() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database connection');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(backupRoot(), stamp);
  await fs.promises.mkdir(path.join(dir, 'db'), { recursive: true });
  const { EJSON } = mongoose.mongo.BSON;

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of collections) {
    if (name.startsWith('system.')) continue;
    const docs = await db.collection(name).find({}).toArray();
    await fs.promises.writeFile(path.join(dir, 'db', `${name}.json`), EJSON.stringify(docs, undefined, 0, { relaxed: false }));
    if (KEEP_COLLECTIONS.has(name)) {
      console.log(`  kept     ${name} (${docs.length})`);
      continue;
    }
    const { deletedCount } = await db.collection(name).deleteMany({});
    console.log(`  emptied  ${name} (${deletedCount})`);
  }

  const uploads = uploadRoot();
  if (fs.existsSync(uploads)) {
    const entries = (await fs.promises.readdir(uploads)).filter((name) => name !== '.gitkeep');
    if (entries.length) {
      await fs.promises.cp(uploads, path.join(dir, 'uploads'), { recursive: true });
      for (const name of entries) {
        await fs.promises.rm(path.join(uploads, name), { recursive: true, force: true });
      }
      console.log(`  moved    ${entries.length} upload folder entries`);
    }
  }
  console.log(`Backup written to ${dir}`);
}

async function seedMedia(uploadedBy: mongoose.Types.ObjectId) {
  const urls = new Map<string, string>();
  const files = (await fs.promises.readdir(MEDIA_DIR)).filter((name) => !name.startsWith('.'));
  for (const filename of files) {
    // Re-running replaces the stored copy under the same name, so content URLs stay stable.
    await Upload.deleteMany({ filename, kind: { $in: ['website', 'product'] } });
    await fs.promises.rm(path.join(catalogLocalDir('website'), filename), { force: true });
    await fs.promises.rm(path.join(catalogLocalDir('website'), `${filename}.preview.jpg`), { force: true });
    await storeCatalogFile({
      folder: 'website',
      kind: 'website',
      buffer: await fs.promises.readFile(path.join(MEDIA_DIR, filename)),
      originalName: filename,
      contentType: inferContentType(filename),
      uploadedBy,
      filename,
    });
    urls.set(filename, publicWebsiteFilePath(filename));
  }
  console.log(`Media: ${files.length} files stored`);
  return (name: string) => {
    const url = urls.get(name);
    if (!url) throw new Error(`Missing media file seed-data/website/media/${name}`);
    return url;
  };
}

async function seedCatalog(products: ReturnType<typeof websiteProducts>) {
  const ralJson = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../data/ral-colors.json'), 'utf8')
  ) as Record<string, { code: string; name: string; hex: string }>;
  const ral = Object.values(ralJson).map((c) => ({
    code: c.code.startsWith('RAL') ? c.code : `RAL${c.code}`,
    name: c.name,
    hex: c.hex,
  }));
  for (const c of ral) {
    await CatalogItem.updateOne({ kind: 'ral_color', code: c.code }, { kind: 'ral_color', ...c, isActive: true }, { upsert: true });
  }
  // Box types follow the products: website orders use the product model as the box type code.
  for (const p of products) {
    await CatalogItem.updateOne(
      { kind: 'box_type', code: p.model },
      { kind: 'box_type', code: p.model, name: p.name, isActive: true },
      { upsert: true }
    );
  }
  await CatalogItem.updateMany(
    { kind: 'box_type', code: { $nin: products.map((p) => p.model) } },
    { $set: { isActive: false } }
  );
  console.log(`Catalog: ${ral.length} RAL colours, ${products.length} box types`);
}

async function seedProducts(products: ReturnType<typeof websiteProducts>) {
  for (const data of products) {
    await ProductModelOption.updateOne({ name: data.model }, { $setOnInsert: { name: data.model } }, { upsert: true });
    // Keep prices, Stripe IDs and promos already set in Ops; everything else comes from dropv.com.
    const { id, ...fields } = data;
    if (await Product.exists({ slug: data.slug })) {
      await Product.updateOne({ slug: data.slug }, { $set: fields }, { runValidators: true });
      continue;
    }
    const taken = await Product.exists({ id });
    const last = taken ? await Product.findOne().sort({ id: -1 }).select('id').lean() : null;
    await Product.create({ ...fields, id: taken ? (last?.id || 0) + 1 : id });
  }
  const stale = await Product.updateMany(
    { slug: { $nin: products.map((p) => p.slug) }, status: true },
    { $set: { status: false } }
  );
  console.log(`Products: ${products.map((p) => p.slug).join(', ')}${stale.modifiedCount ? ` (${stale.modifiedCount} other products hidden)` : ''}`);
}

async function seedPlans() {
  for (const data of WEBSITE_PLANS) {
    await Subscription.updateOne({ slug: data.slug }, { $set: data }, { upsert: true, runValidators: true });
  }
  console.log(`Plans: ${WEBSITE_PLANS.map((p) => p.slug).join(', ')}`);
}

async function seedLegal() {
  const meta = JSON.parse(fs.readFileSync(path.join(LEGAL_DIR, 'legal.json'), 'utf8')) as Record<
    string,
    { title: string; metaTitle: string; metaDescription: string }
  >;
  for (const page of LEGAL_PAGES) {
    const file = path.join(LEGAL_DIR, `${page.slug}.html`);
    const info = meta[page.slug];
    if (!info || !fs.existsSync(file)) throw new Error(`Missing legal page ${page.slug}`);
    await LegalPage.updateOne(
      { slug: page.slug },
      {
        $set: {
          slug: page.slug,
          title: info.title,
          content: fs.readFileSync(file, 'utf8'),
          status: true,
          seo: { metaTitle: info.metaTitle, metaDescription: info.metaDescription, ogType: 'website' },
        },
      },
      { upsert: true }
    );
  }
  console.log(`Legal: ${LEGAL_PAGES.length} pages`);
}

async function main() {
  if (process.env.NODE_ENV === 'production' && args.has('--reset') && !args.has('--force')) {
    throw new Error('Refusing --reset with NODE_ENV=production. Pass --force as well to override.');
  }
  await connectToDatabase();

  if (args.has('--reset')) {
    console.log('Backing up and emptying the database…');
    await backupAndReset();
  }

  const owner =
    (await User.findOne({ email: 'admin@dropv.com' }).select('_id')) ||
    (await User.findOne({ deletedAt: null }).sort({ createdAt: 1 }).select('_id'));
  if (!owner) throw new Error('No user found to own the uploaded files. Run `npm run seed` first.');

  const m = await seedMedia(owner._id as mongoose.Types.ObjectId);
  const products = websiteProducts(m);
  await seedCatalog(products);
  await seedProducts(products);
  await seedPlans();
  await ContactInfo.updateOne({ key: 'website' }, { $set: WEBSITE_CONTACT }, { upsert: true });
  console.log('Contact: website');
  await Home.updateOne({ key: 'website' }, { $set: websiteHome(m) }, { upsert: true });
  console.log('Home: website');
  await seedLegal();

  console.log('dropv.com content loaded. Set prices, deposits and promo codes in Ops.');
  await disconnectFromDatabase();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectFromDatabase().catch(() => undefined);
  process.exit(1);
});
