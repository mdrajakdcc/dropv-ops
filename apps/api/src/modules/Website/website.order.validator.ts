import { US_STATE_CODES, isValidZip } from '@dropv-ops/shared';
import { z } from 'zod';
import { PAYMENT_TYPES } from '@dropv-ops/shared';

function blankToUndefined(value: unknown) {
  if (value == null) return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  return value;
}

function firstNonEmpty(...values: unknown[]) {
  for (const value of values) {
    const next = blankToUndefined(value);
    if (next !== undefined) return next;
  }
  return undefined;
}

const accessTypeSchema = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .transform((value) => {
      const normalized = value.toLowerCase().replace(/[-_\s]/g, '');
      if (normalized === 'twoway' || normalized === 'two') return 'twoWay';
      if (normalized === 'oneway' || normalized === 'one') return 'oneWay';
      return value;
    })
    .pipe(z.enum(['oneWay', 'twoWay']))
    .optional()
);

function paintTypeKey(value: unknown): unknown {
  if (value == null) return undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'object' && !Array.isArray(value)) {
    const row = value as Record<string, unknown>;
    return paintTypeKey(firstNonEmpty(row.key, row.value, row.id, row.slug, row.code));
  }
  return undefined;
}

const paintTypeSchema = z.preprocess(
  (value) => blankToUndefined(paintTypeKey(value)),
  z.string().trim().min(1).max(80).optional()
);

const installationTypeSchema = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .transform((value) => {
      const normalized = value.toLowerCase().replace(/[-_\s]/g, '');
      if (normalized.includes('insert')) return 'wall_insert';
      if (normalized.includes('floor')) return 'floor_standing';
      if (normalized.includes('wall') || normalized.includes('onwall')) return 'wall_mounted';
      return value;
    })
    .pipe(z.enum(['wall_mounted', 'floor_standing', 'wall_insert']))
    .optional()
);

const civilWorkSchema = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .transform((value) => {
      const normalized = value.toLowerCase().replace(/[-_\s]/g, '');
      if (normalized === 'dropvteam' || normalized === 'dropv') return 'company_team';
      if (
        normalized === 'own' ||
        normalized === 'ownwork' ||
        normalized === 'yourcontractor' ||
        normalized === 'customercontractor'
      ) {
        return 'own';
      }
      return value;
    })
    .pipe(z.enum(['own', 'company_team']))
    .optional()
);

const paymentTypeSchema = z
  .string()
  .trim()
  .transform((value) => {
    const normalized = value.toLowerCase().replace(/[-_\s]/g, '');
    if (normalized === 'deposit' || normalized === 'depositpayment') return 'deposit';
    if (normalized === 'full' || normalized === 'card' || normalized === 'cardpayment') return 'full';
    return value;
  })
  .pipe(z.enum(PAYMENT_TYPES));

function lineKindFromToken(value: unknown): 'product' | 'accessory' | 'civil_work' | 'custom_color' | undefined {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[-_\s]/g, '');
  if (!normalized) return undefined;
  if (normalized === 'civilwork' || normalized === 'civil') return 'civil_work';
  if (normalized === 'customcolor' || normalized === 'custom') return 'custom_color';
  if (normalized === 'accessory' || normalized === 'accessories') return 'accessory';
  if (normalized === 'product') return 'product';
  return undefined;
}

function isCustomColorToken(value: unknown) {
  return lineKindFromToken(value) === 'custom_color' || String(value || '').trim() === '__custom__';
}

function kindFromLineId(id?: unknown) {
  const value = String(id || '').toLowerCase();
  if (value.startsWith('civil')) return 'civil_work' as const;
  if (value.startsWith('accessory')) return 'accessory' as const;
  if (value.startsWith('custom')) return 'custom_color' as const;
  if (value.startsWith('product')) return 'product' as const;
  return undefined;
}

function itemAmount(row: Record<string, unknown>) {
  const value = Number(row.unitPrice ?? row.price ?? row.amount);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function normalizeOrderLine(row: unknown): Record<string, unknown> | undefined {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return undefined;
  const item = row as Record<string, unknown>;
  const meta =
    item.metadata && typeof item.metadata === 'object'
      ? (item.metadata as Record<string, unknown>)
      : {};
  const kind =
    lineKindFromToken(item.kind) ||
    lineKindFromToken(item.type) ||
    kindFromLineId(item.id);
  const colorKey = firstNonEmpty(
    item.colorKey,
    meta.colorKey,
    meta.color,
    kind ? undefined : item.type
  );
  const customColor = Boolean(item.customColor ?? meta.customColor) || isCustomColorToken(colorKey);
  const nextKind = kind || (customColor ? 'custom_color' : undefined) || 'product';
  const slug = String(item.slug || meta.slug || slugFromLineId(String(item.id || '')) || '').trim();
  const charged = (itemAmount(item) || 0) > 0;
  const colorOnly =
    Boolean(colorKey) &&
    nextKind !== 'accessory' &&
    nextKind !== 'civil_work' &&
    !slug &&
    !kindFromLineId(item.id) &&
    !charged &&
    nextKind !== 'custom_color';
  if (colorOnly) {
    return {
      colorOnly: true,
      colorKey,
      label: item.label || item.name,
    };
  }
  return {
    ...item,
    kind: nextKind,
    type: nextKind,
    slug: slug || item.slug,
    colorKey,
    customColor: customColor || nextKind === 'custom_color' || undefined,
    boxColorRal: firstNonEmpty(item.boxColorRal, item.bodyRal, meta.bodyRal, meta.boxColorRal),
    doorColorRal: firstNonEmpty(item.doorColorRal, item.doorsRal, meta.doorsRal, meta.doorColorRal),
    paintType: firstNonEmpty(item.paintType, meta.paintType),
    bodyRal: firstNonEmpty(item.bodyRal, item.boxColorRal, meta.bodyRal),
    doorsRal: firstNonEmpty(item.doorsRal, item.doorColorRal, meta.doorsRal),
  };
}

const lineKindSchema = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .transform((value) => lineKindFromToken(value) || value)
    .pipe(z.enum(['product', 'accessory', 'civil_work', 'custom_color']))
    .optional()
);

const lineMetadataSchema = z
  .object({
    slug: z.string().trim().max(120).optional(),
    installType: z.string().trim().max(120).optional(),
    installationType: installationTypeSchema.optional(),
    accessType: accessTypeSchema.optional(),
    color: z.string().trim().max(120).optional(),
    paintType: paintTypeSchema.optional(),
    customColor: z.boolean().optional(),
  })
  .passthrough()
  .optional();

export const createWebsiteOrderItemSchema = z.object({
  kind: lineKindSchema.optional(),
  type: z.string().trim().max(120).optional(),
  id: z.string().trim().max(200).optional(),
  slug: z.string().trim().min(1).max(120).optional(),
  qty: z.coerce.number().int().min(1).max(99).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  accessType: accessTypeSchema.optional(),
  boxTypeCode: z.string().trim().max(80).optional(),
  boxColorRal: z.string().trim().max(80).optional(),
  doorColorRal: z.string().trim().max(80).optional(),
  bodyRal: z.string().trim().max(80).optional(),
  doorsRal: z.string().trim().max(80).optional(),
  paintType: paintTypeSchema.optional(),
  customColor: z.boolean().optional(),
  colorKey: z.string().trim().max(120).optional(),
  installationType: installationTypeSchema.optional(),
  installType: z.string().trim().max(120).optional(),
  name: z.string().trim().max(200).optional(),
  label: z.string().trim().max(200).optional(),
  price: z.coerce.number().nonnegative().optional(),
  unitPrice: z.coerce.number().nonnegative().optional(),
  amount: z.coerce.number().nonnegative().optional(),
  customColorPrice: z.coerce.number().nonnegative().optional(),
  civilWorkPrice: z.coerce.number().nonnegative().optional(),
  productGroupIndex: z.coerce.number().int().min(0).max(99).optional(),
  metadata: lineMetadataSchema,
});

export const createWebsiteOrderCustomerSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(1).max(80),
  companyName: z.string().trim().max(160).optional(),
  addressLine2: z.string().trim().max(200).optional(),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => (US_STATE_CODES as readonly string[]).includes(v), 'Use a 2-letter US state code')
    .optional(),
  zip: z
    .string()
    .trim()
    .refine((v) => isValidZip(v), 'Enter a 5-digit ZIP (or ZIP+4)')
    .optional(),
  city: z.string().trim().max(120).optional(),
  addressLine: z.string().trim().max(500).optional(),
  address: z.string().trim().max(500).optional(),
  mapsUrl: z.string().trim().max(2048).optional(),
  mapsPin: z
    .object({
      lat: z.number().optional(),
      lng: z.number().optional(),
      url: z.string().trim().max(2048).optional(),
    })
    .optional(),
});

export const createWebsiteOrderPaymentSchema = z.object({
  stripeCheckoutSessionId: z.string().trim().min(1).max(200).optional(),
  sessionId: z.string().trim().min(1).max(200).optional(),
  stripePaymentIntentId: z.string().trim().min(1).max(200).optional(),
  paymentIntentId: z.string().trim().min(1).max(200).optional(),
  paymentType: paymentTypeSchema.optional(),
  amount: z.coerce.number().nonnegative().optional(),
  depositAmount: z.coerce.number().nonnegative().optional(),
  currency: z.string().trim().max(10).optional(),
  shipmentFee: z.coerce.number().nonnegative().optional(),
});

const configurationSchema = z
  .object({
    installType: z.string().trim().max(120).optional(),
    installationType: installationTypeSchema.optional(),
    colorKey: z.string().trim().max(120).optional(),
    colorLabel: z.string().trim().max(120).optional(),
    bodyRal: z.string().trim().max(80).optional(),
    doorsRal: z.string().trim().max(80).optional(),
    paintType: paintTypeSchema.optional(),
    accessType: accessTypeSchema.optional(),
    customColor: z.boolean().optional(),
    civilWork: civilWorkSchema.optional(),
  })
  .optional();

const accessoryRefSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  slug: z.string().trim().min(1).max(120),
  name: z.string().trim().max(200).optional(),
  qty: z.coerce.number().int().min(1).max(99).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  price: z.coerce.number().nonnegative().optional(),
  originalPrice: z.coerce.number().nonnegative().optional(),
  unitPrice: z.coerce.number().nonnegative().optional(),
  amount: z.coerce.number().nonnegative().optional(),
  stripePriceId: z.string().trim().max(200).optional(),
});

export const websiteProductGroupSchema = z.object({
  kind: lineKindSchema.optional(),
  type: z.string().trim().max(120).optional(),
  id: z.string().trim().max(200).optional(),
  slug: z.string().trim().min(1).max(120).optional(),
  qty: z.coerce.number().int().min(1).max(99).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  accessType: accessTypeSchema.optional(),
  boxTypeCode: z.string().trim().max(80).optional(),
  boxColorRal: z.string().trim().max(80).optional(),
  doorColorRal: z.string().trim().max(80).optional(),
  bodyRal: z.string().trim().max(80).optional(),
  doorsRal: z.string().trim().max(80).optional(),
  paintType: paintTypeSchema.optional(),
  customColor: z.boolean().optional(),
  colorKey: z.string().trim().max(120).optional(),
  installationType: installationTypeSchema.optional(),
  installType: z.string().trim().max(120).optional(),
  name: z.string().trim().max(200).optional(),
  label: z.string().trim().max(200).optional(),
  price: z.coerce.number().nonnegative().optional(),
  unitPrice: z.coerce.number().nonnegative().optional(),
  amount: z.coerce.number().nonnegative().optional(),
  customColorPrice: z.coerce.number().nonnegative().optional(),
  civilWorkPrice: z.coerce.number().nonnegative().optional(),
  metadata: lineMetadataSchema,
  configuration: configurationSchema,
  accessories: z.array(accessoryRefSchema).max(50).optional(),
  civilWork: civilWorkSchema.optional(),
  items: z.array(createWebsiteOrderItemSchema).max(50).optional(),
  lineItems: z.array(createWebsiteOrderItemSchema).max(50).optional(),
  notes: z.string().trim().max(4000).optional(),
  productGroupIndex: z.coerce.number().int().min(0).max(99).optional(),
});

function slugFromLineId(id?: string) {
  const match = String(id || '').match(
    /^(product|accessory|civil-work|civil_work|custom-color|custom_color)-(.+)$/i
  );
  return match?.[2]?.trim() || undefined;
}

function isProductLine(item: Record<string, unknown>) {
  const kind = String(item.kind || item.type || '').toLowerCase();
  return kind === 'product' || String(item.id || '').toLowerCase().startsWith('product-');
}

function pushAccessoryLines(
  items: Record<string, unknown>[],
  accessories: unknown[],
  existingSlugs: Set<string>,
  productGroupIndex?: number
) {
  for (const accessory of accessories) {
    if (!accessory || typeof accessory !== 'object') continue;
    const row = accessory as Record<string, unknown>;
    const slug = String(row.slug || '').trim();
    if (!slug) continue;
    const keyed = productGroupIndex == null ? slug : `${productGroupIndex}:${slug}`;
    if (existingSlugs.has(keyed)) continue;
    items.push({
      kind: 'accessory',
      type: 'accessory',
      slug,
      name: row.name,
      price: row.price ?? row.unitPrice ?? row.amount,
      unitPrice: row.unitPrice ?? row.price,
      amount: row.amount,
      qty: row.qty || row.quantity || 1,
      ...(productGroupIndex != null ? { productGroupIndex } : {}),
    });
    existingSlugs.add(keyed);
  }
}

function flattenProductGroup(group: unknown, index: number) {
  if (!group || typeof group !== 'object' || Array.isArray(group)) return undefined;
  const raw = group as Record<string, unknown>;
  const nestedConfig =
    raw.configuration && typeof raw.configuration === 'object'
      ? { ...(raw.configuration as Record<string, unknown>) }
      : {};
  if (!nestedConfig.bodyRal) nestedConfig.bodyRal = firstNonEmpty(raw.bodyRal, raw.boxColorRal);
  if (!nestedConfig.doorsRal) nestedConfig.doorsRal = firstNonEmpty(raw.doorsRal, raw.doorColorRal);
  if (!nestedConfig.paintType) nestedConfig.paintType = raw.paintType;
  const items: Record<string, unknown>[] = [];
  const productLine = normalizeOrderLine({
    ...raw,
    kind: raw.kind || 'product',
    items: undefined,
    lineItems: undefined,
    accessories: undefined,
    configuration: undefined,
    civilWork: undefined,
    notes: undefined,
  });
  if (productLine?.colorOnly) {
    if (!nestedConfig.colorKey && productLine.colorKey) nestedConfig.colorKey = productLine.colorKey;
    if (!nestedConfig.colorLabel && productLine.label) nestedConfig.colorLabel = productLine.label;
  } else if (productLine) {
    items.push({ ...productLine, kind: 'product', type: 'product', productGroupIndex: index });
    if (!nestedConfig.colorKey && productLine.colorKey) nestedConfig.colorKey = productLine.colorKey;
    if (productLine.customColor || productLine.kind === 'custom_color') nestedConfig.customColor = true;
  }
  for (const row of [...(Array.isArray(raw.items) ? raw.items : []), ...(Array.isArray(raw.lineItems) ? raw.lineItems : [])]) {
    const next = normalizeOrderLine(row);
    if (!next) continue;
    if (next.colorOnly) {
      if (!nestedConfig.colorKey && next.colorKey) nestedConfig.colorKey = next.colorKey;
      if (!nestedConfig.colorLabel && next.label) nestedConfig.colorLabel = next.label;
      continue;
    }
    items.push({ ...next, productGroupIndex: index });
    if (!nestedConfig.colorKey && next.colorKey) nestedConfig.colorKey = next.colorKey;
    if (next.customColor || next.kind === 'custom_color') nestedConfig.customColor = true;
  }
  const existingSlugs = new Set(
    items
      .map((item) => String(item.slug || slugFromLineId(String(item.id || '')) || '').trim())
      .filter(Boolean)
      .map((slug) => `${index}:${slug}`)
  );
  pushAccessoryLines(items, Array.isArray(raw.accessories) ? raw.accessories : [], existingSlugs, index);
  return {
    ...raw,
    kind: 'product',
    type: 'product',
    productGroupIndex: index,
    configuration: Object.keys(nestedConfig).length ? nestedConfig : raw.configuration,
    customColor: raw.customColor ?? nestedConfig.customColor,
    customColorPrice: raw.customColorPrice,
    civilWork: firstNonEmpty(raw.civilWork, nestedConfig.civilWork),
    civilWorkPrice: raw.civilWorkPrice,
    installationType: firstNonEmpty(
      raw.installationType,
      raw.installType,
      nestedConfig.installationType,
      nestedConfig.installType
    ),
    accessType: firstNonEmpty(raw.accessType, nestedConfig.accessType),
    paintType: firstNonEmpty(raw.paintType, nestedConfig.paintType),
    bodyRal: firstNonEmpty(raw.bodyRal, raw.boxColorRal, nestedConfig.bodyRal),
    doorsRal: firstNonEmpty(raw.doorsRal, raw.doorColorRal, nestedConfig.doorsRal),
    boxColorRal: firstNonEmpty(raw.boxColorRal, raw.bodyRal, nestedConfig.bodyRal),
    doorColorRal: firstNonEmpty(raw.doorColorRal, raw.doorsRal, nestedConfig.doorsRal),
    items,
  };
}

function assignProductGroupIndexes(items: Record<string, unknown>[]) {
  let current = -1;
  const extras: Record<string, unknown>[] = [];
  const indexed: Record<string, unknown>[] = [];
  for (const item of items) {
    if (item.productGroupIndex != null && Number.isFinite(Number(item.productGroupIndex))) {
      current = Math.max(current, Number(item.productGroupIndex));
      indexed.push(item);
      continue;
    }
    if (isProductLine(item)) {
      current += 1;
      indexed.push({ ...item, productGroupIndex: current });
      continue;
    }
    if (current < 0) {
      extras.push(item);
      continue;
    }
    indexed.push({ ...item, productGroupIndex: current });
  }
  if (current < 0) return items;
  return [...extras.map((item) => ({ ...item, productGroupIndex: 0 })), ...indexed];
}

function withWebsiteOrderAliases(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const raw = value as Record<string, unknown>;
  const configuration =
    raw.configuration && typeof raw.configuration === 'object'
      ? { ...(raw.configuration as Record<string, unknown>) }
      : {};
  const productGroupsRaw = [
    ...(Array.isArray(raw.products) ? raw.products : []),
    ...(Array.isArray(raw.productGroups) ? raw.productGroups : []),
  ];
  const products: Record<string, unknown>[] = [];
  const items: Record<string, unknown>[] = [];

  productGroupsRaw.forEach((group, index) => {
    const flattened = flattenProductGroup(group, index);
    if (!flattened) return;
    products.push(flattened);
    items.push(...((flattened.items as Record<string, unknown>[]) || []));
  });

  const incoming = [
    ...(Array.isArray(raw.items) ? raw.items : []),
    ...(Array.isArray(raw.lineItems) ? raw.lineItems : []),
  ];
  if (!products.length) {
    for (const row of incoming) {
      const next = normalizeOrderLine(row);
      if (!next) continue;
      if (next.colorOnly) {
        if (!configuration.colorKey && next.colorKey) configuration.colorKey = next.colorKey;
        if (!configuration.colorLabel && next.label) configuration.colorLabel = next.label;
        continue;
      }
      items.push(next);
      if (!configuration.colorKey && next.colorKey) configuration.colorKey = next.colorKey;
      if (next.customColor || next.kind === 'custom_color') configuration.customColor = true;
    }
    const existingSlugs = new Set(
      items
        .map((item) => String(item.slug || slugFromLineId(String(item.id || '')) || '').trim())
        .filter(Boolean)
    );
    pushAccessoryLines(items, Array.isArray(raw.accessories) ? raw.accessories : [], existingSlugs);
  } else {
    const standaloneIndex = products.length;
    const existingSlugs = new Set(
      items
        .map((item) => {
          const slug = String(item.slug || slugFromLineId(String(item.id || '')) || '').trim();
          if (!slug) return '';
          return item.productGroupIndex != null ? `${item.productGroupIndex}:${slug}` : slug;
        })
        .filter(Boolean)
    );
    for (const row of incoming) {
      const next = normalizeOrderLine(row);
      if (!next || next.colorOnly) continue;
      if (String(next.kind || next.type || '') !== 'accessory') continue;
      items.push({ ...next, kind: 'accessory', type: 'accessory', productGroupIndex: standaloneIndex });
    }
    pushAccessoryLines(
      items,
      Array.isArray(raw.accessories) ? raw.accessories : [],
      existingSlugs,
      standaloneIndex
    );
  }

  const productSlug = String(raw.productSlug || '').trim();
  const hasProduct = items.some(isProductLine);
  if (productSlug && !hasProduct && items.length === 0) {
    items.unshift({ kind: 'product', type: 'product', slug: productSlug, qty: 1 });
  }

  const shipmentRaw = firstNonEmpty(
    raw.shipmentFee,
    raw.shippingFee,
    raw.shipping,
    raw.shipping_fee,
    raw.deliveryFee,
    raw.delivery_fee
  );
  const shipmentFee =
    shipmentRaw && typeof shipmentRaw === 'object' && !Array.isArray(shipmentRaw)
      ? firstNonEmpty(
          (shipmentRaw as Record<string, unknown>).amount,
          (shipmentRaw as Record<string, unknown>).fee,
          (shipmentRaw as Record<string, unknown>).price
        )
      : shipmentRaw;

  return {
    ...raw,
    ...(shipmentFee != null ? { shipmentFee } : {}),
    items: assignProductGroupIndexes(items),
    products: products.length ? products : raw.products,
    installationType: firstNonEmpty(
      raw.installationType,
      raw.installType,
      configuration.installationType,
      configuration.installType
    ),
    accessType: firstNonEmpty(raw.accessType, configuration.accessType),
    paintType: firstNonEmpty(raw.paintType, configuration.paintType),
    customColor: raw.customColor ?? configuration.customColor,
    civilWork: firstNonEmpty(raw.civilWork, configuration.civilWork),
    configuration: Object.keys(configuration).length ? configuration : raw.configuration,
  };
}

const promoCodeInput = z.string().trim().toUpperCase().max(40).optional();

export const validatePromoCodeSchema = z.object({
  code: z.string().trim().min(1).max(40),
  productSlugs: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  /** Cart products with their set-up; free-installation codes need Wall Insert + dropV team. */
  products: z
    .array(
      z.object({
        slug: z.string().trim().min(1).max(120),
        installationType: installationTypeSchema,
        civilWork: civilWorkSchema.optional(),
      })
    )
    .max(20)
    .optional(),
});

export const createWebsiteOrderSchema = z.preprocess(
  withWebsiteOrderAliases,
  z
    .object({
      customer: createWebsiteOrderCustomerSchema,
      items: z.array(createWebsiteOrderItemSchema).max(80).optional(),
      products: z.array(websiteProductGroupSchema).max(20).optional(),
      productGroups: z.array(websiteProductGroupSchema).max(20).optional(),
      payment: createWebsiteOrderPaymentSchema.optional(),
      stripeCheckoutSessionId: z.string().trim().min(1).max(200).optional(),
      installationType: installationTypeSchema.optional(),
      installType: z.string().trim().max(120).optional(),
      accessType: accessTypeSchema.optional(),
      paintType: paintTypeSchema.optional(),
      customColor: z.boolean().optional(),
      civilWork: civilWorkSchema.optional(),
      customColorPrice: z.coerce.number().nonnegative().optional(),
      civilWorkPrice: z.coerce.number().nonnegative().optional(),
      shipmentFee: z.coerce.number().nonnegative().optional(),
      productSlug: z.string().trim().max(120).optional(),
      configuration: configurationSchema,
      accessories: z.array(accessoryRefSchema).max(50).optional(),
      lineItems: z.array(createWebsiteOrderItemSchema).max(80).optional(),
      notes: z.string().trim().max(4000).optional(),
      promoCode: promoCodeInput,
    })
    .superRefine((value, ctx) => {
      const sessionId =
        value.payment?.stripeCheckoutSessionId ||
        value.payment?.sessionId ||
        value.stripeCheckoutSessionId;
      if (!sessionId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'stripeCheckoutSessionId is required',
          path: ['payment', 'stripeCheckoutSessionId'],
        });
      }
      const name = [
        value.customer.name,
        [value.customer.firstName, value.customer.lastName].filter(Boolean).join(' '),
      ]
        .map((part) => String(part || '').trim())
        .find(Boolean);
      if (!name) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'customer.name is required',
          path: ['customer', 'name'],
        });
      }
      if (!(value.items?.length || value.products?.length || value.productGroups?.length)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'At least one product or accessory is required',
          path: ['items'],
        });
      }
    })
);

export type CreateWebsiteOrderInput = z.infer<typeof createWebsiteOrderSchema>;

export const createWebsiteCheckoutSchema = z.preprocess(
  withWebsiteOrderAliases,
  z.object({
    amount: z.coerce.number().positive(),
    currency: z.string().trim().max(10).optional(),
    provider: z.enum(['stripe']).optional(),
    name: z.string().trim().max(200).optional(),
    paymentType: paymentTypeSchema.optional(),
    customerEmail: z.string().trim().email().max(200).optional(),
    email: z.string().trim().email().max(200).optional(),
    successUrl: z.string().trim().url().max(2048).optional(),
    cancelUrl: z.string().trim().url().max(2048).optional(),
    failureUrl: z.string().trim().url().max(2048).optional(),
    customer: createWebsiteOrderCustomerSchema
      .partial()
      .extend({
        email: z.string().trim().email().max(200).optional(),
        phone: z.string().trim().max(80).optional(),
      })
      .optional(),
    items: z.array(createWebsiteOrderItemSchema).max(80).optional(),
    lineItems: z.array(createWebsiteOrderItemSchema).max(80).optional(),
    products: z.array(websiteProductGroupSchema).max(20).optional(),
    productGroups: z.array(websiteProductGroupSchema).max(20).optional(),
    installationType: installationTypeSchema.optional(),
    installType: z.string().trim().max(120).optional(),
    accessType: accessTypeSchema.optional(),
    paintType: paintTypeSchema.optional(),
    customColor: z.boolean().optional(),
    civilWork: civilWorkSchema.optional(),
    customColorPrice: z.coerce.number().nonnegative().optional(),
    civilWorkPrice: z.coerce.number().nonnegative().optional(),
    shipmentFee: z.coerce.number().nonnegative().optional(),
    productSlug: z.string().trim().max(120).optional(),
    configuration: configurationSchema,
    accessories: z.array(accessoryRefSchema).max(50).optional(),
    notes: z.string().trim().max(4000).optional(),
    promoCode: promoCodeInput,
  })
);

export type CreateWebsiteCheckoutInput = z.infer<typeof createWebsiteCheckoutSchema>;

export const websiteInvoiceQuerySchema = z.preprocess(
  (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const raw = value as Record<string, unknown>;
    const sessionId = String(
      raw.sessionId || raw.session_id || raw.stripeCheckoutSessionId || ''
    ).trim();
    const format = String(raw.format || '').trim().toLowerCase();
    return {
      sessionId: sessionId || undefined,
      ...(format ? { format } : {}),
    };
  },
  z.object({
    sessionId: z.string().trim().min(1).max(200),
    format: z.enum(['json', 'pdf']).optional(),
  })
);

export const websiteInvoiceBodySchema = z.object({
  stripeCheckoutSessionId: z.string().trim().min(1).max(200).optional(),
  sessionId: z.string().trim().min(1).max(200).optional(),
  payment: z
    .object({
      stripeCheckoutSessionId: z.string().trim().min(1).max(200).optional(),
      sessionId: z.string().trim().min(1).max(200).optional(),
    })
    .optional(),
}).superRefine((value, ctx) => {
  const sessionId =
    value.stripeCheckoutSessionId ||
    value.sessionId ||
    value.payment?.stripeCheckoutSessionId ||
    value.payment?.sessionId;
  if (!sessionId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'stripeCheckoutSessionId is required',
      path: ['stripeCheckoutSessionId'],
    });
  }
});

export type WebsiteInvoiceQuery = z.infer<typeof websiteInvoiceQuerySchema>;
export type WebsiteInvoiceBody = z.infer<typeof websiteInvoiceBodySchema>;
export { installationTypeSchema, civilWorkSchema, slugFromLineId };
