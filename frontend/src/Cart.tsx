import { useEffect, useState } from "react";
import {
  MAX_QUANTITY,
  createOrder,
  formatPrice,
  getCart,
  imageUrl,
  removeCartItem,
  setCartItem,
  shortId,
  type Cart as CartData,
  type Order,
} from "./api";

interface Props {
  onBrowse: () => void;
  onOpenOrders: () => void;
}

// Checkout (Phase 3.3): reviews the cart and places the order.
// Like the store cashier: you check the basket, confirm and get a receipt right away;
// the payment is confirmed later (Phase 4), without making you wait here.
export default function Cart({ onBrowse, onOpenOrders }: Props) {
  const [cart, setCart] = useState<CartData | null>(null);
  const [busy, setBusy] = useState(false); // one change at a time
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Order | null>(null);

  // Runs one change and reloads the cart, so the screen always shows what the API has
  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setCart(await getCart());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    getCart()
      .then(setCart)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  async function placeOrder() {
    setBusy(true);
    setError("");
    try {
      setReceipt(await createOrder());
    } catch (err) {
      // e.g. 409 "The cart changed": reload it so the customer can review again
      setError(err instanceof Error ? err.message : String(err));
      setCart(await getCart().catch(() => cart));
    } finally {
      setBusy(false);
    }
  }

  // The receipt: the order exists (PENDING) and the cart is already empty
  if (receipt) {
    return (
      <section className="receipt">
        <h2>Order #{shortId(receipt.orderId)} received!</h2>
        <ul>
          {receipt.items.map((item) => (
            <li key={item.productId}>
              {item.quantity} × {item.name} ({formatPrice(item.priceCents)})
            </li>
          ))}
        </ul>
        {/* The final total uses the current prices, which may differ from the cart estimate */}
        <p className="price">Total: {formatPrice(receipt.totalCents)}</p>
        <p>
          Status: <span className={`status ${receipt.status.toLowerCase()}`}>{receipt.status}</span>. The payment is
          being processed; follow it in "My orders".
        </p>
        <div className="actions">
          <button type="button" onClick={onOpenOrders}>
            My orders
          </button>
          <button type="button" className="link" onClick={onBrowse}>
            Keep shopping
          </button>
        </div>
      </section>
    );
  }

  if (!cart) {
    return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  }

  return (
    <section>
      <h2>Your cart</h2>

      {cart.items.length === 0 ? (
        <p>
          Your cart is empty.{" "}
          <button type="button" className="link inline" onClick={onBrowse}>
            Go to the showcase
          </button>
        </p>
      ) : (
        <>
          <ul className="cart">
            {cart.items.map((item) => (
              <li key={item.productId} className="cart-line">
                {item.imageKey ? (
                  <img src={imageUrl(item.imageKey)} alt={item.name} />
                ) : (
                  <div className="no-image">No photo</div>
                )}
                <div className="cart-info">
                  <strong>{item.name}</strong>
                  <span>{formatPrice(item.priceCents)} each</span>
                </div>
                <select
                  value={item.quantity}
                  disabled={busy}
                  aria-label={`Quantity of ${item.name}`}
                  onChange={(e) => change(() => setCartItem(item.productId, item.sellerId, Number(e.target.value)))}
                >
                  {Array.from({ length: MAX_QUANTITY }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span className="price">{formatPrice(item.priceCents * item.quantity)}</span>
                <button type="button" className="link" disabled={busy} onClick={() => change(() => removeCartItem(item.productId))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>

          <p className="price">Estimated total: {formatPrice(cart.totalCents)}</p>
          <p className="tag">The order uses each product's current price.</p>
          <button type="button" disabled={busy} onClick={placeOrder}>
            {busy ? "Please wait…" : "Place order"}
          </button>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  );
}
