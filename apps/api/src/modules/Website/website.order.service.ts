import {
  JOB_STATUSES,
  formatUsd,
  handoffWebsiteOrder,
  normalizeUsPhone,
  productLabelFromJob,
  timezoneForState,
} from '@dropv-ops/shared';
import type { PaymentType } from '@dropv-ops/shared';
import type { Request } from 'express';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';
import { writeAudit } from '../Audit/audit.service';
import { Customer } from '../Customers/customer.model';
import { Lead, type ILead } from '../Leads/lead.model';
import { Role } from '../Roles/role.model';
import { User } from '../Users/user.model';
import { Job, type IJob } from '../Jobs/job.model';
import {
  createJobWithNumber,
  defaultDeadlineDays,
  ensureChecklists,
} from '../Jobs/job.rules';
import { handoffAfterPayment, notifyCsrsAndAdmins } from '../Jobs/jobHandoff.service';
import { Product, type IProduct } from '../Products/product.model';
import { Accessory } from '../Accessories/accessory.model';
import { Comment } from '../Comments/comment.model';
import { Checklist } from '../Checklists/checklist.model';
import {
  applyStripePaid,
  getStripeCheckoutSession,
  isStripeCheckoutPaid,
  stripePaymentIntentId,
} from '../Integrations/stripePayment.service';
import type { CreateWebsiteOrderInput } from './website.order.validator';
import { slugFromLineId } from './website.order.validator';
import { sendWebsiteOrderInvoice } from './website.invoice.service';
import { recomputeJobTotals, taxRateForState } from '../Tax/salesTax';
import { sendCustomerEmail } from '../Email/email.service';
import { activePromoProductsQuery, normalizePromoCode, promoUnitDiscount } from './website.promo';
import {
  INSTALLATION_TYPE_LABELS,
  isInsertInstallation,
  normalizeInstallationType,
  type ProductInstallationType,
} from '../Products/installationType';
import ralColorsJson from '../../data/ral-colors.json';

const DEFAULT_RAL = 'RAL9005';
const DEFAULT_CUSTOM_COLOR_FEE = 600;
const CUSTOM_COLOR_KEY = '__custom__';

type RalJsonEntry = { code: string; name: string; hex: string };
const RAL_ENTRIES = Object.values(ralColorsJson as Record<string, RalJsonEntry>);

type OrderItemKind = 'product' | 'accessory' | 'civil_work' | 'custom_color';
type InstallationType = ProductInstallationType;
type CivilWorkChoice = 'own' | 'company_team';

type ResolvedLine = {
  kind: OrderItemKind;
  slug: string;
  name: string;
  qty: number;
  listPrice: number;
  unitPrice: number;
  customColorPrice: number;
  lineTotal: number;
  boxTypeCode?: string;
  boxColorRal?: string;
  doorColorRal?: string;
  paintType?: string;
  accessType?: 'oneWay' | 'twoWay';
  customColor?: boolean;
  installationType?: InstallationType;
};

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function stripeCentsToAmount(amountTotal?: number | null) {
  if (amountTotal == null || !Number.isFinite(amountTotal)) return 0;
  return roundMoney(amountTotal / 100);
}

function positiveMoney(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? roundMoney(amount) : 0;
}

function shipmentFeeFromStripe(session: {
  shipping_cost?: { amount_total?: number | null } | null;
  total_details?: { amount_shipping?: number | null } | null;
}) {
  const cents = session.shipping_cost?.amount_total ?? session.total_details?.amount_shipping;
  return stripeCentsToAmount(cents);
}

/** "RAL 2009 — Traffic orange" → RAL2009 */
function normalizeRalCode(raw?: string): string | undefined {
  if (!raw) return undefined;
  const match = String(raw).match(/RAL\s*[-_]?\s*(\d{4})/i);
  if (!match) return undefined;
  return `RAL${match[1]}`;
}

function colorNeedle(value?: string) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function ralFromHint(hint?: string): string | undefined {
  const fromCode = normalizeRalCode(hint);
  if (fromCode) return fromCode;
  const needle = colorNeedle(hint);
  if (!needle) return undefined;
  const match = RAL_ENTRIES.find(
    (row) =>
      colorNeedle(row.name) === needle ||
      colorNeedle(row.code) === needle ||
      colorNeedle(row.hex) === needle
  );
  if (!match) return undefined;
  return match.code.startsWith('RAL') ? match.code : `RAL${match.code}`;
}

function isCustomColorKey(value?: string) {
  const key = String(value || '').trim();
  const needle = colorNeedle(key);
  return key === CUSTOM_COLOR_KEY || needle === 'custom' || needle === 'customcolor';
}

function lineColorKey(row?: {
  colorKey?: string;
  type?: string;
  kind?: string;
  metadata?: { color?: string; colorKey?: string };
}) {
  return String(
    row?.colorKey || row?.metadata?.colorKey || row?.metadata?.color || ''
  ).trim();
}

function ralFromProductColor(
  product: IProduct,
  colorKey?: string,
  colorLabel?: string
): string | undefined {
  const needle = colorNeedle(colorKey || colorLabel);
  const swatch = (product.colorImages || []).find(
    (row) =>
      colorNeedle(row.key) === needle ||
      colorNeedle(row.name) === needle ||
      colorNeedle(row.color) === needle
  );
  return (
    ralFromHint(swatch?.color) ||
    ralFromHint(swatch?.name) ||
    ralFromHint(swatch?.key) ||
    ralFromHint(colorLabel) ||
    ralFromHint(colorKey)
  );
}

export type WebsiteProductGroupDraft = {
  slug?: string;
  name?: string;
  qty?: number;
  quantity?: number;
  accessType?: 'oneWay' | 'twoWay';
  boxTypeCode?: string;
  boxColorRal?: string;
  doorColorRal?: string;
  bodyRal?: string;
  doorsRal?: string;
  paintType?: string;
  customColor?: boolean;
  colorKey?: string;
  installationType?: InstallationType;
  installType?: string;
  price?: number;
  unitPrice?: number;
  amount?: number;
  customColorPrice?: number;
  civilWorkPrice?: number;
  configuration?: CreateWebsiteOrderInput['configuration'];
  accessories?: CreateWebsiteOrderInput['accessories'];
  civilWork?: CivilWorkChoice;
  items?: CreateWebsiteOrderInput['items'];
  notes?: string;
  productGroupIndex?: number;
};

export type WebsiteOrderDraft = {
  customer?: {
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    companyName?: string;
    addressLine2?: string;
    state?: string;
    zip?: string;
    city?: string;
    addressLine?: string;
    address?: string;
    mapsUrl?: string;
    mapsPin?: { lat?: number; lng?: number; url?: string };
  };
  items?: CreateWebsiteOrderInput['items'];
  products?: WebsiteProductGroupDraft[];
  payment?: CreateWebsiteOrderInput['payment'];
  stripeCheckoutSessionId?: string;
  notes?: string;
  installationType?: InstallationType;
  accessType?: 'oneWay' | 'twoWay';
  paintType?: string;
  customColor?: boolean;
  civilWork?: CivilWorkChoice;
  customColorPrice?: number;
  civilWorkPrice?: number;
  shipmentFee?: number;
  configuration?: CreateWebsiteOrderInput['configuration'];
  fallbackProductName?: string;
  promoCode?: string;
};

function customerName(customer?: WebsiteOrderDraft['customer']): string {
  if (!customer) return '';
  const fromParts = [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim();
  return (customer.name || fromParts || customer.email || '').trim();
}

function customerAddress(customer?: WebsiteOrderDraft['customer']): string {
  return (customer?.addressLine || customer?.address || '').trim();
}

function websiteMapsPin(customer?: WebsiteOrderDraft['customer']) {
  const url = customer?.mapsUrl || customer?.mapsPin?.url;
  if (url || customer?.mapsPin?.lat != null) {
    return {
      lat: customer.mapsPin?.lat,
      lng: customer.mapsPin?.lng,
      url,
    };
  }
  return undefined;
}

function stripeCustomerAddress(session: {
  collected_information?: {
    shipping_details?: {
      address?: {
        line1?: string | null;
        line2?: string | null;
        city?: string | null;
        state?: string | null;
        postal_code?: string | null;
      } | null;
    } | null;
  } | null;
  customer_details?: {
    address?: {
      line1?: string | null;
      line2?: string | null;
      city?: string | null;
      state?: string | null;
      postal_code?: string | null;
    } | null;
  } | null;
}) {
  const addr =
    session.collected_information?.shipping_details?.address || session.customer_details?.address;
  if (!addr) return '';
  return [addr.line1, addr.line2, addr.city, addr.state, addr.postal_code]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

async function defaultWebsiteOwnerId(): Promise<string> {
  const envEmail = (
    process.env.WEBSITE_DEFAULT_OWNER_EMAIL || ''
  )
    .trim()
    .toLowerCase();
  if (envEmail) {
    const user = await User.findOne({
      email: envEmail,
      deletedAt: null,
      isActive: true,
    }).select('_id');
    if (user) return user._id.toString();
  }

  for (const key of ['sales_manager', 'csr', 'admin'] as const) {
    const role = await Role.findOne({ key }).select('_id');
    if (!role) continue;
    const user = await User.findOne({
      roleIds: role._id,
      deletedAt: null,
      isActive: true,
    }).select('_id');
    if (user) return user._id.toString();
  }

  throw new HttpException(
    503,
    'website_owner_missing',
    'No Ops user available to own website orders (set WEBSITE_DEFAULT_OWNER_EMAIL)'
  );
}

function stageDeadlines(): Record<string, Date> {
  const deadlines: Record<string, Date> = {};
  const now = Date.now();
  for (const status of JOB_STATUSES) {
    const days = defaultDeadlineDays(status);
    if (days > 0) deadlines[status] = new Date(now + days * 86400000);
  }
  return deadlines;
}

function productListPrice(
  product: IProduct,
  accessType?: 'oneWay' | 'twoWay',
  customColor?: boolean
) {
  const twoWay = accessType === 'twoWay';
  const base = twoWay ? product.priceTwoWay || product.price || 0 : product.price || 0;
  const extra = customColor
    ? twoWay
      ? product.customColorPriceTwoWay || product.customColorPrice || 0
      : product.customColorPrice || 0
    : 0;
  return roundMoney((Number(base) || 0) + (Number(extra) || 0));
}

function productCustomColorPrice(
  product: IProduct,
  accessType?: 'oneWay' | 'twoWay',
  customColor?: boolean
) {
  if (!customColor) return 0;
  const twoWay = accessType === 'twoWay';
  return roundMoney(
    Number(
      twoWay
        ? product.customColorPriceTwoWay || product.customColorPrice || 0
        : product.customColorPrice || 0
    ) || 0
  );
}

function productUnitPrice(
  product: IProduct,
  accessType?: 'oneWay' | 'twoWay',
  customColor?: boolean
) {
  const twoWay = accessType === 'twoWay';
  const base = twoWay
    ? product.discountPriceTwoWay > 0
      ? product.discountPriceTwoWay
      : product.priceTwoWay || product.price || 0
    : product.discountPrice > 0
      ? product.discountPrice
      : product.price || 0;
  const extra = customColor
    ? twoWay
      ? product.customColorPriceTwoWay || product.customColorPrice || 0
      : product.customColorPrice || 0
    : 0;
  return roundMoney((Number(base) || 0) + (Number(extra) || 0));
}

/**
 * USD the promo code took off this group, across every product the code is set on:
 * the % / USD off each matching product line's catalog price.
 * The order was already paid, so this never rejects; it only decides what to record.
 * The charged amount still comes from the website; this records what the code was worth.
 */
function groupPromoDiscount(lines: ResolvedLine[], promoProducts: IProduct[]) {
  const productLines = (promo: IProduct) =>
    lines.filter((line) => line.kind === 'product' && line.slug === promo.slug);

  const priceDiscount = promoProducts
    .reduce(
      (sum, promo) =>
        sum +
        productLines(promo).reduce(
          (lineSum, line) =>
            lineSum +
            line.qty *
              promoUnitDiscount(productUnitPrice(promo, line.accessType, false), {
                type: promo.promoType,
                value: promo.promoValue,
              }),
          0
        ),
      0
    );

  // Free-installation promo waives the insert civil work fee for its product's group
  const freeInstallation = promoProducts.some(
    (promo) =>
      promo.promoFreeInstallation &&
      productLines(promo).some((line) => isInsertInstallation(line.installationType))
  );
  const civilDiscount = freeInstallation
    ? lines
        .filter((line) => line.kind === 'civil_work')
        .reduce((sum, line) => sum + line.lineTotal, 0)
    : 0;

  return roundMoney(priceDiscount + civilDiscount);
}

function accessoryUnitPrice(price: number, discountPrice?: number) {
  if (Number.isFinite(discountPrice) && (discountPrice || 0) > 0) return discountPrice || 0;
  return price || 0;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function matchCatalogProduct(hint?: string): Promise<IProduct | null> {
  const raw = String(hint || '').trim();
  if (!raw || /^dropv order$/i.test(raw)) return null;
  const slugGuess = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return Product.findOne({
    status: true,
    $or: [
      { slug: slugGuess },
      { slug: raw.toLowerCase() },
      { model: new RegExp(`^${escapeRegex(raw)}$`, 'i') },
      { name: new RegExp(escapeRegex(raw), 'i') },
    ],
  });
}

async function findWebsiteProduct(slug?: string, name?: string): Promise<IProduct | null> {
  const slugNorm = String(slug || '').trim();
  const nameNorm = String(name || '').trim();
  if (slugNorm) {
    const exact = await Product.findOne({ slug: slugNorm });
    if (exact) return exact;
  }
  if (nameNorm) {
    const byName = await Product.findOne({ name: new RegExp(`^${escapeRegex(nameNorm)}$`, 'i') });
    if (byName) return byName;
  }
  return matchCatalogProduct(slugNorm || nameNorm);
}

function resolveProductColors(opts: {
  row: {
    boxColorRal?: string;
    doorColorRal?: string;
    bodyRal?: string;
    doorsRal?: string;
    colorKey?: string;
    metadata?: { color?: string; colorKey?: string; bodyRal?: string; doorsRal?: string };
  };
  product?: IProduct | null;
  input: WebsiteOrderDraft;
  customColor: boolean;
}) {
  const configuration = opts.input.configuration;
  const colorKey = lineColorKey(opts.row) || String(configuration?.colorKey || '').trim();
  const fromBody = normalizeRalCode(
    opts.row.boxColorRal || opts.row.bodyRal || opts.row.metadata?.bodyRal || configuration?.bodyRal
  );
  const fromDoors = normalizeRalCode(
    opts.row.doorColorRal || opts.row.doorsRal || opts.row.metadata?.doorsRal || configuration?.doorsRal
  );
  if (opts.customColor) {
    const boxColorRal = fromBody || DEFAULT_RAL;
    return { boxColorRal, doorColorRal: fromDoors || boxColorRal };
  }
  const fromSwatch = opts.product
    ? ralFromProductColor(opts.product, colorKey, configuration?.colorLabel)
    : ralFromHint(colorKey) || ralFromHint(configuration?.colorLabel);
  const boxColorRal = fromBody || fromSwatch || DEFAULT_RAL;
  return { boxColorRal, doorColorRal: fromDoors || boxColorRal };
}

function itemPrice(row: { price?: number; unitPrice?: number; amount?: number }) {
  const value = Number(row.unitPrice ?? row.price ?? row.amount);
  return Number.isFinite(value) && value >= 0 ? roundMoney(value) : undefined;
}

function lineKind(row: {
  kind?: string;
  type?: string;
  id?: string;
  slug?: string;
  name?: string;
  label?: string;
}): OrderItemKind {
  const explicit = row.kind || row.type;
  if (explicit === 'civil_work' || explicit === 'accessory' || explicit === 'custom_color' || explicit === 'product') {
    return explicit;
  }
  if (isCustomColorKey(row.type) || isCustomColorKey(row.kind)) return 'custom_color';
  const id = String(row.id || '').toLowerCase();
  if (id.startsWith('civil')) return 'civil_work';
  if (id.startsWith('accessory')) return 'accessory';
  if (id.startsWith('custom')) return 'custom_color';
  if (isCivilWorkItem(row)) return 'civil_work';
  return 'product';
}

function lineSlug(row: {
  slug?: string;
  id?: string;
  metadata?: { slug?: string };
  name?: string;
  label?: string;
}) {
  return String(row.slug || row.metadata?.slug || slugFromLineId(row.id) || '').trim();
}

function lineName(row: { name?: string; label?: string; slug?: string }) {
  return String(row.name || row.label || row.slug || '').trim();
}

function lineQty(row: { qty?: number; quantity?: number }) {
  return Math.max(1, Math.round(row.qty || row.quantity || 1));
}

function isCivilWorkItem(row: {
  kind?: string;
  type?: string;
  slug?: string;
  name?: string;
  label?: string;
  id?: string;
}) {
  if (row.kind === 'civil_work' || row.type === 'civil_work') return true;
  const slug = String(row.slug || row.id || '').toLowerCase();
  const name = String(row.name || row.label || '').toLowerCase();
  return /civil[-_\s]?work/.test(slug) || /civil\s*work/.test(name);
}

function accessoryLine(
  item: { slug: string; name: string; price?: number; discountPrice?: number },
  qty: number,
  requestedPrice?: number
): ResolvedLine {
  const catalogUnit = accessoryUnitPrice(item.price || 0, item.discountPrice);
  const unitPrice = requestedPrice ?? catalogUnit;
  const listPrice = item.price || unitPrice;
  return {
    kind: 'accessory',
    slug: item.slug,
    name: item.name,
    qty,
    listPrice: roundMoney(listPrice),
    unitPrice,
    customColorPrice: 0,
    lineTotal: roundMoney(unitPrice * qty),
  };
}

function civilWorkLine(opts: {
  slug?: string;
  name?: string;
  qty: number;
  unitPrice: number;
  installationType?: InstallationType;
}): ResolvedLine {
  const unitPrice = roundMoney(opts.unitPrice);
  return {
    kind: 'civil_work',
    slug: opts.slug || 'civil-work',
    name: opts.name || 'Civil Work (dropV team)',
    qty: opts.qty,
    listPrice: unitPrice,
    unitPrice,
    customColorPrice: 0,
    lineTotal: roundMoney(unitPrice * opts.qty),
    installationType: opts.installationType,
  };
}

function isCustomColorSelection(input: WebsiteOrderDraft, row?: { customColor?: boolean; colorKey?: string; type?: string; kind?: string; metadata?: { customColor?: boolean; color?: string; colorKey?: string } }) {
  return Boolean(
    input.customColor ||
      input.configuration?.customColor ||
      row?.customColor ||
      row?.metadata?.customColor ||
      isCustomColorKey(input.configuration?.colorKey) ||
      isCustomColorKey(row?.colorKey) ||
      isCustomColorKey(row?.metadata?.colorKey) ||
      isCustomColorKey(row?.kind) ||
      isCustomColorKey(row?.type)
  );
}

function resolveAccessType(opts: {
  row?: { accessType?: 'oneWay' | 'twoWay'; metadata?: { accessType?: 'oneWay' | 'twoWay' } };
  input: WebsiteOrderDraft;
  installationType?: InstallationType;
  product?: { showOneWay?: boolean; showTwoWay?: boolean };
}): 'oneWay' | 'twoWay' {
  return (
    opts.row?.accessType ||
    opts.row?.metadata?.accessType ||
    opts.input.accessType ||
    opts.input.configuration?.accessType ||
    (opts.installationType === 'wall_insert' ? 'twoWay' : undefined) ||
    (opts.product?.showTwoWay !== false && opts.product?.showOneWay === false ? 'twoWay' : 'oneWay')
  );
}

async function resolveItems(input: WebsiteOrderDraft): Promise<ResolvedLine[]> {
  const lines: ResolvedLine[] = [];
  const configuration = input.configuration;
  const installationType =
    input.installationType ||
    configuration?.installationType ||
    normalizeInstallationType(configuration?.installType);
  const paintType = input.paintType || configuration?.paintType || 'matt';
  const productRow = (input.items || []).find((row) => lineKind(row) === 'product') as
    | { customColorPrice?: number; civilWorkPrice?: number; price?: number; unitPrice?: number }
    | undefined;
  const groupCustomColorPrice =
    input.customColorPrice ??
    (productRow?.customColorPrice != null && Number.isFinite(productRow.customColorPrice)
      ? productRow.customColorPrice
      : undefined);
  const civilWorkRaw = Number(input.civilWorkPrice ?? productRow?.civilWorkPrice);
  const groupCivilWorkPrice =
    Number.isFinite(civilWorkRaw) && civilWorkRaw > 0 ? roundMoney(civilWorkRaw) : undefined;
  const civilWork = input.civilWork || configuration?.civilWork;

  for (const row of input.items || []) {
    const kind = lineKind(row);
    const qty = lineQty(row);
    const slug = lineSlug(row);
    const name = lineName(row);

    if (kind === 'civil_work') {
      const unitPrice = itemPrice(row) || groupCivilWorkPrice || 0;
      lines.push(civilWorkLine({ slug, name, qty, unitPrice, installationType }));
      continue;
    }

    if (kind === 'custom_color') {
      const unitPrice = itemPrice(row) || groupCustomColorPrice || DEFAULT_CUSTOM_COLOR_FEE;
      lines.push({
        kind: 'custom_color',
        slug: slug || 'custom-color',
        name: name || 'Custom Color',
        qty,
        listPrice: unitPrice,
        unitPrice,
        customColorPrice: unitPrice,
        lineTotal: roundMoney(unitPrice * qty),
        paintType: row.paintType || paintType,
        customColor: true,
        installationType,
        accessType: resolveAccessType({ row, input, installationType }),
      });
      continue;
    }

    if (kind === 'accessory') {
      const item =
        (slug && (await Accessory.findOne({ slug, status: true }))) ||
        (name &&
          (await Accessory.findOne({
            status: true,
            name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
          })));
      if (item) {
        lines.push(accessoryLine(item, qty, itemPrice(row)));
        continue;
      }
      const unitPrice = itemPrice(row);
      if (unitPrice == null || !slug) {
        throw new HttpException(404, 'not_found', `Accessory not found: ${slug || name || 'unknown'}`);
      }
      lines.push({
        kind: 'accessory',
        slug,
        name: name || slug,
        qty,
        listPrice: unitPrice,
        unitPrice,
        customColorPrice: 0,
        lineTotal: roundMoney(unitPrice * qty),
      });
      continue;
    }

    const productSlug = slug || String((input as { productSlug?: string }).productSlug || '').trim();
    const item = await findWebsiteProduct(productSlug, name);
    const explicitProduct =
      kind === 'product' || String(row.id || '').toLowerCase().startsWith('product-');
    if (item || explicitProduct) {
      const lineInstall =
        row.installationType ||
        installationType ||
        (isInsertInstallation(normalizeInstallationType(row.installType || row.metadata?.installType))
          ? normalizeInstallationType(row.installType || row.metadata?.installType)
          : undefined);
      const accessType = resolveAccessType({
        row,
        input,
        installationType: lineInstall,
        product: item || undefined,
      });
      const customColor = isCustomColorSelection(input, row);
      const catalogUnit = item ? productUnitPrice(item, accessType, false) : undefined;
      const unitPrice = itemPrice(row) ?? catalogUnit;
      if (unitPrice == null) {
        throw new HttpException(404, 'not_found', `Product not found: ${productSlug || name || 'unknown'}`);
      }
      const listPrice = item ? productListPrice(item, accessType, false) : unitPrice;
      const customColorPrice = item
        ? productCustomColorPrice(item, accessType, true) || DEFAULT_CUSTOM_COLOR_FEE
        : DEFAULT_CUSTOM_COLOR_FEE;
      const { boxColorRal, doorColorRal } = resolveProductColors({
        row,
        product: item,
        input,
        customColor,
      });
      lines.push({
        kind: 'product',
        slug: item?.slug || productSlug || slug || 'product',
        name: item?.name || name || productSlug || 'Product',
        qty,
        listPrice,
        unitPrice,
        customColorPrice,
        lineTotal: roundMoney(unitPrice * qty),
        boxTypeCode: row.boxTypeCode?.trim() || item?.model || item?.slug || productSlug,
        boxColorRal,
        doorColorRal,
        paintType: row.paintType || paintType,
        accessType,
        customColor,
        installationType: lineInstall,
      });
      continue;
    }

    const accessory =
      (slug && (await Accessory.findOne({ slug, status: true }))) ||
      (name &&
        (await Accessory.findOne({
          status: true,
          name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
        })));
    if (accessory) {
      lines.push(accessoryLine(accessory, qty, itemPrice(row)));
      continue;
    }

    throw new HttpException(404, 'not_found', `Product not found: ${productSlug || name || 'unknown'}`);
  }

  const resolvedInstall =
    installationType || lines.find((line) => line.kind === 'product')?.installationType;
  if (resolvedInstall && isInsertInstallation(resolvedInstall)) {
    for (const line of lines) {
      if (line.kind === 'product' && !line.installationType) line.installationType = resolvedInstall;
    }
  }
  const hasProductLine = lines.some((line) => line.kind === 'product');
  // civilWorkPrice sent on the product/order (no separate civil work line): add it as its own line
  if (
    hasProductLine &&
    groupCivilWorkPrice &&
    civilWork !== 'own' &&
    !lines.some((line) => line.kind === 'civil_work')
  ) {
    lines.push(
      civilWorkLine({
        qty: 1,
        unitPrice: groupCivilWorkPrice,
        installationType: resolvedInstall,
      })
    );
  }
  for (const line of lines) {
    if (line.kind === 'civil_work' && !(line.unitPrice > 0) && groupCivilWorkPrice) {
      line.unitPrice = groupCivilWorkPrice;
      line.listPrice = groupCivilWorkPrice;
      line.lineTotal = roundMoney(groupCivilWorkPrice * line.qty);
    }
    if (line.kind === 'civil_work' && !line.installationType) line.installationType = resolvedInstall;
  }
  if (
    hasProductLine &&
    (lines.some((line) => line.kind === 'custom_color' || line.customColor) || isCustomColorSelection(input))
  ) {
    const product = lines.find((line) => line.kind === 'product');
    const requestedColorFee =
      groupCustomColorPrice != null && Number.isFinite(groupCustomColorPrice)
        ? groupCustomColorPrice
        : undefined;
    const fee =
      requestedColorFee ??
      (product?.customColorPrice && product.customColorPrice > 0
        ? product.customColorPrice
        : DEFAULT_CUSTOM_COLOR_FEE);
    if (!lines.some((line) => line.kind === 'custom_color')) {
      lines.push({
        kind: 'custom_color',
        slug: 'custom-color',
        name: 'Custom Color',
        qty: 1,
        listPrice: fee,
        unitPrice: fee,
        customColorPrice: fee,
        lineTotal: fee,
        paintType,
        customColor: true,
        accessType: product?.accessType,
        installationType: product?.installationType || installationType,
      });
    } else {
      for (const line of lines) {
        if (line.kind === 'custom_color' && !(line.unitPrice > 0)) {
          line.unitPrice = fee;
          line.listPrice = fee;
          line.customColorPrice = fee;
          line.lineTotal = roundMoney(fee * line.qty);
        }
      }
    }
    for (const line of lines) {
      if (line.kind === 'product') {
        line.customColor = true;
        if (!line.paintType) line.paintType = paintType;
      }
    }
  }
  return lines;
}

function lineSummary(lines: ResolvedLine[]): string {
  return lines
    .map((line) => {
      const qty = line.qty !== 1 ? `${line.qty}× ` : '';
      const label =
        line.kind === 'accessory'
          ? `Accessory: ${line.name}`
          : line.kind === 'civil_work'
            ? `Civil work: ${line.name}`
            : line.kind === 'custom_color'
              ? `Custom color: ${line.name}`
              : line.name;
      const variant = [
        line.accessType === 'twoWay' ? 'two-way' : line.accessType === 'oneWay' ? 'one-way' : '',
        line.installationType ? INSTALLATION_TYPE_LABELS[line.installationType] || '' : '',
        line.customColor ? 'custom color' : '',
        line.boxColorRal && line.doorColorRal
          ? `${line.boxColorRal} / ${line.doorColorRal}`
          : '',
        line.paintType || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `${qty}${label}${variant ? ` (${variant})` : ''} — ${formatUsd(line.lineTotal)}`;
    })
    .join('\n');
}

async function decrementCatalogStock(lines: ResolvedLine[]) {
  for (const line of lines) {
    if (!line.slug || line.slug === 'website-order') continue;
    const qty = Math.max(1, Math.round(line.qty || 1));
    if (line.kind === 'civil_work' || line.kind === 'custom_color') continue;
    if (line.kind === 'accessory') {
      await Accessory.updateOne({ slug: line.slug }, [
        {
          $set: {
            stock: { $max: [0, { $subtract: [{ $ifNull: ['$stock', 0] }, qty] }] },
          },
        },
      ]);
      continue;
    }
    const field = line.accessType === 'twoWay' ? 'stockTwoWay' : 'stock';
    await Product.updateOne({ slug: line.slug }, [
      {
        $set: {
          [field]: { $max: [0, { $subtract: [{ $ifNull: [`$${field}`, 0] }, qty] }] },
        },
      },
    ]);
  }
}

export type PublicOrderItem = ReturnType<typeof toPublicItems>[number];

function toPublicItems(lines: ResolvedLine[]) {
  return lines.map((line) => ({
    kind: line.kind,
    slug: line.slug,
    name: line.name,
    qty: line.qty,
    listPrice: line.listPrice,
    unitPrice: line.unitPrice,
    customColorPrice: line.customColorPrice,
    lineTotal: line.lineTotal,
    accessType: line.accessType,
    boxTypeCode: line.boxTypeCode,
    boxColorRal: line.boxColorRal,
    doorColorRal: line.doorColorRal,
    paintType: line.paintType,
    customColor: Boolean(line.customColor),
    installationType: line.installationType,
  }));
}

function primaryProduct(lines: ResolvedLine[]): ResolvedLine | undefined {
  return lines.find((line) => line.kind === 'product');
}

function itemGroupIndex(row?: { productGroupIndex?: number }) {
  if (row?.productGroupIndex == null) return undefined;
  const value = Number(row.productGroupIndex);
  return Number.isFinite(value) ? value : undefined;
}

function productGroupItems(product: WebsiteProductGroupDraft): NonNullable<WebsiteOrderDraft['items']> {
  const items: NonNullable<WebsiteOrderDraft['items']> = [
    {
      kind: 'product',
      slug: product.slug,
      name: product.name,
      qty: product.qty || product.quantity || 1,
      accessType: product.accessType,
      boxTypeCode: product.boxTypeCode,
      boxColorRal: product.boxColorRal || product.bodyRal,
      doorColorRal: product.doorColorRal || product.doorsRal,
      bodyRal: product.bodyRal || product.boxColorRal,
      doorsRal: product.doorsRal || product.doorColorRal,
      paintType: product.paintType,
      customColor: product.customColor,
      colorKey: product.colorKey,
      installationType: product.installationType,
      installType: product.installType,
      price: product.price,
      unitPrice: product.unitPrice,
      amount: product.amount,
      customColorPrice: product.customColorPrice,
      civilWorkPrice: product.civilWorkPrice,
    },
    ...(product.items || []),
  ];
  for (const accessory of product.accessories || []) {
    if (!accessory?.slug) continue;
    items.push({
      kind: 'accessory',
      slug: accessory.slug,
      name: accessory.name,
      qty: accessory.qty || accessory.quantity || 1,
      price: accessory.price,
      unitPrice: accessory.unitPrice ?? accessory.price,
      amount: accessory.amount,
    });
  }
  return items;
}

function toProductGroupDrafts(input: WebsiteOrderDraft): WebsiteOrderDraft[] {
  const shared = {
    customer: input.customer,
    payment: input.payment,
    stripeCheckoutSessionId: input.stripeCheckoutSessionId,
    fallbackProductName: input.fallbackProductName,
    notes: input.notes,
  };

  if (input.products?.length) {
    const groups: WebsiteOrderDraft[] = input.products.map((product, index) => {
      const fromItems = (input.items || []).filter((row) => itemGroupIndex(row) === index);
      return {
        ...shared,
        items: fromItems.length ? fromItems : productGroupItems(product),
        notes: [input.notes, product.notes].filter(Boolean).join('\n') || undefined,
        installationType:
          product.installationType || product.configuration?.installationType || undefined,
        accessType: product.accessType || product.configuration?.accessType || undefined,
        paintType: product.paintType || product.configuration?.paintType || undefined,
        customColor: product.customColor ?? product.configuration?.customColor,
        civilWork:
          product.civilWork || product.configuration?.civilWork || input.civilWork || undefined,
        customColorPrice: product.customColorPrice,
        // An order-level civilWorkPrice belongs to the product when there is only one
        civilWorkPrice:
          product.civilWorkPrice ??
          (input.products?.length === 1 ? input.civilWorkPrice : undefined),
        configuration: {
          ...(product.configuration || {}),
          ...(product.bodyRal || product.boxColorRal
            ? { bodyRal: product.bodyRal || product.boxColorRal }
            : {}),
          ...(product.doorsRal || product.doorColorRal
            ? { doorsRal: product.doorsRal || product.doorColorRal }
            : {}),
          ...(product.paintType ? { paintType: product.paintType } : {}),
        },
      };
    });
    const productIndexes = new Set(input.products.map((_, index) => index));
    const standalone = (input.items || []).filter((row) => {
      const index = itemGroupIndex(row);
      if (index != null) return !productIndexes.has(index) && lineKind(row) === 'accessory';
      return lineKind(row) === 'accessory';
    });
    if (standalone.length) {
      groups.push({
        ...shared,
        items: standalone,
      });
    }
    return groups;
  }

  const rows = input.items || [];
  const buckets = new Map<number, NonNullable<WebsiteOrderDraft['items']>>();
  let current = -1;
  for (const row of rows) {
    const indexed = itemGroupIndex(row);
    if (indexed != null) {
      current = indexed;
    } else if (lineKind(row) === 'product') {
      current += 1;
    } else if (current < 0) {
      current = 0;
    }
    const list = buckets.get(current) || [];
    list.push(row);
    buckets.set(current, list);
  }

  const indexes = [...buckets.keys()].sort((a, b) => a - b);
  const productIndexes = indexes.filter((index) =>
    (buckets.get(index) || []).some((row) => lineKind(row) === 'product')
  );
  const use = productIndexes.length ? productIndexes : indexes;
  if (use.length <= 1) return [input];

  return use.map((index) => ({
    customer: input.customer,
    payment: input.payment,
    stripeCheckoutSessionId: input.stripeCheckoutSessionId,
    fallbackProductName: input.fallbackProductName,
    notes: input.notes,
    items: buckets.get(index) || [],
  }));
}

function allocateAmounts(weights: number[], total: number): number[] {
  if (!weights.length) return [];
  if (!(total > 0)) return weights.map(() => 0);
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  if (!(weightSum > 0)) {
    const even = roundMoney(total / weights.length);
    const parts = weights.map((_, index) => (index === weights.length - 1 ? 0 : even));
    parts[parts.length - 1] = roundMoney(total - parts.reduce((sum, value) => sum + value, 0));
    return parts;
  }
  const parts = weights.map((weight, index) =>
    index === weights.length - 1 ? 0 : roundMoney((total * weight) / weightSum)
  );
  parts[parts.length - 1] = roundMoney(total - parts.reduce((sum, value) => sum + value, 0));
  return parts;
}

async function findExistingJobs(opts: {
  sessionId: string;
  paymentIntentId?: string;
}): Promise<IJob[]> {
  const seen = new Set<string>();
  const jobs: IJob[] = [];
  const addAll = (rows: IJob[]) => {
    for (const job of rows) {
      const id = job._id.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      jobs.push(job);
    }
  };
  if (opts.sessionId) {
    addAll(await Job.find({ stripeCheckoutSessionId: opts.sessionId }).sort({ createdAt: 1 }));
  }
  if (opts.paymentIntentId) {
    addAll(await Job.find({ stripePaymentIntentId: opts.paymentIntentId }).sort({ createdAt: 1 }));
  }
  return jobs;
}

export type CheckoutSettlement = {
  provider: 'stripe';
  referenceId: string;
  chargedAmount: number;
  currency: string;
  paid: boolean;
  providerShipmentFee: number;
  paymentIntentId?: string;
  stripeSession?: Awaited<ReturnType<typeof getStripeCheckoutSession>>;
};

type ResolvedProductGroup = {
  draft: WebsiteOrderDraft;
  lines: ResolvedLine[];
  items: PublicOrderItem[];
  catalogTotal: number;
};

async function fallbackProductLines(
  body: WebsiteOrderDraft,
  session: {
    line_items?: { data?: Array<{ description?: string | null }> } | null;
    metadata?: { productSlug?: string; accessType?: string } | null;
  },
  chargedAmount: number
): Promise<ResolvedLine[]> {
  const hint =
    body.fallbackProductName ||
    session.line_items?.data?.[0]?.description ||
    session.metadata?.productSlug;
  const accessType = session.metadata?.accessType === 'twoWay' ? 'twoWay' : 'oneWay';
  const matched = await matchCatalogProduct(hint);
  if (matched) {
    return resolveItems({
      items: [
        {
          kind: 'product',
          slug: matched.slug,
          qty: 1,
          accessType,
          customColor: false,
          name: matched.name,
        },
      ],
    });
  }
  const name = hint || 'DROPV';
  const unitPrice = chargedAmount || Number(body.payment?.amount) || 0;
  return [
    {
      kind: 'product',
      slug: 'website-order',
      name,
      qty: 1,
      listPrice: unitPrice,
      unitPrice,
      customColorPrice: 0,
      lineTotal: unitPrice,
      boxTypeCode: 'DROPV',
      boxColorRal: DEFAULT_RAL,
      doorColorRal: DEFAULT_RAL,
      paintType: 'matt',
      accessType,
    },
  ];
}

async function resolveProductGroups(
  body: WebsiteOrderDraft,
  session: {
    id: string;
    line_items?: { data?: Array<{ description?: string | null }> } | null;
    metadata?: { productSlug?: string; accessType?: string } | null;
  },
  chargedAmount: number
): Promise<ResolvedProductGroup[]> {
  const drafts = toProductGroupDrafts(body);
  const groups: ResolvedProductGroup[] = [];
  for (const draft of drafts) {
    let lines: ResolvedLine[] = [];
    try {
      lines = await resolveItems(draft);
    } catch (err) {
      if (!(draft.items?.length || body.items?.length)) throw err;
      logger.warn('Website order catalog items could not be resolved for a product', {
        sessionId: session.id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    if (!lines.length) continue;
    groups.push({
      draft,
      lines,
      items: toPublicItems(lines),
      catalogTotal: roundMoney(lines.reduce((sum, line) => sum + line.lineTotal, 0)),
    });
  }
  if (groups.length) return groups;
  const lines = await fallbackProductLines(body, session, chargedAmount);
  return [
    {
      draft: body,
      lines,
      items: toPublicItems(lines),
      catalogTotal: roundMoney(lines.reduce((sum, line) => sum + line.lineTotal, 0)),
    },
  ];
}

async function attachOrderComments(opts: {
  jobId: IJob['_id'];
  ownerId: string;
  lines: ResolvedLine[];
}) {
  const civilLines = opts.lines.filter((line) => line.kind === 'civil_work');
  const accessories = opts.lines.filter((line) => line.kind === 'accessory');
  const products = opts.lines.filter((line) => line.kind === 'product');
  const extras = opts.lines.filter((line) => line.kind === 'custom_color');
  const commentBody = [
    products.length ? `Products:\n${lineSummary(products)}` : '',
    extras.length ? `Custom color:\n${lineSummary(extras)}` : '',
    civilLines.length ? `Civil work:\n${lineSummary(civilLines)}` : '',
    accessories.length ? `Accessories:\n${lineSummary(accessories)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  if (!commentBody) return;
  await Comment.create({
    jobId: opts.jobId,
    authorId: opts.ownerId,
    body: commentBody,
  });
}

async function emailWebsiteInvoice(jobs: IJob[], customer: InstanceType<typeof Customer>) {
  try {
    await sendWebsiteOrderInvoice({ jobs, customer });
  } catch (err) {
    logger.warn('Website invoice email failed', {
      jobNumbers: jobs.map((job) => job.jobNumber),
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Public website checkout: persist order details as Job Orders (one job per product) and link Stripe.
 * Cart stays on the frontend — items are sent only at order placement.
 */
export async function createWebsiteOrder(
  body: WebsiteOrderDraft,
  req?: Request,
  preset?: CheckoutSettlement
): Promise<{
  created: boolean;
  job: IJob;
  jobs: IJob[];
  customer: InstanceType<typeof Customer>;
  items: PublicOrderItem[];
  groups: Array<{ job: IJob; items: PublicOrderItem[] }>;
}> {
  const sessionId = String(
    body.payment?.stripeCheckoutSessionId || body.payment?.sessionId || body.stripeCheckoutSessionId || ''
  ).trim();

  let settlement = preset;
  if (!settlement) {
    if (!sessionId) {
      throw new HttpException(400, 'missing_session', 'stripeCheckoutSessionId is required');
    }
    const session = await getStripeCheckoutSession(sessionId);
    const paymentIntentId =
      stripePaymentIntentId(session) ||
      String(body.payment?.stripePaymentIntentId || body.payment?.paymentIntentId || '').trim();
    settlement = {
      provider: 'stripe',
      referenceId: session.id,
      chargedAmount: stripeCentsToAmount(session.amount_total),
      currency: (session.currency || process.env.STRIPE_CURRENCY || 'usd').toLowerCase(),
      paid: isStripeCheckoutPaid(session),
      providerShipmentFee: shipmentFeeFromStripe(session),
      paymentIntentId: paymentIntentId || undefined,
      stripeSession: session,
    };
  }

  const stripeSession = settlement.stripeSession;
  const chargedAmount = settlement.chargedAmount;
  const paid = settlement.paid;
  const paymentIntentId = settlement.paymentIntentId || '';
  const groups = await resolveProductGroups(
    body,
    stripeSession ?? { id: settlement.referenceId },
    chargedAmount
  );
  const items = groups.flatMap((group) => group.items);

  const existing = await findExistingJobs({
    sessionId: settlement.provider === 'stripe' ? settlement.referenceId : '',
    paymentIntentId: settlement.provider === 'stripe' ? paymentIntentId : undefined,
  });
  if (existing.length) {
    if (paid && settlement.provider === 'stripe' && stripeSession) {
      for (let index = 0; index < existing.length; index += 1) {
        if (existing[index].paymentStatus !== 'paid') {
          existing[index] = await applyStripePaid(existing[index], stripeSession, 'sync');
        }
      }
    }
    const customer = await Customer.findById(existing[0].customerId);
    if (!customer) throw new HttpException(404, 'not_found', 'Customer not found for existing order');
    await emailWebsiteInvoice(existing, customer);
    return {
      created: false,
      job: existing[0],
      jobs: existing,
      customer,
      items: existing.flatMap((job) => (job.orderItems || []) as PublicOrderItem[]) || items,
      groups: existing.map((job) => ({
        job,
        items: (job.orderItems || items) as PublicOrderItem[],
      })),
    };
  }

  const paymentType: PaymentType = body.payment?.paymentType || 'full';
  const catalogTotals = groups.map((group) => group.catalogTotal);
  const catalogTotal = roundMoney(catalogTotals.reduce((sum, value) => sum + value, 0));
  const shipmentFee =
    positiveMoney(body.shipmentFee) ||
    positiveMoney(body.payment?.shipmentFee) ||
    settlement.providerShipmentFee;
  const chargedShares = allocateAmounts(catalogTotals, chargedAmount);
  const bodyAmountShares = allocateAmounts(catalogTotals, Number(body.payment?.amount) || 0);
  const depositShares = allocateAmounts(
    catalogTotals,
    chargedAmount > 0 ? chargedAmount : Number(body.payment?.depositAmount) || 0
  );
  const amounts = groups.map((group, index) =>
    paymentType === 'deposit'
      ? group.catalogTotal > 0
        ? group.catalogTotal
        : bodyAmountShares[index] || chargedShares[index]
      : chargedShares[index] > 0
        ? chargedShares[index]
        : group.catalogTotal || bodyAmountShares[index]
  );
  if (shipmentFee > 0 && amounts.length) {
    const amountSum = roundMoney(amounts.reduce((sum, value) => sum + value, 0));
    const withShipping = roundMoney(catalogTotal + shipmentFee);
    if (Math.abs(amountSum - catalogTotal) <= Math.abs(amountSum - withShipping)) {
      amounts[0] = roundMoney((amounts[0] || 0) + shipmentFee);
    }
  }
  if (!amounts.some((value) => value > 0) && !(catalogTotal > 0)) {
    throw new HttpException(400, 'invalid_amount', 'Order amount must be greater than zero');
  }

  const ownerId = await defaultWebsiteOwnerId();
  const name =
    customerName(body.customer) ||
    stripeSession?.customer_details?.name ||
    stripeSession?.collected_information?.shipping_details?.name ||
    stripeSession?.collected_information?.individual_name ||
    'Website customer';
  const email =
    (
      body.customer?.email ||
      stripeSession?.customer_details?.email ||
      stripeSession?.customer_email ||
      ''
    )
      .trim()
      .toLowerCase() || undefined;
  const rawPhone = String(body.customer?.phone || stripeSession?.customer_details?.phone || '').trim();
  const phone = normalizeUsPhone(rawPhone) || rawPhone || '+10000000000';
  const addressLine =
    customerAddress(body.customer) || (stripeSession ? stripeCustomerAddress(stripeSession) : '');
  const city =
    body.customer?.city ||
    stripeSession?.collected_information?.shipping_details?.address?.city ||
    stripeSession?.customer_details?.address?.city ||
    undefined;
  const shippingAddr =
    stripeSession?.collected_information?.shipping_details?.address ||
    stripeSession?.customer_details?.address ||
    undefined;
  const state =
    String(body.customer?.state || shippingAddr?.state || '')
      .trim()
      .toUpperCase() || undefined;
  const zip = String(body.customer?.zip || shippingAddr?.postal_code || '').trim() || undefined;
  const addressLine2 = body.customer?.addressLine2 || shippingAddr?.line2 || undefined;
  const timezone = timezoneForState(state);
  const taxRate = await taxRateForState(state);

  const customer = await Customer.create({
    type: body.customer?.companyName ? 'company' : 'individual',
    name,
    email,
    phone,
    companyName: body.customer?.companyName || undefined,
    addressLine2,
    city,
    state,
    zip,
    country: 'US',
    timezone,
    addressLine: addressLine || undefined,
    mapsPin: websiteMapsPin(body.customer),
  });

  // The products this code is active on, as the website saw them. A code switched off between
  // payment and job creation records no discount; the job is still created.
  const promoCode = normalizePromoCode(body.promoCode);
  const promoProducts = promoCode ? await Product.find(activePromoProductsQuery(promoCode)) : [];

  const createdLeads: ILead[] = [];
  const createdJobs: IJob[] = [];
  const currency = settlement.currency;

  try {
    for (const [index, group] of groups.entries()) {
      const amount = amounts[index] || group.catalogTotal;
      if (!(amount > 0) && !(group.catalogTotal > 0)) {
        throw new HttpException(400, 'invalid_amount', 'Each order amount must be greater than zero');
      }
      const product = primaryProduct(group.lines);
      const accessory = group.lines.find((line) => line.kind === 'accessory');
      const { boxColorRal, doorColorRal } = product
        ? {
            boxColorRal: product.boxColorRal || DEFAULT_RAL,
            doorColorRal: product.doorColorRal || DEFAULT_RAL,
          }
        : resolveProductColors({
            row: {},
            product: null,
            input: group.draft,
            customColor: Boolean(group.draft.customColor),
          });
      const boxTypeCode = product
        ? product.boxTypeCode || product.slug || 'DROPV'
        : accessory?.slug || accessory?.name || 'ACCESSORY';
      const paintType =
        product?.paintType || group.draft.paintType || group.draft.configuration?.paintType || 'matt';
      const depositAmount = paymentType === 'deposit' ? depositShares[index] || undefined : undefined;
      const notes = group.draft.notes?.trim() || undefined;
      const promoDiscount = groupPromoDiscount(group.lines, promoProducts);

      const lead = await Lead.create({
        stage: 'confirmed',
        source: 'website',
        ownerId,
        name,
        email,
        phone,
        notes,
        addressLine2,
        city,
        state,
        zip,
        addressLine: addressLine || undefined,
        mapsPin: websiteMapsPin(body.customer),
        amount,
        paymentType,
        depositAmount,
        boxTypeCode,
        boxColorRal,
        doorColorRal,
        paintType,
        customerId: customer._id,
      });
      createdLeads.push(lead);

      let jobDoc = await createJobWithNumber({
        leadId: lead._id,
        customerId: customer._id,
        status: 'order_received',
        source: 'website',
        amount,
        paymentType,
        paymentStatus: 'pending',
        depositAmount,
        orderItems: group.items,
        orderSubtotal: group.catalogTotal,
        shipmentFee: index === 0 && shipmentFee > 0 ? shipmentFee : undefined,
        stripeAmount: settlement.provider === 'stripe' ? chargedShares[index] || chargedAmount : undefined,
        currency,
        stripeCheckoutSessionId: settlement.provider === 'stripe' ? settlement.referenceId : undefined,
        ...(promoDiscount > 0 ? { promoCode, promoDiscount } : {}),
        stripePaymentIntentId: paymentIntentId || undefined,
        taxRate,
        deliveryAddress: {
          line1: addressLine || undefined,
          line2: addressLine2,
          city,
          state,
          zip,
          country: 'US',
        },
        timezone,
        boxTypeCode,
        boxColorRal,
        doorColorRal,
        paintType,
        salesOwnerId: ownerId,
        stageDeadlines: stageDeadlines(),
        survey: { completed: false, formUrl: process.env.SURVEY_FORM_URL },
      });
      lead.jobId = jobDoc._id;
      await lead.save();
      recomputeJobTotals(jobDoc);
      await jobDoc.save();
      // Sent before payment is applied so 'received' always lands before 'confirmed'
      await sendCustomerEmail('order_received', jobDoc, { reason: 'website_order' });
      await ensureChecklists(jobDoc._id.toString());
      await attachOrderComments({ jobId: jobDoc._id, ownerId, lines: group.lines });

      if (paid && settlement.provider === 'stripe' && stripeSession) {
        jobDoc = await applyStripePaid(jobDoc, stripeSession, 'sync');
      }

      createdJobs.push(jobDoc);

      await writeAudit({
        req,
        action: 'website_order_create',
        resource: 'jobs',
        resourceId: jobDoc._id.toString(),
        after: {
          status: jobDoc.status,
          paymentStatus: jobDoc.paymentStatus,
          stripeCheckoutSessionId: settlement.provider === 'stripe' ? settlement.referenceId : undefined,
          stripePaymentIntentId: paymentIntentId || undefined,
          leadId: lead._id.toString(),
          amount,
          orderSubtotal: group.catalogTotal,
          shipmentFee: index === 0 && shipmentFee > 0 ? shipmentFee : undefined,
          ...(promoDiscount > 0 ? { promoCode, promoDiscount } : {}),
          stripeAmount: chargedShares[index],
          boxColorRal,
          doorColorRal,
          paintType,
          items: group.items,
        },
      });

      const websiteMsg = handoffWebsiteOrder({
        jobNumber: jobDoc.jobNumber,
        customerName: name,
        product: productLabelFromJob({
          boxTypeCode,
          boxColorRal,
          doorColorRal,
          paintType,
        }),
        paymentStatus: jobDoc.paymentStatus,
        amountLabel: amount != null ? formatUsd(jobDoc.orderTotal ?? amount) : undefined,
      });
      await notifyCsrsAndAdmins({
        title: websiteMsg.title,
        body: websiteMsg.body,
        link: `/jobs/${jobDoc._id}`,
        whatsapp: {
          templateName: websiteMsg.templateName,
          templateParams: websiteMsg.templateParams,
        },
      });

      logger.info('Website order created job', {
        jobNumber: jobDoc.jobNumber,
        stripeCheckoutSessionId: settlement.provider === 'stripe' ? settlement.referenceId : undefined,
        paymentStatus: jobDoc.paymentStatus,
        productSlug: product?.slug,
      });
    }
  } catch (err) {
    const jobIds = createdJobs.map((job) => job._id);
    await Comment.deleteMany({ jobId: { $in: jobIds } });
    await Checklist.deleteMany({ jobId: { $in: jobIds } });
    await Job.deleteMany({ _id: { $in: jobIds } });
    await Lead.deleteMany({ _id: { $in: createdLeads.map((lead) => lead._id) } });
    await Customer.findByIdAndDelete(customer._id);
    throw err;
  }

  if (!createdJobs.length) {
    await Customer.findByIdAndDelete(customer._id);
    throw new HttpException(500, 'order_create_failed', 'Website order could not be created');
  }

  await decrementCatalogStock(groups.flatMap((group) => group.lines));
  await emailWebsiteInvoice(createdJobs, customer);

  return {
    created: true,
    job: createdJobs[0],
    jobs: createdJobs,
    customer,
    items,
    groups: createdJobs.map((job, index) => ({ job, items: groups[index]?.items || [] })),
  };
}
