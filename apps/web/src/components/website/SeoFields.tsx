import { ProductImageField } from '../products/ProductImageField';

export type SeoForm = {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogUrl: string;
  ogType: string;
};

export const emptySeo: SeoForm = {
  metaTitle: '',
  metaDescription: '',
  keywords: '',
  ogTitle: '',
  ogDescription: '',
  ogImage: '',
  ogUrl: '',
  ogType: 'website',
};

export function seoFromRow(seo?: Partial<SeoForm> | null): SeoForm {
  return {
    metaTitle: seo?.metaTitle || '',
    metaDescription: seo?.metaDescription || '',
    keywords: seo?.keywords || '',
    ogTitle: seo?.ogTitle || '',
    ogDescription: seo?.ogDescription || '',
    ogImage: seo?.ogImage || '',
    ogUrl: seo?.ogUrl || '',
    ogType: seo?.ogType || 'website',
  };
}

export function seoPayload(seo: SeoForm): SeoForm {
  return {
    metaTitle: seo.metaTitle.trim(),
    metaDescription: seo.metaDescription.trim(),
    keywords: seo.keywords.trim(),
    ogTitle: seo.ogTitle.trim(),
    ogDescription: seo.ogDescription.trim(),
    ogImage: seo.ogImage.trim(),
    ogUrl: seo.ogUrl.trim(),
    ogType: seo.ogType.trim() || 'website',
  };
}

export function SeoFields({
  value,
  onChange,
}: {
  value: SeoForm;
  onChange: (seo: SeoForm) => void;
}) {
  function patch(partial: Partial<SeoForm>) {
    onChange({ ...value, ...partial });
  }

  return (
    <section className="product-form-section">
      <h3>SEO</h3>
      <p className="product-form-hint">Search and social sharing tags for this page on dropv.com.</p>
      <div className="adm-form-grid">
        <label className="field">
          <span>Meta title</span>
          <input
            value={value.metaTitle}
            onChange={(e) => patch({ metaTitle: e.target.value })}
            placeholder="Page title in search results"
            maxLength={160}
          />
        </label>
        <label className="field">
          <span>OG title</span>
          <input
            value={value.ogTitle}
            onChange={(e) => patch({ ogTitle: e.target.value })}
            placeholder="Title when shared"
            maxLength={160}
          />
        </label>
      </div>
      <label className="field">
        <span>Meta description</span>
        <textarea
          rows={3}
          value={value.metaDescription}
          onChange={(e) => patch({ metaDescription: e.target.value })}
          placeholder="Short summary for search results"
          maxLength={320}
        />
      </label>
      <label className="field">
        <span>Keywords</span>
        <input
          value={value.keywords}
          onChange={(e) => patch({ keywords: e.target.value })}
          placeholder="mailbox, smart parcel box, package delivery"
        />
      </label>
      <label className="field">
        <span>OG description</span>
        <textarea
          rows={3}
          value={value.ogDescription}
          onChange={(e) => patch({ ogDescription: e.target.value })}
          placeholder="Text shown when shared on social"
          maxLength={320}
        />
      </label>
      <div className="adm-form-grid">
        <label className="field">
          <span>OG URL</span>
          <input
            value={value.ogUrl}
            onChange={(e) => patch({ ogUrl: e.target.value })}
            placeholder="https://dropv.com/…"
          />
        </label>
        <label className="field">
          <span>OG type</span>
          <input
            value={value.ogType}
            onChange={(e) => patch({ ogType: e.target.value })}
            placeholder="website"
          />
        </label>
      </div>
      <ProductImageField label="OG image" value={value.ogImage} onChange={(ogImage) => patch({ ogImage })} />
    </section>
  );
}
