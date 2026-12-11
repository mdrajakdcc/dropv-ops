import { formatUsd } from '@dropv-ops/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE } from '../api';
import { catalogMediaUrl } from '../components/products/ProductImageField';

type WebsiteProduct = {
  id: number;
  slug: string;
  name: string;
  description: string;
  price: number;
  image: string;
  tags?: string[];
};

function formatPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '';
  return formatUsd(value);
}

export function ShopPage() {
  const [items, setItems] = useState<WebsiteProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/public/products`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Could not load products');
        if (!alive) return;
        setItems(Array.isArray(data.data) ? data.data : []);
      } catch (err: any) {
        if (!alive) return;
        setError(err.message || 'Could not load products');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="shop-page">
      <header className="shop-top">
        <Link to="/" className="shop-brand" aria-label="dropV">
          <img src="/dropv-logo.png" alt="dropV" />
        </Link>
      </header>
      <main className="shop-main">
        <p className="shop-eyebrow">dropV</p>
        <h1>Products</h1>
        <p className="shop-lead">Smart mailbox models available from dropV</p>

        {loading ? (
          <p className="muted">Loading products…</p>
        ) : error ? (
          <p className="muted">{error}</p>
        ) : items.length === 0 ? (
          <p className="muted">No products are published yet.</p>
        ) : (
          <ul className="shop-grid">
            {items.map((item) => (
              <li key={item.id} className="shop-card">
                {item.image ? (
                  <img src={catalogMediaUrl(item.image)} alt="" className="shop-card-image" />
                ) : (
                  <div className="shop-card-image is-empty" aria-hidden />
                )}
                <div className="shop-card-body">
                  <h2>{item.name}</h2>
                  {item.description ? <p>{item.description}</p> : null}
                  {formatPrice(item.price) ? <strong>{formatPrice(item.price)}</strong> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
