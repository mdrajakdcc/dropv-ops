import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { ProductImageField } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type Card = { title: string; description: string; image: string };
type Stat = { label: string; value: string };
type LookbookItem = { title: string; image: string; productSlug: string };
type FitItem = { productSlug: string; label: string; value: string };
type ProductOption = { slug: string; name: string };

type FormState = {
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
  stats: Stat[];
  howItWorks: { title: string; items: Card[] };
  compare: { title: string; body: string; productSlugs: string[]; specKeys: string[] };
  lookbook: { title: string; items: LookbookItem[] };
  fitGuide: { title: string; body: string; items: FitItem[] };
  faq: { title: string; body: string; ctaLabel: string; ctaUrl: string; items: FaqItem[] };
  app: { title: string; body: string; image: string; badges: string[]; items: Card[] };
  seo: SeoForm;
};

type FaqItem = { question: string; answer: string };

const emptyFaq: FaqItem = { question: '', answer: '' };
const emptyCard: Card = { title: '', description: '', image: '' };
const emptyStat: Stat = { label: '', value: '' };
const emptyLookbook: LookbookItem = { title: '', image: '', productSlug: '' };
const emptyFit: FitItem = { productSlug: '', label: '', value: '' };

const emptyForm: FormState = {
  status: true,
  footerTagline: '',
  hero: {
    title: '',
    subtitle: '',
    badges: [],
    ctaLabel: '',
    ctaUrl: '',
    secondaryCtaLabel: '',
    secondaryCtaUrl: '',
    image: '',
    videoUrl: '',
  },
  stats: [],
  howItWorks: { title: '', items: [] },
  compare: { title: '', body: '', productSlugs: [], specKeys: [] },
  lookbook: { title: '', items: [] },
  fitGuide: { title: '', body: '', items: [] },
  faq: { title: '', body: '', ctaLabel: '', ctaUrl: '', items: [] },
  app: { title: '', body: '', image: '', badges: [], items: [] },
  seo: emptySeo,
};

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((row) => String(row || '')) : [];
}

function asCards(value: unknown): Card[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({
    title: row?.title || '',
    description: row?.description || '',
    image: row?.image || '',
  }));
}

function asStats(value: unknown): Stat[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({ label: row?.label || '', value: row?.value || '' }));
}

function asLookbook(value: unknown): LookbookItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({
    title: row?.title || '',
    image: row?.image || '',
    productSlug: row?.productSlug || '',
  }));
}

function asFit(value: unknown): FitItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({
    productSlug: row?.productSlug || '',
    label: row?.label || '',
    value: row?.value || '',
  }));
}

function asFaqs(value: unknown): FaqItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({ question: row?.question || '', answer: row?.answer || '' }));
}

function formFromRow(row: Partial<FormState>): FormState {
  return {
    status: row.status !== false,
    footerTagline: row.footerTagline || '',
    hero: {
      title: row.hero?.title || '',
      subtitle: row.hero?.subtitle || '',
      badges: asList(row.hero?.badges),
      ctaLabel: row.hero?.ctaLabel || '',
      ctaUrl: row.hero?.ctaUrl || '',
      secondaryCtaLabel: row.hero?.secondaryCtaLabel || '',
      secondaryCtaUrl: row.hero?.secondaryCtaUrl || '',
      image: row.hero?.image || '',
      videoUrl: row.hero?.videoUrl || '',
    },
    stats: asStats(row.stats),
    howItWorks: {
      title: row.howItWorks?.title || '',
      items: asCards(row.howItWorks?.items),
    },
    compare: {
      title: row.compare?.title || '',
      body: row.compare?.body || '',
      productSlugs: asList(row.compare?.productSlugs),
      specKeys: asList(row.compare?.specKeys),
    },
    lookbook: {
      title: row.lookbook?.title || '',
      items: asLookbook(row.lookbook?.items),
    },
    fitGuide: {
      title: row.fitGuide?.title || '',
      body: row.fitGuide?.body || '',
      items: asFit(row.fitGuide?.items),
    },
    faq: {
      title: row.faq?.title || '',
      body: row.faq?.body || '',
      ctaLabel: row.faq?.ctaLabel || '',
      ctaUrl: row.faq?.ctaUrl || '',
      items: asFaqs(row.faq?.items),
    },
    app: {
      title: row.app?.title || '',
      body: row.app?.body || '',
      image: row.app?.image || '',
      badges: asList(row.app?.badges),
      items: asCards(row.app?.items),
    },
    seo: seoFromRow(row.seo),
  };
}

function cleanList(values: string[]) {
  return values.map((row) => row.trim()).filter(Boolean);
}

function cleanCards(items: Card[]) {
  return items
    .map((item) => ({
      title: item.title.trim(),
      description: item.description.trim(),
      image: item.image.trim(),
    }))
    .filter((item) => item.title || item.description || item.image);
}

function payloadFromForm(form: FormState) {
  return {
    status: form.status,
    footerTagline: form.footerTagline.trim(),
    hero: {
      title: form.hero.title.trim(),
      subtitle: form.hero.subtitle.trim(),
      badges: cleanList(form.hero.badges),
      ctaLabel: form.hero.ctaLabel.trim(),
      ctaUrl: form.hero.ctaUrl.trim(),
      secondaryCtaLabel: form.hero.secondaryCtaLabel.trim(),
      secondaryCtaUrl: form.hero.secondaryCtaUrl.trim(),
      image: form.hero.image.trim(),
      videoUrl: form.hero.videoUrl.trim(),
    },
    stats: form.stats
      .map((row) => ({ label: row.label.trim(), value: row.value.trim() }))
      .filter((row) => row.label || row.value),
    howItWorks: {
      title: form.howItWorks.title.trim(),
      items: cleanCards(form.howItWorks.items),
    },
    compare: {
      title: form.compare.title.trim(),
      body: form.compare.body.trim(),
      productSlugs: cleanList(form.compare.productSlugs),
      specKeys: cleanList(form.compare.specKeys),
    },
    lookbook: {
      title: form.lookbook.title.trim(),
      items: form.lookbook.items
        .map((row) => ({ title: row.title.trim(), image: row.image.trim(), productSlug: row.productSlug.trim() }))
        .filter((row) => row.title || row.image),
    },
    fitGuide: {
      title: form.fitGuide.title.trim(),
      body: form.fitGuide.body.trim(),
      items: form.fitGuide.items
        .map((row) => ({ productSlug: row.productSlug.trim(), label: row.label.trim(), value: row.value.trim() }))
        .filter((row) => row.label || row.value),
    },
    faq: {
      title: form.faq.title.trim(),
      body: form.faq.body.trim(),
      ctaLabel: form.faq.ctaLabel.trim(),
      ctaUrl: form.faq.ctaUrl.trim(),
      items: form.faq.items
        .map((row) => ({ question: row.question.trim(), answer: row.answer.trim() }))
        .filter((row) => row.question && row.answer),
    },
    app: {
      title: form.app.title.trim(),
      body: form.app.body.trim(),
      image: form.app.image.trim(),
      badges: cleanList(form.app.badges),
      items: cleanCards(form.app.items),
    },
    seo: seoPayload(form.seo),
  };
}

function lastFilled(values: string[]) {
  if (!values.length) return true;
  return Boolean(values[values.length - 1].trim());
}

function StringRows({
  values,
  onChange,
  placeholder,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  return (
    <div className="stack">
      {values.length === 0 ? <p className="muted">None yet.</p> : null}
      {values.map((value, index) => (
        <div key={`${placeholder}-${index}`} className="product-repeat-row product-repeat-row-single">
          <input
            value={value}
            placeholder={placeholder}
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
      ))}
      <div>
        <button
          type="button"
          className="secondary btn-compact"
          onClick={() => {
            if (!lastFilled(values)) {
              toast.error('Fill the current row before adding another');
              return;
            }
            onChange([...values, '']);
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function ProductSelect({
  value,
  products,
  onChange,
  emptyLabel = 'No product',
}: {
  value: string;
  products: ProductOption[];
  onChange: (slug: string) => void;
  emptyLabel?: string;
}) {
  const known = products.some((p) => p.slug === value);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel}</option>
      {products.map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name} ({p.slug})
        </option>
      ))}
      {value && !known ? <option value={value}>{value} (not found)</option> : null}
    </select>
  );
}

function CardRows({
  items,
  onChange,
  addLabel,
}: {
  items: Card[];
  onChange: (next: Card[]) => void;
  addLabel: string;
}) {
  const update = (index: number, patch: Partial<Card>) => {
    const next = [...items];
    next[index] = { ...next[index], ...patch };
    onChange(next);
  };
  return (
    <>
      {items.map((item, index) => (
        <div key={`card-${index}`} className="product-type-card">
          <label className="field">
            <span>Title</span>
            <input value={item.title} onChange={(e) => update(index, { title: e.target.value })} />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              rows={2}
              value={item.description}
              onChange={(e) => update(index, { description: e.target.value })}
            />
          </label>
          <ProductImageField compact label="Image" value={item.image} onChange={(image) => update(index, { image })} />
          <button
            type="button"
            className="secondary btn-compact"
            onClick={() => onChange(items.filter((_, i) => i !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="secondary btn-compact" onClick={() => onChange([...items, { ...emptyCard }])}>
          {addLabel}
        </button>
      </div>
    </>
  );
}

export function WebsiteHomePage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [products, setProducts] = useState<ProductOption[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, productRes] = await Promise.all([
        api<{ data: FormState }>('/home'),
        api<{ data: ProductOption[] }>('/products').catch(() => ({ data: [] as ProductOption[] })),
      ]);
      setForm(formFromRow(res.data || {}));
      setProducts((productRes.data || []).map((p) => ({ slug: p.slug, name: p.name })));
    } catch (err: any) {
      toast.error(err.message || 'Could not load home page');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/home', { method: 'PATCH', json: payloadFromForm(form) });
      toast.success('Home page saved');
    } catch (err: any) {
      toast.error(err.message || 'Could not save home page');
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  const setHero = (patch: Partial<FormState['hero']>) => setForm({ ...form, hero: { ...form.hero, ...patch } });
  const setCompare = (patch: Partial<FormState['compare']>) =>
    setForm({ ...form, compare: { ...form.compare, ...patch } });
  const setLookbook = (patch: Partial<FormState['lookbook']>) =>
    setForm({ ...form, lookbook: { ...form.lookbook, ...patch } });
  const setFaq = (patch: Partial<FormState['faq']>) => setForm({ ...form, faq: { ...form.faq, ...patch } });
  const setFit = (patch: Partial<FormState['fitGuide']>) =>
    setForm({ ...form, fitGuide: { ...form.fitGuide, ...patch } });
  const setApp = (patch: Partial<FormState['app']>) => setForm({ ...form, app: { ...form.app, ...patch } });

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website</p>
          <h1 className="adm-title">Home</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <section className="adm-card">
        {loading ? (
          <p className="muted">Loading…</p>
        ) : (
          <form className="stack product-form" onSubmit={save}>
            <label className="field-check">
              <input
                type="checkbox"
                checked={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.checked })}
              />
              <span>Show on website</span>
            </label>

            <section className="product-form-section">
              <h3>Hero</h3>
              <label className="field">
                <span>Title</span>
                <input
                  value={form.hero.title}
                  onChange={(e) => setHero({ title: e.target.value })}
                  placeholder="Drop it. Lock it. Done."
                />
              </label>
              <label className="field">
                <span>Subtitle</span>
                <textarea rows={3} value={form.hero.subtitle} onChange={(e) => setHero({ subtitle: e.target.value })} />
              </label>
              <div className="adm-form-grid">
                <label className="field">
                  <span>Main button label</span>
                  <input
                    value={form.hero.ctaLabel}
                    onChange={(e) => setHero({ ctaLabel: e.target.value })}
                    placeholder="Explore Drop V2"
                  />
                </label>
                <label className="field">
                  <span>Main button link</span>
                  <input
                    value={form.hero.ctaUrl}
                    onChange={(e) => setHero({ ctaUrl: e.target.value })}
                    placeholder="/products/drop-v2"
                  />
                </label>
                <label className="field">
                  <span>Second button label</span>
                  <input
                    value={form.hero.secondaryCtaLabel}
                    onChange={(e) => setHero({ secondaryCtaLabel: e.target.value })}
                    placeholder="Compare all three"
                  />
                </label>
                <label className="field">
                  <span>Second button link</span>
                  <input
                    value={form.hero.secondaryCtaUrl}
                    onChange={(e) => setHero({ secondaryCtaUrl: e.target.value })}
                    placeholder="/products"
                  />
                </label>
              </div>
              <label className="field">
                <span>Video URL</span>
                <input
                  value={form.hero.videoUrl}
                  onChange={(e) => setHero({ videoUrl: e.target.value })}
                  placeholder="https://…"
                />
              </label>
              <ProductImageField label="Hero image" value={form.hero.image} onChange={(image) => setHero({ image })} />
              <div className="product-form-section-head">
                <h3>Badges</h3>
              </div>
              <StringRows
                values={form.hero.badges}
                placeholder="Porch-pirate proof"
                onChange={(badges) => setHero({ badges })}
              />
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Stats</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setForm({ ...form, stats: [...form.stats, { ...emptyStat }] })}
                >
                  Add stat
                </button>
              </div>
              <p className="product-form-hint">Short spec callouts, e.g. Weather rating — IP65.</p>
              {form.stats.length === 0 ? <p className="muted">None yet.</p> : null}
              {form.stats.map((row, index) => (
                <div key={`stat-${index}`} className="product-repeat-row">
                  <input
                    value={row.label}
                    placeholder="Weather rating"
                    onChange={(e) => {
                      const stats = [...form.stats];
                      stats[index] = { ...row, label: e.target.value };
                      setForm({ ...form, stats });
                    }}
                  />
                  <input
                    value={row.value}
                    placeholder="IP65"
                    onChange={(e) => {
                      const stats = [...form.stats];
                      stats[index] = { ...row, value: e.target.value };
                      setForm({ ...form, stats });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => setForm({ ...form, stats: form.stats.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <h3>How it works</h3>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.howItWorks.title}
                  onChange={(e) => setForm({ ...form, howItWorks: { ...form.howItWorks, title: e.target.value } })}
                />
              </label>
              <CardRows
                items={form.howItWorks.items}
                addLabel="Add step"
                onChange={(items) => setForm({ ...form, howItWorks: { ...form.howItWorks, items } })}
              />
            </section>

            <section className="product-form-section">
              <h3>Compare</h3>
              <p className="product-form-hint">
                The table is built from each product&apos;s specifications. Pick the products (in column order) and the
                specification rows to show; leave rows empty to show every specification.
              </p>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.compare.title}
                  onChange={(e) => setCompare({ title: e.target.value })}
                  placeholder="Compare V1, V2 & V3"
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea rows={2} value={form.compare.body} onChange={(e) => setCompare({ body: e.target.value })} />
              </label>
              <div className="product-form-section-head">
                <h3>Products</h3>
              </div>
              <div className="stack">
                {form.compare.productSlugs.length === 0 ? <p className="muted">None yet.</p> : null}
                {form.compare.productSlugs.map((slug, index) => (
                  <div key={`compare-${index}`} className="product-repeat-row product-repeat-row-single">
                    <ProductSelect
                      value={slug}
                      products={products}
                      emptyLabel="Choose a product"
                      onChange={(next) => {
                        const productSlugs = [...form.compare.productSlugs];
                        productSlugs[index] = next;
                        setCompare({ productSlugs });
                      }}
                    />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() =>
                        setCompare({ productSlugs: form.compare.productSlugs.filter((_, i) => i !== index) })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div>
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => {
                      if (!lastFilled(form.compare.productSlugs)) {
                        toast.error('Choose a product before adding another');
                        return;
                      }
                      setCompare({ productSlugs: [...form.compare.productSlugs, ''] });
                    }}
                  >
                    Add product
                  </button>
                </div>
              </div>
              <div className="product-form-section-head">
                <h3>Specification rows</h3>
              </div>
              <StringRows
                values={form.compare.specKeys}
                placeholder="Power consumption"
                onChange={(specKeys) => setCompare({ specKeys })}
              />
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Lookbook</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setLookbook({ items: [...form.lookbook.items, { ...emptyLookbook }] })}
                >
                  Add photo
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.lookbook.title}
                  onChange={(e) => setLookbook({ title: e.target.value })}
                  placeholder="Entryway lookbook"
                />
              </label>
              {form.lookbook.items.map((item, index) => {
                const update = (patch: Partial<LookbookItem>) => {
                  const items = [...form.lookbook.items];
                  items[index] = { ...item, ...patch };
                  setLookbook({ items });
                };
                return (
                  <div key={`lookbook-${index}`} className="product-type-card">
                    <label className="field">
                      <span>Caption</span>
                      <input
                        value={item.title}
                        placeholder="Drop V1 · Cedar entry"
                        onChange={(e) => update({ title: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>Product</span>
                      <ProductSelect
                        value={item.productSlug}
                        products={products}
                        onChange={(productSlug) => update({ productSlug })}
                      />
                    </label>
                    <ProductImageField compact label="Photo" value={item.image} onChange={(image) => update({ image })} />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() => setLookbook({ items: form.lookbook.items.filter((_, i) => i !== index) })}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Fit &amp; clearance</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setFit({ items: [...form.fitGuide.items, { ...emptyFit }] })}
                >
                  Add measurement
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.fitGuide.title}
                  onChange={(e) => setFit({ title: e.target.value })}
                  placeholder="Will it fit your entry?"
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea rows={2} value={form.fitGuide.body} onChange={(e) => setFit({ body: e.target.value })} />
              </label>
              {form.fitGuide.items.length === 0 ? <p className="muted">None yet.</p> : null}
              {form.fitGuide.items.map((row, index) => {
                const update = (patch: Partial<FitItem>) => {
                  const items = [...form.fitGuide.items];
                  items[index] = { ...row, ...patch };
                  setFit({ items });
                };
                return (
                  <div key={`fit-${index}`} className="product-repeat-row">
                    <ProductSelect
                      value={row.productSlug}
                      products={products}
                      onChange={(productSlug) => update({ productSlug })}
                    />
                    <input value={row.label} placeholder="Height" onChange={(e) => update({ label: e.target.value })} />
                    <input value={row.value} placeholder="74.8 in" onChange={(e) => update({ value: e.target.value })} />
                    <button
                      type="button"
                      className="secondary btn-compact"
                      onClick={() => setFit({ items: form.fitGuide.items.filter((_, i) => i !== index) })}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>FAQ (Good to know)</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setFaq({ items: [...form.faq.items, { ...emptyFaq }] })}
                >
                  Add question
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input value={form.faq.title} onChange={(e) => setFaq({ title: e.target.value })} placeholder="Good to know." />
              </label>
              <label className="field">
                <span>Text before the link</span>
                <input value={form.faq.body} onChange={(e) => setFaq({ body: e.target.value })} placeholder="More questions?" />
              </label>
              <div className="product-repeat-row">
                <input
                  value={form.faq.ctaLabel}
                  placeholder="Talk to our team"
                  onChange={(e) => setFaq({ ctaLabel: e.target.value })}
                />
                <input value={form.faq.ctaUrl} placeholder="/contact" onChange={(e) => setFaq({ ctaUrl: e.target.value })} />
              </div>
              {form.faq.items.length === 0 ? <p className="muted">None yet.</p> : null}
              {form.faq.items.map((row, index) => {
                const update = (patch: Partial<FaqItem>) => {
                  const items = [...form.faq.items];
                  items[index] = { ...row, ...patch };
                  setFaq({ items });
                };
                return (
                  <div key={`faq-${index}`} className="stack">
                    <div className="product-repeat-row product-repeat-row-single">
                      <input
                        value={row.question}
                        placeholder="What is DropV?"
                        onChange={(e) => update({ question: e.target.value })}
                      />
                      <button
                        type="button"
                        className="secondary btn-compact"
                        onClick={() => setFaq({ items: form.faq.items.filter((_, i) => i !== index) })}
                      >
                        Remove
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={row.answer}
                      placeholder="Answer"
                      onChange={(e) => update({ answer: e.target.value })}
                    />
                  </div>
                );
              })}
            </section>

            <section className="product-form-section">
              <h3>App</h3>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.app.title}
                  onChange={(e) => setApp({ title: e.target.value })}
                  placeholder="Live in the DropV app"
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea rows={3} value={form.app.body} onChange={(e) => setApp({ body: e.target.value })} />
              </label>
              <ProductImageField label="App image" value={form.app.image} onChange={(image) => setApp({ image })} />
              <div className="product-form-section-head">
                <h3>Badges</h3>
              </div>
              <StringRows values={form.app.badges} placeholder="Instant alerts" onChange={(badges) => setApp({ badges })} />
              <div className="product-form-section-head">
                <h3>Features</h3>
              </div>
              <CardRows items={form.app.items} addLabel="Add feature" onChange={(items) => setApp({ items })} />
            </section>

            <section className="product-form-section">
              <h3>Footer tagline</h3>
              <label className="field">
                <span>Tagline</span>
                <textarea
                  rows={2}
                  value={form.footerTagline}
                  onChange={(e) => setForm({ ...form, footerTagline: e.target.value })}
                />
              </label>
            </section>

            <SeoFields value={form.seo} onChange={(seo) => setForm({ ...form, seo })} />

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
