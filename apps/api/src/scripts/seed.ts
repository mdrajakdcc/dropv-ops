import fs from 'fs';
import path from 'path';
import '../config/env';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';
import { User } from '../modules/Users/user.model';
import { CatalogItem } from '../modules/Catalog/catalog.model';
import { Product, ProductModelOption } from '../modules/Products/product.model';
import { Lead } from '../modules/Leads/lead.model';
import { Customer } from '../modules/Customers/customer.model';
import {
  Job,
  StatusChangeRequest,
  Schedule,
} from '../modules/Jobs/job.model';
import { Checklist } from '../modules/Checklists/checklist.model';
import { Comment } from '../modules/Comments/comment.model';
import { Upload } from '../modules/Uploads/upload.model';
import { Ticket } from '../modules/Tickets/ticket.model';
import { Notification } from '../modules/Notifications/notification.model';
import { AuditLog } from '../modules/Audit/audit.model';
import { PerformanceTarget } from '../modules/Dashboard/target.model';
import { EmailLog } from '../modules/Email/email.model';
import { PublicToken } from '../modules/CustomerPortal/publicToken.model';
import { SalesTaxRate } from '../modules/Tax/salesTax';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_KEYS,
  ROLE_NAMES,
  type RoleKey,
} from '@dropv-ops/shared';

const DEMO_PASSWORD = 'Admin@12345';

type RalJsonEntry = { code: string; name: string; hex: string; rgb?: string };

const ralJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../data/ral-colors.json'), 'utf8')
) as Record<string, RalJsonEntry>;

const RAL_COLORS = Object.values(ralJson)
  .map((c) => ({
    code: c.code.startsWith('RAL') ? c.code : `RAL${c.code}`,
    name: c.name,
    hex: c.hex,
  }))
  .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

const BOX_TYPES = [
  // Placeholder USD list prices — set real prices in Products / Catalog
  { code: 'DROPV_LITE_ONE_WAY', name: 'dropV Lite One Way', meta: { price: 1499 } },
  { code: 'DROPV_LITE_TWO_WAY', name: 'dropV Lite Two Way', meta: { price: 1799 } },
  { code: 'DROPV_MAX', name: 'dropV Max', meta: { price: 2199 } },
];

// Demo products for the Products section (used by leads + manual orders). Placeholder USD prices.
const PRODUCTS = [
  {
    slug: 'dropv-lite',
    name: 'dropV Lite',
    model: 'DROPV_LITE',
    price: 1499,
    priceTwoWay: 1799,
    stock: 10,
    stockTwoWay: 10,
    description: 'Compact smart parcel box for homes. Available as one-way or two-way access.',
    tags: ['Smart lock', 'Weatherproof', 'App controlled'],
    comes: ['dropV Lite box', 'Mounting kit', 'Quick start guide'],
    specifications: [
      { key: 'Access', value: 'One-way / Two-way' },
      { key: 'Material', value: 'Powder-coated steel' },
      { key: 'Power', value: 'Mains with battery backup' },
    ],
  },
  {
    slug: 'dropv-max',
    name: 'dropV Max',
    model: 'DROPV_MAX',
    price: 2199,
    priceTwoWay: 2499,
    stock: 5,
    stockTwoWay: 5,
    description: 'Large-capacity smart parcel box for bigger deliveries and multi-occupant homes.',
    tags: ['Large capacity', 'Smart lock', 'App controlled'],
    comes: ['dropV Max box', 'Mounting kit', 'Quick start guide'],
    specifications: [
      { key: 'Access', value: 'One-way / Two-way' },
      { key: 'Material', value: 'Powder-coated steel' },
      { key: 'Power', value: 'Mains with battery backup' },
    ],
  },
];

async function seedProducts() {
  for (const p of PRODUCTS) {
    await ProductModelOption.updateOne({ name: p.model }, { $setOnInsert: { name: p.model } }, { upsert: true });
    if (await Product.exists({ slug: p.slug })) {
      console.log(`Product ${p.slug} already exists — left unchanged`);
      continue;
    }
    const last = await Product.findOne().sort({ id: -1 }).select('id').lean();
    await Product.create({ ...p, id: (last?.id || 0) + 1, status: true });
    console.log(`Created product ${p.slug}`);
  }
}

async function seed() {
  // This seed wipes jobs, leads, customers and logs. Never let it run against production by accident.
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed with NODE_ENV=production (it clears operational data). Pass --force to override.');
  }
  await connectToDatabase();

  for (const key of ROLE_KEYS) {
    await Role.findOneAndUpdate(
      { key },
      {
        key,
        name: ROLE_NAMES[key],
        permissions: DEFAULT_ROLE_PERMISSIONS[key],
        isSystem: true,
        isActive: true,
        description: `System role: ${ROLE_NAMES[key]}`,
      },
      { upsert: true, new: true }
    );
  }
  console.log(`Seeded ${ROLE_KEYS.length} roles`);

  const ralCodes = new Set(RAL_COLORS.map((c) => c.code));
  for (const c of RAL_COLORS) {
    await CatalogItem.findOneAndUpdate(
      { kind: 'ral_color', code: c.code },
      { kind: 'ral_color', ...c, isActive: true },
      { upsert: true }
    );
  }
  await CatalogItem.updateMany(
    { kind: 'ral_color', code: { $nin: [...ralCodes] } },
    { $set: { isActive: false } }
  );
  console.log(`Seeded ${RAL_COLORS.length} RAL colors from ral-colors.json`);

  for (const b of BOX_TYPES) {
    await CatalogItem.findOneAndUpdate(
      { kind: 'box_type', code: b.code },
      { kind: 'box_type', ...b, isActive: true },
      { upsert: true }
    );
  }
  console.log(`Seeded ${BOX_TYPES.length} box types`);

  await seedProducts();

  const rolesByKey = Object.fromEntries(
    await Promise.all(
      ROLE_KEYS.map(async (key) => {
        const role = await Role.findOne({ key });
        if (!role) throw new Error(`Role missing: ${key}`);
        return [key, role] as const;
      })
    )
  ) as Record<RoleKey, InstanceType<typeof Role>>;

  const userDefs: Array<{
    email: string;
    name: string;
    roleKey: RoleKey;
    phone?: string;
  }> = [
    { email: 'admin@dropv.com', name: 'dropV Admin', roleKey: 'admin', phone: '+12125550101' },
    { email: 'salesmgr@dropv.com', name: 'Sales Manager', roleKey: 'sales_manager', phone: '+12125550102' },
    { email: 'csr@dropv.com', name: 'CSR Agent', roleKey: 'csr', phone: '+12125550103' },
    { email: 'mechanical@dropv.com', name: 'Mechanical Technician', roleKey: 'mechanical_technician', phone: '+12125550104' },
    { email: 'hardware@dropv.com', name: 'Hardware Engineer', roleKey: 'hardware_engineer', phone: '+12125550105' },
    { email: 'software@dropv.com', name: 'Software Engineer', roleKey: 'software_engineer', phone: '+12125550106' },
    { email: 'delivery@dropv.com', name: 'Delivery Manager', roleKey: 'delivery_manager', phone: '+12125550107' },
    { email: 'driver@dropv.com', name: 'Delivery Driver', roleKey: 'driver', phone: '+12125550108' },
    { email: 'support@dropv.com', name: 'Support Agent', roleKey: 'support', phone: '+12125550109' },
    { email: 'viewer@dropv.com', name: 'Read-only Viewer', roleKey: 'viewer', phone: '+12125550110' },
  ];

  const usersByEmail: Record<string, InstanceType<typeof User>> = {};
  for (const u of userDefs) {
    const role = rolesByKey[u.roleKey]!;
    let user = await User.findOne({ email: u.email });
    if (!user) {
      user = await User.create({
        email: u.email,
        name: u.name,
        password: DEMO_PASSWORD,
        phone: u.phone,
        roleIds: [role._id],
        isActive: true,
      });
      console.log(`Created user ${u.email}`);
    } else {
      user.name = u.name;
      user.phone = u.phone;
      user.roleIds = [role._id];
      user.isActive = true;
      user.deletedAt = null;
      await user.save();
      console.log(`Updated user ${u.email}`);
    }
    usersByEmail[u.email] = user;
  }

  const admin = usersByEmail['admin@dropv.com']!;
  const salesMgr = usersByEmail['salesmgr@dropv.com']!;
  const deliveryMgr = usersByEmail['delivery@dropv.com']!;
  const reportsTo: Record<string, InstanceType<typeof User>> = {
    'csr@dropv.com': salesMgr,
    'viewer@dropv.com': salesMgr,
    'salesmgr@dropv.com': admin,
    'delivery@dropv.com': admin,
    'mechanical@dropv.com': deliveryMgr,
    'hardware@dropv.com': deliveryMgr,
    'software@dropv.com': deliveryMgr,
    'driver@dropv.com': deliveryMgr,
    'support@dropv.com': deliveryMgr,
  };
  for (const [email, user] of Object.entries(usersByEmail)) {
    user.managerId = (reportsTo[email]?._id as any) ?? null;
  }
  await Promise.all(Object.values(usersByEmail).map((user) => user.save()));
  console.log('Wired managerId tree');

  // Clear operational demo data so seed stays roles/users/catalog only
  console.log('Clearing operational collections…');
  await Promise.all([
    Lead.deleteMany({}),
    Customer.deleteMany({}),
    Job.deleteMany({}),
    StatusChangeRequest.deleteMany({}),
    EmailLog.deleteMany({}),
    PublicToken.deleteMany({}),
    Schedule.deleteMany({}),
    Checklist.deleteMany({}),
    Comment.deleteMany({}),
    Upload.deleteMany({}),
    Ticket.deleteMany({}),
    Notification.deleteMany({}),
    AuditLog.deleteMany({}),
    PerformanceTarget.deleteMany({}),
  ]);

  // Example sales tax rate so the tax line shows up in local testing (edit under Settings → Sales tax)
  await SalesTaxRate.updateOne({ state: 'NY' }, { $setOnInsert: { state: 'NY', rate: 8.875 } }, { upsert: true });

  console.log('Seed complete (roles, catalog, products, users).');
  console.log(`Login: admin@dropv.com / ${DEMO_PASSWORD}`);
  await disconnectFromDatabase();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
