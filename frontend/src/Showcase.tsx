import { useEffect, useState } from "react";
import { CATEGORIES, formatPrice, imageUrl, listProducts, type Product } from "./api";

interface Props {
  mySellerId?: string; // set when a seller is signed in: enables "My products"
}

// The showcase: open to everyone, with filters, "load more" and the product detail
export default function Showcase({ mySellerId }: Props) {
  const [category, setCategory] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // A new filter starts the list again from the first page
  function changeFilter(next: { category?: string; sellerId?: string }) {
    setLoading(true);
    setError("");
    if (next.category !== undefined) setCategory(next.category);
    if (next.sellerId !== undefined) setSellerId(next.sellerId);
  }

  // First page of the current filters. "cancelled" ignores an old answer that arrives
  // after the filter changed (otherwise it could overwrite the newer list)
  useEffect(() => {
    let cancelled = false;
    listProducts({ category, sellerId })
      .then((page) => {
        if (cancelled) return;
        setProducts(page.products);
        setNextCursor(page.nextCursor);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : String(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [category, sellerId]);

  // Next page: keeps the products already on the screen and appends the new ones
  async function loadMore(cursor: string) {
    setLoading(true);
    setError("");
    try {
      const page = await listProducts({ category, sellerId, cursor });
      setProducts((current) => [...current, ...page.products]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  if (selected) {
    return (
      <section className="detail">
        <button type="button" className="link" onClick={() => setSelected(null)}>
          ← Back to the showcase
        </button>
        {selected.imageKey && <img src={imageUrl(selected.imageKey)} alt={selected.name} />}
        <h2>{selected.name}</h2>
        <p className="price">{formatPrice(selected.priceCents)}</p>
        <p className="tag">{selected.category}</p>
        <p>{selected.description || "No description."}</p>
        <button
          type="button"
          className="link"
          onClick={() => {
            changeFilter({ sellerId: selected.sellerId });
            setSelected(null);
          }}
        >
          More from this seller
        </button>
      </section>
    );
  }

  return (
    <section>
      <div className="filters">
        <select value={category} onChange={(e) => changeFilter({ category: e.target.value })}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {mySellerId && !sellerId && (
          <button type="button" onClick={() => changeFilter({ sellerId: mySellerId })}>
            My products
          </button>
        )}
        {sellerId && (
          <button type="button" onClick={() => changeFilter({ sellerId: "" })}>
            {sellerId === mySellerId ? "My products" : "One seller"} ✕
          </button>
        )}
      </div>

      <div className="grid">
        {products.map((p) => (
          <article key={p.productId} className="card" onClick={() => setSelected(p)}>
            {p.imageKey ? <img src={imageUrl(p.imageKey)} alt={p.name} /> : <div className="no-image">No photo</div>}
            <h3>{p.name}</h3>
            <p className="price">{formatPrice(p.priceCents)}</p>
            <p className="tag">{p.category}</p>
          </article>
        ))}
      </div>

      {!loading && !error && products.length === 0 && <p>No products found.</p>}
      {loading && <p>Loading…</p>}
      {error && <p className="error">{error}</p>}

      {/* A Scan page may bring fewer than 20 products and still have more after it */}
      {nextCursor && !loading && (
        <button type="button" onClick={() => loadMore(nextCursor)}>
          Load more
        </button>
      )}
    </section>
  );
}
