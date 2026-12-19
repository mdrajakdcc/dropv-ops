import { formatUsd } from '@dropv-ops/shared';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { CatalogThumb, ProductImageField, ProductImageList, ProductPdfField } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type SpecRow = { key: string; value: string };
type FaqRow = { question: string; answer: string };
type ColorPartRow = { name: string; color: string };
type ColorRow = { name: string; key: string; image: string; color: string; note: string; parts: ColorPartRow[] };
type FeatureRow = { title: string; description: string; icon: string };
type Availability = 'available' | 'pre_order' | 'coming_soon' | 'sold_out';
type InstallationType = 'wall_mounted' | 'floor_standing' | 'wall_insert' | 'ground_insert';
type AccessoryOption = { _id: string; name: string; slug: string };

type PromoType = 'percent' | 'amount';

type ProductRow = {
  _id: string;
  id: number;
  name: string;
  slug: string;
  model?: string;
  subtitle?: string;
  bestFor?: string;
  lockerCount?: number;
  availability?: Availability;
  priceLabel?: string;
  sortOrder?: number;
  features?: FeatureRow[];
  price: number;
  customColorPrice?: number;
  customColorPriceTwoWay?: number;
  priceTwoWay?: number;
  stripePriceId?: string;
  stripePriceIdTwoWay?: string;
  discountPrice?: number;
  discountPriceTwoWay?: number;
  discountPriceId?: string;
  discountPriceIdTwoWay?: string;
  promoCode?: string;
  promoType?: PromoType;
  promoValue?: number;
  promoActive?: boolean;
  promoFreeInstallation?: boolean;
  depositPriceId?: string;
  depositPriceIdTwoWay?: string;
  customColorPriceId?: string;
  customColorPriceIdTwoWay?: string;
  status: boolean;
  stock?: number;
  stockTwoWay?: number;
  showOneWay?: boolean;
  showTwoWay?: boolean;
  hasTypes?: boolean;
  customColor?: boolean;
  customColorImage?: string;
  image?: string;
  bannerImage?: string;
  bannerImageMobile?: string;
  instructionGuide?: string;
  description?: string;
  mobileSliders?: string[];
  tags?: string[];
  tagKeys?: string[];
  comes?: string[];
  comesKeys?: string[];
  specifications?: SpecRow[];
  faqs?: FaqRow[];
  accessories?: string[];
  carouselImages?: string[];
  colorImages?: Partial<ColorRow>[];
  accessTypes?: Partial<ColorRow>[];
  payments?: string[];
  installationTypes?: InstallationType[];
  seo?: SeoForm;
};

type FormState = {
  name: string;
  slug: string;
  model: string;
  subtitle: string;
  bestFor: string;
  lockerCount: string;
  availability: Availability;
  priceLabel: string;
  sortOrder: string;
  features: FeatureRow[];
  price: string;
  customColorPrice: string;
  customColorPriceTwoWay: string;
  priceTwoWay: string;
  stripePriceId: string;
  stripePriceIdTwoWay: string;
  discountPrice: string;
  discountPriceTwoWay: string;
  discountPriceId: string;
  discountPriceIdTwoWay: string;
  promoCode: string;
  promoType: PromoType;
  promoValue: string;
  promoActive: boolean;
  promoFreeInstallation: boolean;
  depositPriceId: string;
  depositPriceIdTwoWay: string;
  customColorPriceId: string;
  customColorPriceIdTwoWay: string;
  status: boolean;
  stock: string;
  stockTwoWay: string;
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
  comes: string[];
  accessories: string[];
  carouselImages: string[];
  specifications: SpecRow[];
  faqs: FaqRow[];
  colorImages: ColorRow[];
  accessTypes: ColorRow[];
  payments: string[];
  installationTypes: InstallationType[];
  seo: SeoForm;
};

const PAGE_SIZE = 12;
const PAYMENT_OPTIONS = ['depositPayment', 'cardPayment'] as const;
const INSTALLATION_OPTIONS: { key: InstallationType; label: string }[] = [
  { key: 'floor_standing', label: 'Floor Standing' },
  { key: 'wall_mounted', label: 'Wall Mount' },
  { key: 'wall_insert', label: 'Wall Insert' },
  { key: 'ground_insert', label: 'Ground Insert' },
];
const DEFAULT_INSTALLATION_TYPES: InstallationType[] = ['wall_mounted', 'floor_standing', 'wall_insert'];
const AVAILABILITY_OPTIONS: { key: Availability; label: string }[] = [
  { key: 'available', label: 'Available' },
  { key: 'pre_order', label: 'Pre-order' },
  { key: 'coming_soon', label: 'Coming soon' },
  { key: 'sold_out', label: 'Sold out' },
];
const emptyFeature: FeatureRow = { title: '', description: '', icon: '' };
const emptyPart: ColorPartRow = { name: '', color: '' };
const emptySpec: SpecRow = { key: '', value: '' };
const emptyFaq: FaqRow = { question: '', answer: '' };
const emptyColor: ColorRow = { name: '', key: '', image: '', color: '', note: '', parts: [] };

const emptyForm: FormState = {
  name: '',
  slug: '',
  model: '',
  subtitle: '',
  bestFor: '',
  lockerCount: '1',
  availability: 'available',
  priceLabel: '',
  sortOrder: '',
  features: [],
  price: '',
  customColorPrice: '',
  customColorPriceTwoWay: '',
  priceTwoWay: '',
  stripePriceId: '',
  stripePriceIdTwoWay: '',
  discountPrice: '',
  discountPriceTwoWay: '',
  discountPriceId: '',
  discountPriceIdTwoWay: '',
  promoCode: '',
  promoType: 'percent',
  promoValue: '',
  promoActive: false,
  promoFreeInstallation: false,
  depositPriceId: '',
  depositPriceIdTwoWay: '',
  customColorPriceId: '',
  customColorPriceIdTwoWay: '',
  status: true,
  stock: '',
  stockTwoWay: '',
  showOneWay: true,
  showTwoWay: true,
  hasTypes: false,
  customColor: false,
  customColorImage: '',
  image: '',
  bannerImage: '',
  bannerImageMobile: '',
  instructionGuide: '',
  description: '',
  mobileSliders: [],
  tags: [],
  comes: [],
  accessories: [],
  carouselImages: [],
  specifications: [],
  faqs: [],
  colorImages: [],
  accessTypes: [],
  payments: ['depositPayment', 'cardPayment'],
  installationTypes: DEFAULT_INSTALLATION_TYPES,
  seo: emptySeo,
};

function formatPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return formatUsd(value);
}

function formatTypeStock(row: ProductRow) {
  const one = row.showOneWay === false ? '—' : String(row.stock ?? 0);
  const two = row.showTwoWay === false ? '—' : String(row.stockTwoWay ?? 0);
  return `${one} / ${two}`;
}

function trimValues(values: string[]) {
  return values.map((row) => row.trim()).filter(Boolean);
}

function lastFilled(values: string[]) {
  if (!values.length) return true;
  return Boolean(values[values.length - 1].trim());
}

function tryAddRow(ready: boolean, add: () => void) {
  if (!ready) {
    toast.error('Fill the current row before adding another');
    return;
  }
  add();
}

function ValueList({
  title,
  addLabel,
  placeholder,
  values,
  onChange,
  onAdd,
}: {
  title: string;
  addLabel: string;
  placeholder: string;
  values: string[];
  onChange: (values: string[]) => void;
  onAdd: () => void;
}) {
  const canAdd = lastFilled(values);
  return (
    <section className="product-form-section">
      <div className="product-form-section-head">
        <h3>{title}</h3>
        <button
          type="button"
          className="secondary btn-compact"
          onClick={() => tryAddRow(canAdd, onAdd)}
        >
          {addLabel}
        </button>
      </div>
      {values.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        values.map((value, index) => (
          <div key={`${title}-${index}`} className="product-repeat-row product-repeat-row-single">
            <input
              placeholder={placeholder}
              value={value}
              onChange={(e) => {
                const next = [...values];
                next[index] = e.target.value;
                onChange(next);
              }}
            />
            <button
              type="button"
              className="secondary btn-compact"
              onClick={() => onChange(values.filter((_, i) => i !== index))}
            >
              Remove
            </button>
          </div>
        ))
      )}
    </section>
  );
}

function AccessoryList({
  values,
  options,
  onChange,
  onAdd,
}: {
  values: string[];
  options: AccessoryOption[];
  onChange: (next: string[]) => void;
  onAdd: () => void;
}) {
  const canAdd = lastFilled(values);
  return (
    <section className="product-form-section">
      <div className="product-form-section-head">
        <h3>Accessories</h3>
        <button type="button" className="secondary btn-compact" onClick={() => tryAddRow(canAdd, onAdd)}>
          Add accessory
        </button>
      </div>
      {options.length === 0 ? (
        <p className="muted">
          No accessories yet.{' '}
          <Link to="/accessories">Create accessories</Link> first, then select them here.
        </p>
      ) : values.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        values.map((value, index) => {
          const taken = new Set(values.filter((_, i) => i !== index));
          const available = options.filter((item) => item.slug === value || !taken.has(item.slug));
          const missing = value && !options.some((item) => item.slug === value);
          return (
            <div key={`accessory-${index}`} className="product-repeat-row product-repeat-row-1">
              <select
                value={value}
                onChange={(e) => {
                  const next = [...values];
                  next[index] = e.target.value;
                  onChange(next);
                }}
              >
                <option value="">Select accessory</option>
                {missing ? <option value={value}>{value}</option> : null}
                {available.map((item) => (
                  <option key={item._id} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => onChange(values.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          );
        })
      )}
    </section>
  );
}

function availabilityLabel(value?: Availability) {
  return AVAILABILITY_OPTIONS.find((option) => option.key === value)?.label || 'Available';
}

function colorFromApi(row: Partial<ColorRow>): ColorRow {
  return {
    name: row.name || '',
    key: row.key || '',
    image: row.image || '',
    color: row.color || '',
    note: row.note || '',
    parts: (row.parts || []).map((part) => ({ name: part.name || '', color: part.color || '' })),
  };
}

function int(value: string, fallback = 0) {
  const n = Math.round(Number(value));
  return value.trim() !== '' && Number.isFinite(n) ? n : fallback;
}

function num(value: string) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function specFromApi(spec: SpecRow & { label?: string; labelKey?: string }): SpecRow {
  return {
    key: spec.key || spec.label || spec.labelKey || '',
    value: spec.value || '',
  };
}

function formFromRow(row: ProductRow): FormState {
  return {
    name: row.name || '',
    slug: row.slug || '',
    model: row.model || '',
    subtitle: row.subtitle || '',
    bestFor: row.bestFor || '',
    lockerCount: String(row.lockerCount ?? 1),
    availability: row.availability || 'available',
    priceLabel: row.priceLabel || '',
    sortOrder: row.sortOrder ? String(row.sortOrder) : '',
    features: (row.features || []).map((feature) => ({
      title: feature.title || '',
      description: feature.description || '',
      icon: feature.icon || '',
    })),
    price: row.price ? String(row.price) : '',
    customColorPrice: row.customColorPrice ? String(row.customColorPrice) : '',
    customColorPriceTwoWay: row.customColorPriceTwoWay ? String(row.customColorPriceTwoWay) : '',
    priceTwoWay: row.priceTwoWay ? String(row.priceTwoWay) : '',
    stripePriceId: row.stripePriceId || '',
    stripePriceIdTwoWay: row.stripePriceIdTwoWay || '',
    discountPrice: row.discountPrice ? String(row.discountPrice) : '',
    discountPriceTwoWay: row.discountPriceTwoWay ? String(row.discountPriceTwoWay) : '',
    discountPriceId: row.discountPriceId || '',
    discountPriceIdTwoWay: row.discountPriceIdTwoWay || '',
    promoCode: row.promoCode || '',
    promoType: row.promoType === 'amount' ? 'amount' : 'percent',
    promoValue: row.promoValue ? String(row.promoValue) : '',
    promoActive: Boolean(row.promoActive),
    promoFreeInstallation: Boolean(row.promoFreeInstallation),
    depositPriceId: row.depositPriceId || '',
    depositPriceIdTwoWay: row.depositPriceIdTwoWay || '',
    customColorPriceId: row.customColorPriceId || '',
    customColorPriceIdTwoWay: row.customColorPriceIdTwoWay || '',
    status: row.status !== false,
    stock: row.stock != null ? String(row.stock) : '',
    stockTwoWay: row.stockTwoWay != null ? String(row.stockTwoWay) : '',
    showOneWay: row.showOneWay !== false,
    showTwoWay: row.showTwoWay !== false,
    hasTypes: Boolean(row.hasTypes),
    customColor: Boolean(row.customColor),
    customColorImage: row.customColorImage || '',
    image: row.image || '',
    bannerImage: row.bannerImage || '',
    bannerImageMobile: row.bannerImageMobile || '',
    instructionGuide: row.instructionGuide || '',
    description: row.description || '',
    mobileSliders: row.mobileSliders || [],
    tags: row.tags || [],
    comes: row.comes || [],
    accessories: row.accessories || [],
    carouselImages: row.carouselImages || [],
    specifications: (row.specifications || []).map(specFromApi),
    faqs: (row.faqs || []).map((row) => ({
      question: row.question || '',
      answer: row.answer || '',
    })),
    colorImages: (row.colorImages || []).map(colorFromApi),
    accessTypes: (row.accessTypes || []).map(colorFromApi),
    payments: row.payments?.length ? row.payments : ['depositPayment', 'cardPayment'],
    installationTypes: row.installationTypes?.length ? row.installationTypes : DEFAULT_INSTALLATION_TYPES,
    seo: seoFromRow(row.seo),
  };
}

function payloadFromForm(form: FormState) {
  const tags = trimValues(form.tags);
  const comes = trimValues(form.comes);
  const accessories = trimValues(form.accessories);
  const colorImages = form.colorImages
    .filter((row) => row.name || row.key || row.image)
    .map((row) => ({
      ...row,
      name: row.name.trim(),
      note: row.note.trim(),
      parts: row.parts
        .filter((part) => part.name.trim() || part.color.trim())
        .map((part) => ({ name: part.name.trim(), color: part.color.trim() })),
    }));
  const accessTypes = form.accessTypes
    .filter((row) => row.name.trim() || row.image.trim())
    .map((row) => ({
      ...row,
      name: row.name.trim(),
      key: row.name.trim(),
      color: '',
      parts: [],
    }));
  return {
    name: form.name.trim(),
    slug: form.slug.trim() || undefined,
    model: form.model.trim(),
    subtitle: form.subtitle.trim(),
    bestFor: form.bestFor.trim(),
    lockerCount: Math.max(0, int(form.lockerCount, 1)),
    availability: form.availability,
    priceLabel: form.priceLabel.trim(),
    sortOrder: int(form.sortOrder),
    features: form.features
      .filter((row) => row.title.trim())
      .map((row) => ({
        title: row.title.trim(),
        description: row.description.trim(),
        icon: row.icon.trim(),
      })),
    price: num(form.price),
    customColorPrice: num(form.customColorPrice),
    customColorPriceTwoWay: num(form.customColorPriceTwoWay),
    priceTwoWay: num(form.priceTwoWay),
    stripePriceId: form.stripePriceId.trim(),
    stripePriceIdTwoWay: form.stripePriceIdTwoWay.trim(),
    discountPrice: num(form.discountPrice),
    discountPriceTwoWay: num(form.discountPriceTwoWay),
    discountPriceId: form.discountPriceId.trim(),
    discountPriceIdTwoWay: form.discountPriceIdTwoWay.trim(),
    promoCode: form.promoCode.trim().toUpperCase(),
    promoType: form.promoType,
    // A free-installation promo only waives installation, so it carries no price discount.
    promoValue: form.promoFreeInstallation ? 0 : num(form.promoValue),
    promoActive: form.promoActive,
    promoFreeInstallation: form.promoFreeInstallation,
    depositPriceId: form.depositPriceId.trim(),
    depositPriceIdTwoWay: form.depositPriceIdTwoWay.trim(),
    customColorPriceId: form.customColorPriceId.trim(),
    customColorPriceIdTwoWay: form.customColorPriceIdTwoWay.trim(),
    status: form.status,
    stock: Math.round(num(form.stock)),
    stockTwoWay: Math.round(num(form.stockTwoWay)),
    showOneWay: form.showOneWay,
    showTwoWay: form.showTwoWay,
    hasTypes: form.hasTypes,
    customColor: form.customColor,
    customColorImage: form.customColor ? form.customColorImage.trim() : '',
    image: form.image.trim(),
    bannerImage: form.bannerImage.trim(),
    bannerImageMobile: form.bannerImageMobile.trim(),
    instructionGuide: form.instructionGuide.trim(),
    description: form.description.trim(),
    mobileSliders: form.mobileSliders,
    tags,
    tagKeys: tags,
    comes,
    comesKeys: comes,
    accessories,
    carouselImages: form.carouselImages,
    specifications: form.specifications
      .filter((row) => row.key.trim() || row.value.trim())
      .map((row) => ({
        key: row.key.trim(),
        value: row.value.trim(),
      })),
    faqs: form.faqs
      .filter((row) => row.question.trim() || row.answer.trim())
      .map((row) => ({
        question: row.question.trim(),
        answer: row.answer.trim(),
      })),
    colorImages,
    colorBanners: Object.fromEntries(colorImages.filter((row) => row.key && row.image).map((row) => [row.key, row.image])),
    accessTypes,
    accessTypeBanners: Object.fromEntries(accessTypes.filter((row) => row.key && row.image).map((row) => [row.key, row.image])),
    payments: form.payments,
    installationTypes: form.installationTypes,
    seo: seoPayload(form.seo),
  };
}

export function ProductsPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const canRead = isAdmin && can(user, 'products:read', 'products:manage', 'catalog:read', 'catalog:manage');
  const canCreate = can(user, 'products:create', 'products:manage', 'catalog:manage');
  const canUpdate = can(user, 'products:update', 'products:manage', 'catalog:manage');
  const canDelete = can(user, 'products:delete', 'products:manage', 'catalog:manage');
  const canWrite = canCreate || canUpdate || canDelete;

  const [items, setItems] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [catalogModels, setCatalogModels] = useState<string[]>([]);
  const [catalogAccessories, setCatalogAccessories] = useState<AccessoryOption[]>([]);
  const [newModel, setNewModel] = useState('');
  const [modelPopup, setModelPopup] = useState(false);
  const [modelBusy, setModelBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, models, accessories] = await Promise.all([
        api<{ data: ProductRow[] }>('/products'),
        api<{ data: string[] }>('/products/models').catch(() => ({ data: [] as string[] })),
        api<{ data: AccessoryOption[] }>('/accessories').catch(() => ({ data: [] as AccessoryOption[] })),
      ]);
      setItems(Array.isArray(res.data) ? res.data : []);
      setCatalogModels(Array.isArray(models.data) ? models.data : []);
      setCatalogAccessories(Array.isArray(accessories.data) ? accessories.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load products');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canRead) load();
  }, [canRead, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        (row.slug || '').toLowerCase().includes(q) ||
        (row.model || '').toLowerCase().includes(q) ||
        (row.description || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const stats = useMemo(() => {
    const live = items.filter((p) => p.status).length;
    return [
      { label: 'Products', value: String(items.length) },
      { label: 'On website', value: String(live) },
      { label: 'Hidden', value: String(items.length - live) },
    ];
  }, [items]);

  const modelOptions = useMemo(() => {
    const names = new Set(catalogModels.map((name) => name.trim()).filter(Boolean));
    const current = form.model.trim();
    if (current) names.add(current);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [catalogModels, form.model]);

  async function addModel() {
    const model = newModel.trim();
    if (!model) {
      toast.error('Enter a model name');
      return;
    }
    setModelBusy(true);
    try {
      await api('/products/models', { method: 'POST', json: { name: model } });
      setCatalogModels((prev) => (prev.includes(model) ? prev : [...prev, model].sort((a, b) => a.localeCompare(b))));
      setForm((prev) => ({ ...prev, model }));
      setNewModel('');
      toast.success('Model added');
    } catch (err: any) {
      if (/already exists/i.test(err.message || '')) {
        setCatalogModels((prev) => (prev.includes(model) ? prev : [...prev, model].sort((a, b) => a.localeCompare(b))));
        setForm((prev) => ({ ...prev, model }));
        setNewModel('');
      } else {
        toast.error(err.message || 'Could not add model');
      }
    } finally {
      setModelBusy(false);
    }
  }

  async function deleteModel(model: string) {
    setModelBusy(true);
    try {
      await api(`/products/models/${encodeURIComponent(model)}`, { method: 'DELETE' });
      setCatalogModels((prev) => prev.filter((name) => name !== model));
      setForm((prev) => (prev.model === model ? { ...prev, model: '' } : prev));
      toast.success('Model deleted');
    } catch (err: any) {
      toast.error(err.message || 'Could not delete model');
    } finally {
      setModelBusy(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMode('create');
  }

  function openEdit(row: ProductRow) {
    setEditing(row);
    setForm(formFromRow(row));
    setMode('edit');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.showOneWay && !form.showTwoWay) {
      toast.error('Show at least one type on the website (On Wall or Wall Insert).');
      return;
    }
    setSaving(true);
    try {
      const payload = payloadFromForm(form);
      if (mode === 'edit' && editing) {
        await api(`/products/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('Product updated');
      } else {
        await api('/products', { method: 'POST', json: payload });
        toast.success('Product created');
      }
      setMode('closed');
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not save product');
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebsite(row: ProductRow) {
    setBusyId(row._id);
    try {
      await api(`/products/${row._id}`, {
        method: 'PATCH',
        json: { status: !row.status },
      });
      toast.success(row.status ? 'Hidden from website' : 'Now showing on website');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update product');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: ProductRow) {
    if (!window.confirm(`Delete “${row.name}”? It will disappear from the website.`)) return;
    setBusyId(row._id);
    try {
      await api(`/products/${row._id}`, { method: 'DELETE' });
      toast.success('Product deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete product');
    } finally {
      setBusyId(null);
    }
  }

  if (!canRead) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website catalog</p>
          <h1 className="adm-title">Products</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canCreate && (
            <button type="button" onClick={openCreate}>
              New product
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>All products</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search products…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search products"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No products"
            body={canCreate ? 'Add a product to show it on the website.' : 'Nothing to show yet.'}
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Slug</th>
                  <th>Model</th>
                  <th>Price</th>
                  <th>Qty (On Wall / Wall Insert)</th>
                  <th>Website</th>
                  {canWrite ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <div className="product-name-cell">
                        {row.image ? <CatalogThumb src={row.image} /> : null}
                        <div>
                          <strong>{row.name}</strong>
                          <div className="muted">
                            {row.subtitle ? `${row.subtitle} · ` : ''}#{row.id}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code>{row.slug}</code>
                    </td>
                    <td>{row.model || '—'}</td>
                    <td>{row.price > 0 ? formatPrice(row.price) : row.priceLabel || '—'}</td>
                    <td>{formatTypeStock(row)}</td>
                    <td>
                      <span className={`adm-status ${row.status ? 'on' : 'off'}`}>
                        {row.status ? 'Published' : 'Hidden'}
                      </span>
                      {row.availability && row.availability !== 'available' ? (
                        <div className="muted">{availabilityLabel(row.availability)}</div>
                      ) : null}
                    </td>
                    {canWrite ? (
                      <td>
                        <div className="adm-row-actions">
                          {canUpdate && (
                            <button type="button" className="secondary btn-compact" onClick={() => openEdit(row)}>
                              Edit
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              className="secondary btn-compact"
                              disabled={busyId === row._id}
                              onClick={() => toggleWebsite(row)}
                            >
                              {row.status ? 'Hide' : 'Publish'}
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="danger btn-compact"
                              disabled={busyId === row._id}
                              onClick={() => remove(row)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pageCount > 1 ? (
          <div className="adm-pagination">
            <button
              type="button"
              className="secondary btn-compact"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} / {pageCount}
            </span>
            <button
              type="button"
              className="secondary btn-compact"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </section>

      <AdminModal
        open={mode !== 'closed'}
        title={mode === 'edit' ? 'Edit product' : 'New product'}
        closeOnBackdrop={false}
        onClose={() => {
          if (modelPopup) {
            setModelPopup(false);
            return;
          }
          setMode('closed');
        }}
        size="xl"
      >
        <form className="stack product-form" onSubmit={save}>
          <section className="product-form-section">
            <h3>Basics</h3>
            <div className="adm-form-grid">
              <label className="field">
                <span>Name</span>
                <input
                  required
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Product name"
                />
              </label>
              <label className="field">
                <span>Slug</span>
                <input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="product-slug"
                />
              </label>
              <label className="field">
                <span>Model</span>
                <div className="product-model-row">
                  <select value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })}>
                    <option value="">Select model</option>
                    {modelOptions.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => {
                      setNewModel('');
                      setModelPopup(true);
                    }}
                  >
                    Manage
                  </button>
                </div>
              </label>
              <label className="field">
                <span>Subtitle</span>
                <input
                  value={form.subtitle}
                  maxLength={120}
                  onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="e.g. Dual-Vault Tower"
                />
              </label>
              <label className="field">
                <span>Best for</span>
                <input
                  value={form.bestFor}
                  maxLength={200}
                  onChange={(e) => setForm({ ...form, bestFor: e.target.value })}
                  placeholder="e.g. Large households / businesses"
                />
              </label>
              <label className="field">
                <span>Lockers</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  value={form.lockerCount}
                  onChange={(e) => setForm({ ...form, lockerCount: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Availability</span>
                <select
                  value={form.availability}
                  onChange={(e) => setForm({ ...form, availability: e.target.value as Availability })}
                >
                  {AVAILABILITY_OPTIONS.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Price label</span>
                <input
                  value={form.priceLabel}
                  maxLength={120}
                  onChange={(e) => setForm({ ...form, priceLabel: e.target.value })}
                  placeholder="Price coming soon"
                />
              </label>
              <label className="field">
                <span>Menu order</span>
                <input
                  type="number"
                  step={1}
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                  placeholder="1"
                />
              </label>
            </div>
            <p className="product-form-hint">
              The price label is shown on the website while the price is 0. Menu order sets the order of
              products in the website menu and lists (lowest first).
            </p>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Product description shown on the website"
              />
            </label>
            <div className="product-form-checks">
              <label className="field-check">
                <input
                  type="checkbox"
                  checked={form.hasTypes}
                  onChange={(e) => setForm({ ...form, hasTypes: e.target.checked })}
                />
                <span>Has types</span>
              </label>
              <label className="field-check">
                <input
                  type="checkbox"
                  checked={form.customColor}
                  onChange={(e) => setForm({ ...form, customColor: e.target.checked })}
                />
                <span>Custom color</span>
              </label>
            </div>
            {form.customColor ? (
              <ProductImageField
                label="Custom color image"
                value={form.customColorImage}
                onChange={(customColorImage) => setForm({ ...form, customColorImage })}
              />
            ) : null}
          </section>

          <section className="product-form-section">
            <h3>On Wall / Wall Insert</h3>
            <p className="product-form-hint">
              Each type has its own quantity. Uncheck a type to hide it on the website — for example
              Wall Insert only, with no On Wall option.
            </p>
            <div className="product-type-grid">
              <div className={`product-type-card${form.showOneWay ? '' : ' is-off'}`}>
                <div className="product-type-card-head">
                  <strong>On Wall</strong>
                  <label className="field-check">
                    <input
                      type="checkbox"
                      checked={form.showOneWay}
                      onChange={(e) => setForm({ ...form, showOneWay: e.target.checked })}
                    />
                    <span>Show on website</span>
                  </label>
                </div>
                <label className="field">
                  <span>Quantity</span>
                  <input
                    type="number"
                    min={0}
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    placeholder="On Wall quantity"
                  />
                </label>
                <label className="field">
                  <span>Price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="On Wall price"
                  />
                </label>
                <label className="field">
                  <span>Stripe price ID</span>
                  <input
                    value={form.stripePriceId}
                    onChange={(e) => setForm({ ...form, stripePriceId: e.target.value })}
                    placeholder="Stripe On Wall price ID"
                  />
                </label>
                <label className="field">
                  <span>Discount price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.discountPrice}
                    onChange={(e) => setForm({ ...form, discountPrice: e.target.value })}
                    placeholder="On Wall discount price"
                  />
                </label>
                <label className="field">
                  <span>Discount price ID</span>
                  <input
                    value={form.discountPriceId}
                    onChange={(e) => setForm({ ...form, discountPriceId: e.target.value })}
                    placeholder="Stripe On Wall discount ID"
                  />
                </label>
                <label className="field">
                  <span>Deposit price ID</span>
                  <input
                    value={form.depositPriceId}
                    onChange={(e) => setForm({ ...form, depositPriceId: e.target.value })}
                    placeholder="Stripe On Wall deposit ID"
                  />
                </label>
                <label className="field">
                  <span>Custom color price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.customColorPrice}
                    onChange={(e) => setForm({ ...form, customColorPrice: e.target.value })}
                    placeholder="On Wall custom color price"
                  />
                </label>
                <label className="field">
                  <span>Custom color price ID</span>
                  <input
                    value={form.customColorPriceId}
                    onChange={(e) => setForm({ ...form, customColorPriceId: e.target.value })}
                    placeholder="Stripe On Wall custom color ID"
                  />
                </label>
              </div>
              <div className={`product-type-card${form.showTwoWay ? '' : ' is-off'}`}>
                <div className="product-type-card-head">
                  <strong>Wall Insert</strong>
                  <label className="field-check">
                    <input
                      type="checkbox"
                      checked={form.showTwoWay}
                      onChange={(e) => setForm({ ...form, showTwoWay: e.target.checked })}
                    />
                    <span>Show on website</span>
                  </label>
                </div>
                <label className="field">
                  <span>Quantity</span>
                  <input
                    type="number"
                    min={0}
                    value={form.stockTwoWay}
                    onChange={(e) => setForm({ ...form, stockTwoWay: e.target.value })}
                    placeholder="Wall Insert quantity"
                  />
                </label>
                <label className="field">
                  <span>Price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.priceTwoWay}
                    onChange={(e) => setForm({ ...form, priceTwoWay: e.target.value })}
                    placeholder="Wall Insert price"
                  />
                </label>
                <label className="field">
                  <span>Stripe price ID</span>
                  <input
                    value={form.stripePriceIdTwoWay}
                    onChange={(e) => setForm({ ...form, stripePriceIdTwoWay: e.target.value })}
                    placeholder="Stripe Wall Insert price ID"
                  />
                </label>
                <label className="field">
                  <span>Discount price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.discountPriceTwoWay}
                    onChange={(e) => setForm({ ...form, discountPriceTwoWay: e.target.value })}
                    placeholder="Wall Insert discount price"
                  />
                </label>
                <label className="field">
                  <span>Discount price ID</span>
                  <input
                    value={form.discountPriceIdTwoWay}
                    onChange={(e) => setForm({ ...form, discountPriceIdTwoWay: e.target.value })}
                    placeholder="Stripe Wall Insert discount ID"
                  />
                </label>
                <label className="field">
                  <span>Deposit price ID</span>
                  <input
                    value={form.depositPriceIdTwoWay}
                    onChange={(e) => setForm({ ...form, depositPriceIdTwoWay: e.target.value })}
                    placeholder="Stripe Wall Insert deposit ID"
                  />
                </label>
                <label className="field">
                  <span>Custom color price</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.customColorPriceTwoWay}
                    onChange={(e) => setForm({ ...form, customColorPriceTwoWay: e.target.value })}
                    placeholder="Wall Insert custom color price"
                  />
                </label>
                <label className="field">
                  <span>Custom color price ID</span>
                  <input
                    value={form.customColorPriceIdTwoWay}
                    onChange={(e) => setForm({ ...form, customColorPriceIdTwoWay: e.target.value })}
                    placeholder="Stripe Wall Insert custom color ID"
                  />
                </label>
              </div>
            </div>
          </section>

          <section className="product-form-section">
            <h3>Promo code</h3>
            <p className="product-form-hint">
              Customers enter this code in the website cart. Without a fee waiver it takes the % or USD
              amount off this product's price (the discount price when one is set), on On Wall and Wall
              Insert, but not custom color, accessories or shipping. With a fee waiver it only waives the
              Wall Insert add-on fee, and the product price stays the same. The same code can be set on
              several products; each product uses its own settings here.
            </p>
            <div className="adm-form-grid">
              <label className="field">
                <span>Code</span>
                <input
                  value={form.promoCode}
                  onChange={(e) => setForm({ ...form, promoCode: e.target.value.toUpperCase() })}
                  placeholder="e.g. SUMMER10"
                  maxLength={40}
                  pattern="[A-Za-z0-9_\-]{3,40}"
                  title="3-40 letters, digits, - or _"
                />
              </label>
              {!form.promoFreeInstallation ? (
                <>
                  <label className="field">
                    <span>Discount type</span>
                    <select
                      value={form.promoType}
                      onChange={(e) => setForm({ ...form, promoType: e.target.value as PromoType })}
                    >
                      <option value="percent">Percentage (%)</option>
                      <option value="amount">Amount (USD)</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>{form.promoType === 'percent' ? 'Discount (%)' : 'Discount (USD)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={form.promoType === 'percent' ? 100 : undefined}
                      step="0.01"
                      value={form.promoValue}
                      onChange={(e) => setForm({ ...form, promoValue: e.target.value })}
                      placeholder={form.promoType === 'percent' ? 'e.g. 10' : 'e.g. 200'}
                    />
                  </label>
                </>
              ) : null}
            </div>
            <div className="product-form-checks">
              <label className="field-check">
                <input
                  type="checkbox"
                  checked={form.promoActive}
                  onChange={(e) => setForm({ ...form, promoActive: e.target.checked })}
                />
                <span>Promo code active</span>
              </label>
              <label className="field-check">
                <input
                  type="checkbox"
                  checked={form.promoFreeInstallation}
                  onChange={(e) => setForm({ ...form, promoFreeInstallation: e.target.checked })}
                />
                <span>Fee waiver only (waives the Wall Insert add-on fee)</span>
              </label>
            </div>
          </section>

          <section className="product-form-section">
            <h3>Instruction guide</h3>
            <p className="product-form-hint">PDF only. Shown on the website as the product instruction guide.</p>
            <ProductPdfField
              label="Instruction guide"
              value={form.instructionGuide}
              onChange={(instructionGuide) => setForm({ ...form, instructionGuide })}
            />
          </section>

          <section className="product-form-section">
            <h3>Payments</h3>
            <div className="product-form-checks">
              {PAYMENT_OPTIONS.map((option) => (
                <label key={option} className="field-check">
                  <input
                    type="checkbox"
                    checked={form.payments.includes(option)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        payments: e.target.checked
                          ? [...form.payments, option]
                          : form.payments.filter((p) => p !== option),
                      })
                    }
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="product-form-section">
            <h3>Mounting type</h3>
            <div className="product-form-checks">
              {INSTALLATION_OPTIONS.map((option) => (
                <label key={option.key} className="field-check">
                  <input
                    type="checkbox"
                    checked={form.installationTypes.includes(option.key)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        installationTypes: e.target.checked
                          ? [...form.installationTypes, option.key]
                          : form.installationTypes.filter((value) => value !== option.key),
                      })
                    }
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="product-form-section">
            <h3>Images</h3>
            <div className="product-media-primary">
              <ProductImageField
                label="Card"
                value={form.image}
                onChange={(image) => setForm({ ...form, image })}
              />
              <ProductImageField
                label="Banner"
                value={form.bannerImage}
                onChange={(bannerImage) => setForm({ ...form, bannerImage })}
              />
              <ProductImageField
                label="Mobile banner"
                value={form.bannerImageMobile}
                onChange={(bannerImageMobile) => setForm({ ...form, bannerImageMobile })}
              />
            </div>
            <ProductImageList
              label="Carousel"
              values={form.carouselImages}
              onChange={(carouselImages) => setForm({ ...form, carouselImages })}
            />
            <ProductImageList
              label="Mobile sliders"
              values={form.mobileSliders}
              onChange={(mobileSliders) => setForm({ ...form, mobileSliders })}
            />
          </section>

          <ValueList
            title="Tags"
            addLabel="Add tag"
            placeholder="Tag"
            values={form.tags}
            onAdd={() => setForm((prev) => ({ ...prev, tags: [...prev.tags, ''] }))}
            onChange={(tags) => setForm((prev) => ({ ...prev, tags }))}
          />
          <ValueList
            title="Comes with"
            addLabel="Add comes"
            placeholder="Comes with"
            values={form.comes}
            onAdd={() => setForm((prev) => ({ ...prev, comes: [...prev.comes, ''] }))}
            onChange={(comes) => setForm((prev) => ({ ...prev, comes }))}
          />
          <AccessoryList
            values={form.accessories}
            options={catalogAccessories}
            onAdd={() => setForm((prev) => ({ ...prev, accessories: [...prev.accessories, ''] }))}
            onChange={(accessories) => setForm((prev) => ({ ...prev, accessories }))}
          />

          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>Specifications</h3>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => {
                  const last = form.specifications[form.specifications.length - 1];
                  tryAddRow(
                    !last || Boolean(last.key.trim() && last.value.trim()),
                    () =>
                      setForm((prev) => ({
                        ...prev,
                        specifications: [...prev.specifications, { ...emptySpec }],
                      }))
                  );
                }}
              >
                Add spec
              </button>
            </div>
            {form.specifications.length === 0 ? (
              <p className="muted">No specifications yet.</p>
            ) : (
              form.specifications.map((row, index) => (
                <div key={`spec-${index}`} className="product-color-block">
                  <div className="product-repeat-row product-repeat-row-2">
                    <input
                      placeholder="Key"
                      value={row.key}
                      onChange={(e) => {
                        const next = [...form.specifications];
                        next[index] = { ...row, key: e.target.value };
                        setForm({ ...form, specifications: next });
                      }}
                    />
                    <input
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) => {
                        const next = [...form.specifications];
                        next[index] = { ...row, value: e.target.value };
                        setForm({ ...form, specifications: next });
                      }}
                    />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() =>
                        setForm({
                          ...form,
                          specifications: form.specifications.filter((_, i) => i !== index),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>Colors</h3>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => {
                  const last = form.colorImages[form.colorImages.length - 1];
                  tryAddRow(
                    !last || Boolean(last.name.trim() || last.key.trim() || last.image.trim()),
                    () =>
                      setForm((prev) => ({ ...prev, colorImages: [...prev.colorImages, { ...emptyColor }] }))
                  );
                }}
              >
                Add color
              </button>
            </div>
            {form.colorImages.length === 0 ? (
              <p className="muted">No colors yet. colorBanners are generated from these rows.</p>
            ) : (
              form.colorImages.map((row, index) => (
                <div key={`color-${index}`} className="product-color-block">
                  <div className="product-repeat-row product-repeat-row-4">
                    <input
                      placeholder="Color name"
                      value={row.name}
                      onChange={(e) => {
                        const next = [...form.colorImages];
                        next[index] = { ...row, name: e.target.value };
                        setForm({ ...form, colorImages: next });
                      }}
                    />
                    <input
                      placeholder="Color key"
                      value={row.key}
                      onChange={(e) => {
                        const next = [...form.colorImages];
                        next[index] = { ...row, key: e.target.value };
                        setForm({ ...form, colorImages: next });
                      }}
                    />
                    <input
                      placeholder="Hex color"
                      value={row.color}
                      onChange={(e) => {
                        const next = [...form.colorImages];
                        next[index] = { ...row, color: e.target.value };
                        setForm({ ...form, colorImages: next });
                      }}
                    />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() =>
                        setForm({
                          ...form,
                          colorImages: form.colorImages.filter((_, i) => i !== index),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                  <div className="product-repeat-row product-repeat-row-single">
                    <input
                      placeholder="Note, e.g. Included or Made to order"
                      maxLength={120}
                      value={row.note}
                      onChange={(e) => {
                        const next = [...form.colorImages];
                        next[index] = { ...row, note: e.target.value };
                        setForm({ ...form, colorImages: next });
                      }}
                    />
                  </div>
                  <div className="product-form-section-head">
                    <span className="muted">Part colors (finish configurator)</span>
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() => {
                        const last = row.parts[row.parts.length - 1];
                        tryAddRow(!last || Boolean(last.name.trim()), () => {
                          const next = [...form.colorImages];
                          next[index] = { ...row, parts: [...row.parts, { ...emptyPart, color: row.color }] };
                          setForm({ ...form, colorImages: next });
                        });
                      }}
                    >
                      Add part
                    </button>
                  </div>
                  {row.parts.map((part, partIndex) => {
                    const setPart = (patch: Partial<ColorPartRow>) => {
                      const parts = [...row.parts];
                      parts[partIndex] = { ...part, ...patch };
                      const next = [...form.colorImages];
                      next[index] = { ...row, parts };
                      setForm({ ...form, colorImages: next });
                    };
                    return (
                      <div key={`color-${index}-part-${partIndex}`} className="product-repeat-row product-repeat-row-4">
                        <input
                          placeholder="Part, e.g. Body or Locker door"
                          value={part.name}
                          onChange={(e) => setPart({ name: e.target.value })}
                        />
                        <input
                          type="color"
                          aria-label="Part color"
                          value={/^#[0-9a-f]{6}$/i.test(part.color) ? part.color : '#000000'}
                          onChange={(e) => setPart({ color: e.target.value.toUpperCase() })}
                        />
                        <input
                          placeholder="#232929"
                          value={part.color}
                          onChange={(e) => setPart({ color: e.target.value })}
                        />
                        <button
                          type="button"
                          className="secondary btn-compact"
                          onClick={() => {
                            const next = [...form.colorImages];
                            next[index] = { ...row, parts: row.parts.filter((_, i) => i !== partIndex) };
                            setForm({ ...form, colorImages: next });
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                  <ProductImageField
                    label="Color image"
                    value={row.image}
                    compact
                    onChange={(image) => {
                      const next = [...form.colorImages];
                      next[index] = { ...row, image };
                      setForm({ ...form, colorImages: next });
                    }}
                  />
                </div>
              ))
            )}
          </section>

          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>Access Type</h3>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => {
                  const last = form.accessTypes[form.accessTypes.length - 1];
                  tryAddRow(
                    !last || Boolean(last.name.trim() || last.image.trim()),
                    () =>
                      setForm((prev) => ({ ...prev, accessTypes: [...prev.accessTypes, { ...emptyColor }] }))
                  );
                }}
              >
                Add access type
              </button>
            </div>
            {form.accessTypes.length === 0 ? (
              <p className="muted">No access types yet.</p>
            ) : (
              form.accessTypes.map((row, index) => (
                <div key={`access-${index}`} className="product-color-block">
                  <div className="product-repeat-row product-repeat-row-single">
                    <input
                      placeholder="Name"
                      value={row.name}
                      onChange={(e) => {
                        const next = [...form.accessTypes];
                        next[index] = { ...row, name: e.target.value };
                        setForm({ ...form, accessTypes: next });
                      }}
                    />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() =>
                        setForm({
                          ...form,
                          accessTypes: form.accessTypes.filter((_, i) => i !== index),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                  <ProductImageField
                    label="Access type image"
                    value={row.image}
                    compact
                    onChange={(image) => {
                      const next = [...form.accessTypes];
                      next[index] = { ...row, image };
                      setForm({ ...form, accessTypes: next });
                    }}
                  />
                </div>
              ))
            )}
          </section>

          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>Connected features</h3>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => {
                  const last = form.features[form.features.length - 1];
                  tryAddRow(
                    !last || Boolean(last.title.trim()),
                    () => setForm((prev) => ({ ...prev, features: [...prev.features, { ...emptyFeature }] }))
                  );
                }}
              >
                Add feature
              </button>
            </div>
            <p className="product-form-hint">App features shown on the product page, e.g. Notifications, Family Sharing, Live Preview.</p>
            {form.features.length === 0 ? (
              <p className="muted">No features yet.</p>
            ) : (
              form.features.map((row, index) => {
                const setFeature = (patch: Partial<FeatureRow>) => {
                  const next = [...form.features];
                  next[index] = { ...row, ...patch };
                  setForm({ ...form, features: next });
                };
                const move = (to: number) => {
                  const next = [...form.features];
                  const [item] = next.splice(index, 1);
                  next.splice(to, 0, item);
                  setForm({ ...form, features: next });
                };
                return (
                  <div key={`feature-${index}`} className="product-faq-row">
                    <div className="product-faq-fields">
                      <input
                        placeholder="Title"
                        maxLength={120}
                        value={row.title}
                        onChange={(e) => setFeature({ title: e.target.value })}
                      />
                      <textarea
                        rows={2}
                        placeholder="Description"
                        maxLength={1000}
                        value={row.description}
                        onChange={(e) => setFeature({ description: e.target.value })}
                      />
                      <input
                        placeholder="Icon name or image path (optional)"
                        value={row.icon}
                        onChange={(e) => setFeature({ icon: e.target.value })}
                      />
                    </div>
                    <div className="adm-row-actions">
                      <button
                        type="button"
                        className="secondary btn-compact"
                        disabled={index === 0}
                        onClick={() => move(index - 1)}
                        aria-label="Move up"
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="secondary btn-compact"
                        disabled={index === form.features.length - 1}
                        onClick={() => move(index + 1)}
                        aria-label="Move down"
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className="secondary btn-compact"
                        onClick={() => setForm({ ...form, features: form.features.filter((_, i) => i !== index) })}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>FAQs</h3>
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => {
                  const last = form.faqs[form.faqs.length - 1];
                  tryAddRow(
                    !last || Boolean(last.question.trim() && last.answer.trim()),
                    () => setForm((prev) => ({ ...prev, faqs: [...prev.faqs, { ...emptyFaq }] }))
                  );
                }}
              >
                Add FAQ
              </button>
            </div>
            {form.faqs.length === 0 ? (
              <p className="muted">No FAQs yet.</p>
            ) : (
              form.faqs.map((row, index) => (
                <div key={`faq-${index}`} className="product-faq-row">
                  <div className="product-faq-fields">
                    <input
                      placeholder="Question"
                      value={row.question}
                      onChange={(e) => {
                        const next = [...form.faqs];
                        next[index] = { ...row, question: e.target.value };
                        setForm({ ...form, faqs: next });
                      }}
                    />
                    <textarea
                      rows={3}
                      placeholder="Answer"
                      value={row.answer}
                      onChange={(e) => {
                        const next = [...form.faqs];
                        next[index] = { ...row, answer: e.target.value };
                        setForm({ ...form, faqs: next });
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({
                        ...form,
                        faqs: form.faqs.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </section>

          <SeoFields value={form.seo} onChange={(seo) => setForm({ ...form, seo })} />

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setMode('closed')}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : mode === 'edit' ? 'Save' : 'Create'}
            </button>
          </div>
        </form>
      </AdminModal>

      {modelPopup ? (
        <div className="product-model-popup" role="presentation">
          <button
            type="button"
            className="product-model-popup-backdrop"
            aria-label="Close"
            onClick={() => setModelPopup(false)}
          />
          <div
            className="product-model-popup-card is-manage"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-model-popup-title"
          >
            <h3 id="product-model-popup-title">Models</h3>
            <p>Add or remove options shown in the model dropdown.</p>
            {catalogModels.length === 0 ? (
              <p className="muted">No models yet.</p>
            ) : (
              <ul className="product-model-list">
                {catalogModels.map((model) => (
                  <li key={model}>
                    <span>{model}</span>
                    <button
                      type="button"
                      className="danger btn-compact"
                      disabled={modelBusy}
                      onClick={() => void deleteModel(model)}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="product-model-add-row"
              onSubmit={(e) => {
                e.preventDefault();
                void addModel();
              }}
            >
              <input
                autoFocus
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                placeholder="New model name"
                disabled={modelBusy}
              />
              <button type="submit" disabled={modelBusy || !newModel.trim()}>
                Add
              </button>
            </form>
            <div className="product-model-popup-actions">
              <button type="button" className="secondary" onClick={() => setModelPopup(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
