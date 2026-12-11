import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { ProductImageField, ProductPdfField } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type Card = { title: string; description: string; image: string };
type Reel = { url: string; image: string };
type Highlight = { title: string; body: string; bullets: string[]; image: string };

type FormState = {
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
  whatIs: { title: string; body: string; image: string; videoUrl: string };
  howItWorks: { title: string; items: Card[] };
  reels: { title: string; items: Reel[] };
  comparison: {
    title: string;
    beforeTitle: string;
    afterTitle: string;
    beforeItems: string[];
    afterItems: string[];
    beforeImage: string;
    afterImage: string;
  };
  highlights: Highlight[];
  app: { title: string; body: string; items: Card[] };
  eventsIntro: { title: string; body: string };
  seo: SeoForm;
};

const emptyCard: Card = { title: '', description: '', image: '' };
const emptyReel: Reel = { url: '', image: '' };
const emptyHighlight: Highlight = { title: '', body: '', bullets: [], image: '' };

const emptyForm: FormState = {
  status: true,
  brochureUrl: '',
  footerTagline: '',
  hero: {
    title: '',
    subtitle: '',
    badges: [],
    ctaLabel: '',
    ctaUrl: '',
    image: '',
    videoUrl: '',
  },
  whatIs: { title: '', body: '', image: '', videoUrl: '' },
  howItWorks: { title: '', items: [] },
  reels: { title: '', items: [] },
  comparison: {
    title: '',
    beforeTitle: '',
    afterTitle: '',
    beforeItems: [],
    afterItems: [],
    beforeImage: '',
    afterImage: '',
  },
  highlights: [],
  app: { title: '', body: '', items: [] },
  eventsIntro: { title: '', body: '' },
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

function asReels(value: unknown): Reel[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => ({
    url: row?.url || '',
    image: row?.image || '',
  }));
}

function asHighlights(value: unknown): Highlight[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => {
    const bullets = asList(row?.bullets);
    return {
      title: row?.title || '',
      body: row?.body || '',
      bullets,
      image: row?.image || '',
    };
  });
}

function formFromRow(row: Partial<FormState>): FormState {
  const badges = asList(row.hero?.badges);
  const beforeItems = asList(row.comparison?.beforeItems);
  const afterItems = asList(row.comparison?.afterItems);
  return {
    status: row.status !== false,
    brochureUrl: row.brochureUrl || '',
    footerTagline: row.footerTagline || '',
    hero: {
      title: row.hero?.title || '',
      subtitle: row.hero?.subtitle || '',
      badges,
      ctaLabel: row.hero?.ctaLabel || '',
      ctaUrl: row.hero?.ctaUrl || '',
      image: row.hero?.image || '',
      videoUrl: row.hero?.videoUrl || '',
    },
    whatIs: {
      title: row.whatIs?.title || '',
      body: row.whatIs?.body || '',
      image: row.whatIs?.image || '',
      videoUrl: row.whatIs?.videoUrl || '',
    },
    howItWorks: {
      title: row.howItWorks?.title || '',
      items: asCards(row.howItWorks?.items),
    },
    reels: {
      title: row.reels?.title || '',
      items: asReels(row.reels?.items),
    },
    comparison: {
      title: row.comparison?.title || '',
      beforeTitle: row.comparison?.beforeTitle || '',
      afterTitle: row.comparison?.afterTitle || '',
      beforeItems,
      afterItems,
      beforeImage: row.comparison?.beforeImage || '',
      afterImage: row.comparison?.afterImage || '',
    },
    highlights: asHighlights(row.highlights),
    app: {
      title: row.app?.title || '',
      body: row.app?.body || '',
      items: asCards(row.app?.items),
    },
    eventsIntro: {
      title: row.eventsIntro?.title || '',
      body: row.eventsIntro?.body || '',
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
  const badges = cleanList(form.hero.badges);
  const beforeItems = cleanList(form.comparison.beforeItems);
  const afterItems = cleanList(form.comparison.afterItems);
  return {
    status: form.status,
    brochureUrl: form.brochureUrl.trim(),
    footerTagline: form.footerTagline.trim(),
    hero: {
      ...form.hero,
      title: form.hero.title.trim(),
      subtitle: form.hero.subtitle.trim(),
      badges,
      ctaLabel: form.hero.ctaLabel.trim(),
      ctaUrl: form.hero.ctaUrl.trim(),
      image: form.hero.image.trim(),
      videoUrl: form.hero.videoUrl.trim(),
    },
    whatIs: {
      title: form.whatIs.title.trim(),
      body: form.whatIs.body.trim(),
      image: form.whatIs.image.trim(),
      videoUrl: form.whatIs.videoUrl.trim(),
    },
    howItWorks: {
      title: form.howItWorks.title.trim(),
      items: cleanCards(form.howItWorks.items),
    },
    reels: {
      title: form.reels.title.trim(),
      items: form.reels.items
        .map((item) => ({ url: item.url.trim(), image: item.image.trim() }))
        .filter((item) => item.url || item.image),
    },
    comparison: {
      title: form.comparison.title.trim(),
      beforeTitle: form.comparison.beforeTitle.trim(),
      afterTitle: form.comparison.afterTitle.trim(),
      beforeItems,
      afterItems,
      beforeImage: form.comparison.beforeImage.trim(),
      afterImage: form.comparison.afterImage.trim(),
    },
    highlights: form.highlights
      .map((item) => {
        const bullets = cleanList(item.bullets);
        return {
          title: item.title.trim(),
          body: item.body.trim(),
          bullets,
          image: item.image.trim(),
        };
      })
      .filter((item) => item.title || item.body || item.image || item.bullets.length),
    app: {
      title: form.app.title.trim(),
      body: form.app.body.trim(),
      items: cleanCards(form.app.items),
    },
    eventsIntro: {
      title: form.eventsIntro.title.trim(),
      body: form.eventsIntro.body.trim(),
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

export function WebsiteHomePage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: FormState }>('/home');
      setForm(formFromRow(res.data || {}));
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
              <div className="adm-form-grid">
                <label className="field">
                  <span>Title</span>
                  <input
                    value={form.hero.title}
                    onChange={(e) => setForm({ ...form, hero: { ...form.hero, title: e.target.value } })}
                    placeholder="dropV"
                  />
                </label>
                <label className="field">
                  <span>Button label</span>
                  <input
                    value={form.hero.ctaLabel}
                    onChange={(e) => setForm({ ...form, hero: { ...form.hero, ctaLabel: e.target.value } })}
                    placeholder="Buy Now"
                  />
                </label>
                <label className="field">
                  <span>Button link</span>
                  <input
                    value={form.hero.ctaUrl}
                    onChange={(e) => setForm({ ...form, hero: { ...form.hero, ctaUrl: e.target.value } })}
                    placeholder="/products"
                  />
                </label>
              </div>
              <label className="field">
                <span>Subtitle</span>
                <textarea
                  rows={3}
                  value={form.hero.subtitle}
                  onChange={(e) => setForm({ ...form, hero: { ...form.hero, subtitle: e.target.value } })}
                />
              </label>
              <label className="field">
                <span>Video URL</span>
                <input
                  value={form.hero.videoUrl}
                  onChange={(e) => setForm({ ...form, hero: { ...form.hero, videoUrl: e.target.value } })}
                  placeholder="https://…"
                />
              </label>
              <ProductImageField
                label="Hero image"
                value={form.hero.image}
                onChange={(image) => setForm({ ...form, hero: { ...form.hero, image } })}
              />
              <div className="product-form-section-head">
                <h3>Badges</h3>
              </div>
              <StringRows
                values={form.hero.badges}
                placeholder="Security"
                onChange={(badges) => setForm({ ...form, hero: { ...form.hero, badges } })}
              />
            </section>

            <section className="product-form-section">
              <h3>Brochure</h3>
              <ProductPdfField
                label="Download brochure"
                value={form.brochureUrl}
                onChange={(brochureUrl) => setForm({ ...form, brochureUrl })}
              />
            </section>

            <section className="product-form-section">
              <h3>What is dropV?</h3>
              <label className="field">
                <span>Title</span>
                <input
                  value={form.whatIs.title}
                  onChange={(e) => setForm({ ...form, whatIs: { ...form.whatIs, title: e.target.value } })}
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea
                  rows={3}
                  value={form.whatIs.body}
                  onChange={(e) => setForm({ ...form, whatIs: { ...form.whatIs, body: e.target.value } })}
                />
              </label>
              <label className="field">
                <span>Video URL</span>
                <input
                  value={form.whatIs.videoUrl}
                  onChange={(e) => setForm({ ...form, whatIs: { ...form.whatIs, videoUrl: e.target.value } })}
                />
              </label>
              <ProductImageField
                label="Image"
                value={form.whatIs.image}
                onChange={(image) => setForm({ ...form, whatIs: { ...form.whatIs, image } })}
              />
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>How it works</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() =>
                    setForm({
                      ...form,
                      howItWorks: { ...form.howItWorks, items: [...form.howItWorks.items, { ...emptyCard }] },
                    })
                  }
                >
                  Add step
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.howItWorks.title}
                  onChange={(e) => setForm({ ...form, howItWorks: { ...form.howItWorks, title: e.target.value } })}
                />
              </label>
              {form.howItWorks.items.map((item, index) => (
                <div key={`how-${index}`} className="product-type-card">
                  <label className="field">
                    <span>Title</span>
                    <input
                      value={item.title}
                      onChange={(e) => {
                        const items = [...form.howItWorks.items];
                        items[index] = { ...item, title: e.target.value };
                        setForm({ ...form, howItWorks: { ...form.howItWorks, items } });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>Description</span>
                    <textarea
                      rows={3}
                      value={item.description}
                      onChange={(e) => {
                        const items = [...form.howItWorks.items];
                        items[index] = { ...item, description: e.target.value };
                        setForm({ ...form, howItWorks: { ...form.howItWorks, items } });
                      }}
                    />
                  </label>
                  <ProductImageField
                    compact
                    label="Image"
                    value={item.image}
                    onChange={(image) => {
                      const items = [...form.howItWorks.items];
                      items[index] = { ...item, image };
                      setForm({ ...form, howItWorks: { ...form.howItWorks, items } });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({
                        ...form,
                        howItWorks: {
                          ...form.howItWorks,
                          items: form.howItWorks.items.filter((_, i) => i !== index),
                        },
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Instagram reels</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() =>
                    setForm({ ...form, reels: { ...form.reels, items: [...form.reels.items, { ...emptyReel }] } })
                  }
                >
                  Add reel
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.reels.title}
                  onChange={(e) => setForm({ ...form, reels: { ...form.reels, title: e.target.value } })}
                />
              </label>
              {form.reels.items.map((item, index) => (
                <div key={`reel-${index}`} className="product-type-card">
                  <label className="field">
                    <span>Reel URL</span>
                    <input
                      value={item.url}
                      onChange={(e) => {
                        const items = [...form.reels.items];
                        items[index] = { ...item, url: e.target.value };
                        setForm({ ...form, reels: { ...form.reels, items } });
                      }}
                    />
                  </label>
                  <ProductImageField
                    compact
                    label="Thumbnail"
                    value={item.image}
                    onChange={(image) => {
                      const items = [...form.reels.items];
                      items[index] = { ...item, image };
                      setForm({ ...form, reels: { ...form.reels, items } });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({
                        ...form,
                        reels: { ...form.reels, items: form.reels.items.filter((_, i) => i !== index) },
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <h3>Before / after</h3>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.comparison.title}
                  onChange={(e) => setForm({ ...form, comparison: { ...form.comparison, title: e.target.value } })}
                />
              </label>
              <div className="adm-form-grid">
                <label className="field">
                  <span>Before title</span>
                  <input
                    value={form.comparison.beforeTitle}
                    onChange={(e) =>
                      setForm({ ...form, comparison: { ...form.comparison, beforeTitle: e.target.value } })
                    }
                  />
                </label>
                <label className="field">
                  <span>After title</span>
                  <input
                    value={form.comparison.afterTitle}
                    onChange={(e) =>
                      setForm({ ...form, comparison: { ...form.comparison, afterTitle: e.target.value } })
                    }
                  />
                </label>
              </div>
              <div className="product-type-grid">
                <div className="product-type-card">
                  <strong>Before</strong>
                  <ProductImageField
                    compact
                    label="Before image"
                    value={form.comparison.beforeImage}
                    onChange={(beforeImage) => setForm({ ...form, comparison: { ...form.comparison, beforeImage } })}
                  />
                  <StringRows
                    values={form.comparison.beforeItems}
                    placeholder="Before point"
                    onChange={(beforeItems) =>
                      setForm({ ...form, comparison: { ...form.comparison, beforeItems } })
                    }
                  />
                </div>
                <div className="product-type-card">
                  <strong>After</strong>
                  <ProductImageField
                    compact
                    label="After image"
                    value={form.comparison.afterImage}
                    onChange={(afterImage) => setForm({ ...form, comparison: { ...form.comparison, afterImage } })}
                  />
                  <StringRows
                    values={form.comparison.afterItems}
                    placeholder="After point"
                    onChange={(afterItems) =>
                      setForm({ ...form, comparison: { ...form.comparison, afterItems } })
                    }
                  />
                </div>
              </div>
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Feature blocks</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setForm({ ...form, highlights: [...form.highlights, { ...emptyHighlight }] })}
                >
                  Add block
                </button>
              </div>
              {form.highlights.map((item, index) => (
                <div key={`highlight-${index}`} className="product-type-card">
                  <label className="field">
                    <span>Title</span>
                    <input
                      value={item.title}
                      onChange={(e) => {
                        const highlights = [...form.highlights];
                        highlights[index] = { ...item, title: e.target.value };
                        setForm({ ...form, highlights });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>Body</span>
                    <textarea
                      rows={3}
                      value={item.body}
                      onChange={(e) => {
                        const highlights = [...form.highlights];
                        highlights[index] = { ...item, body: e.target.value };
                        setForm({ ...form, highlights });
                      }}
                    />
                  </label>
                  <ProductImageField
                    compact
                    label="Image"
                    value={item.image}
                    onChange={(image) => {
                      const highlights = [...form.highlights];
                      highlights[index] = { ...item, image };
                      setForm({ ...form, highlights });
                    }}
                  />
                  <StringRows
                    values={item.bullets}
                    placeholder="Bullet"
                    onChange={(bullets) => {
                      const highlights = [...form.highlights];
                      highlights[index] = { ...item, bullets };
                      setForm({ ...form, highlights });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => setForm({ ...form, highlights: form.highlights.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Powerful app</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setForm({ ...form, app: { ...form.app, items: [...form.app.items, { ...emptyCard }] } })}
                >
                  Add feature
                </button>
              </div>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.app.title}
                  onChange={(e) => setForm({ ...form, app: { ...form.app, title: e.target.value } })}
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea
                  rows={3}
                  value={form.app.body}
                  onChange={(e) => setForm({ ...form, app: { ...form.app, body: e.target.value } })}
                />
              </label>
              {form.app.items.map((item, index) => (
                <div key={`app-${index}`} className="product-type-card">
                  <label className="field">
                    <span>Title</span>
                    <input
                      value={item.title}
                      onChange={(e) => {
                        const items = [...form.app.items];
                        items[index] = { ...item, title: e.target.value };
                        setForm({ ...form, app: { ...form.app, items } });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>Description</span>
                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) => {
                        const items = [...form.app.items];
                        items[index] = { ...item, description: e.target.value };
                        setForm({ ...form, app: { ...form.app, items } });
                      }}
                    />
                  </label>
                  <ProductImageField
                    compact
                    label="Image"
                    value={item.image}
                    onChange={(image) => {
                      const items = [...form.app.items];
                      items[index] = { ...item, image };
                      setForm({ ...form, app: { ...form.app, items } });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({ ...form, app: { ...form.app, items: form.app.items.filter((_, i) => i !== index) } })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <h3>Events intro</h3>
              <p className="product-form-hint">Event cards are managed in Website → Events.</p>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.eventsIntro.title}
                  onChange={(e) => setForm({ ...form, eventsIntro: { ...form.eventsIntro, title: e.target.value } })}
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea
                  rows={3}
                  value={form.eventsIntro.body}
                  onChange={(e) => setForm({ ...form, eventsIntro: { ...form.eventsIntro, body: e.target.value } })}
                />
              </label>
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
