import { useEffect, useState } from "react";
import { formatPrice, listOrders, shortId, type Order } from "./api";

// "My orders" (beyond the guide, approved): the customer follows each order's status.
// The payment runs in the background (Phase 4), so "Refresh" shows PENDING turn into APPROVED.
export default function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { orders } = await listOrders();
      setOrders(orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <section>
      <div className="title-row">
        <h2>My orders</h2>
        <button type="button" disabled={loading} onClick={load}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {orders && orders.length === 0 && <p>You have no orders yet.</p>}

      <ul className="orders">
        {orders?.map((order) => (
          <li key={order.orderId} className="order">
            <div className="title-row">
              <strong>#{shortId(order.orderId)}</strong>
              <span className={`status ${order.status.toLowerCase()}`}>{order.status}</span>
            </div>
            <span className="tag">{new Date(order.createdAt).toLocaleString()}</span>
            <span>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</span>
            <span className="price">{formatPrice(order.totalCents)}</span>
          </li>
        ))}
      </ul>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
