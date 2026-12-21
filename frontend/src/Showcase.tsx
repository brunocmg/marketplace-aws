import { useEffect, useState } from "react";
import {
  CATEGORIES,
  MAX_QUANTITY,
  formatPrice,
  imageUrl,
  listProducts,
  setCartItem,
  type Product,
} from "./api";

interface Props {
  mySellerId?: string;
  canBuy: boolean;
  signedIn: boolean;
  onSignIn: () => void;
  onOpenCart: () => void;
}

export default function Showcase({ mySellerId, canBuy, signedIn, onSignIn, onOpenCart }: Props) {
  const [category, setCategory] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [cartMessage, setCartMessage] = useState("");
  const [cartError, setCartError] = useState("");

  function select(product: Product | null) {
    setSelected(product);
    setQuantity(1);
    setCartMessage("");
    setCartError("");
  }

  async function addToCart(product: Product) {
    setAdding(true);
    setCartMessage("");
    setCartError("");
    try {
      const item = await setCartItem(product.productId, product.sellerId, quantity);
      setCartMessage(`In your cart: ${item.quantity}`);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  function changeFilter(next: { category?: string; sellerId?: string }) {
    setLoading(true);
    setError("");
    if (next.category !== undefined) setCategory(next.category);
    if (next.sellerId !== undefined) setSellerId(next.sellerId);
  }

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
        <button type="button" className="link" onClick={() => select(null)}>
          ← Back to the showcase
        </button>
        {selected.imageKey && <img src={imageUrl(selected.imageKey)} alt={selected.name} />}
        <h2>{selected.name}</h2>
        <p className="price">{formatPrice(selected.priceCents)}</p>
        <p className="tag">{selected.category}</p>
        <p>{selected.description || "No description."}</p>

        {}
        {canBuy && (
          <div className="buy">
            <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} aria-label="Quantity">
              {Array.from({ length: MAX_QUANTITY }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button type="button" disabled={adding} onClick={() => addToCart(selected)}>
              {adding ? "Adding…" : "Add to cart"}
            </button>
          </div>
        )}
        {cartMessage && (
          <p className="success">
            {cartMessage} ·{" "}
            <button type="button" className="link inline" onClick={onOpenCart}>
              Go to cart
            </button>
          </p>
        )}
        {cartError && <p className="error">{cartError}</p>}
        {!signedIn && (
          <button type="button" onClick={onSignIn}>
            Sign in to buy
          </button>
        )}

        <button
          type="button"
          className="link"
          onClick={() => {
            changeFilter({ sellerId: selected.sellerId });
            select(null);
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
          <article key={p.productId} className="card" onClick={() => select(p)}>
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

      {}
      {nextCursor && !loading && (
        <button type="button" onClick={() => loadMore(nextCursor)}>
          Load more
        </button>
      )}
    </section>
  );
}
