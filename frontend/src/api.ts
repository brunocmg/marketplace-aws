import { fetchAuthSession } from "aws-amplify/auth";

// Same closed list as lambda/shared/products.ts (the API refuses anything else)
export const CATEGORIES = ["electronics", "fashion", "home", "books", "sports", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Product {
  productId: string;
  sellerId: string;
  name: string;
  description: string;
  priceCents: number;
  category: Category;
  imageKey?: string;
  createdAt: string;
}

export interface ProductPage {
  products: Product[];
  nextCursor: string | null;
}

// One address for everything (Phase 5.1): the site CloudFront delivers the site,
// the photos (<SiteUrl>/products/...) and the API (<SiteUrl>/api/...).
// Empty = same domain as the site, which is the case once it is deployed.
const SITE_URL = import.meta.env.VITE_SITE_URL ?? "";
const API_URL = `${SITE_URL}/api`;

export const imageUrl = (key: string) => `${SITE_URL}/${key}`;

// R$ 19,90 is stored as 1990: money is always an integer in cents
export const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// The "badge" for the protected routes: the access token (JWT) of the signed-in user
async function authHeader(): Promise<Record<string, string>> {
  const { tokens } = await fetchAuthSession();
  if (!tokens?.accessToken) throw new Error("Please sign in first");
  return { authorization: `Bearer ${tokens.accessToken.toString()}` };
}

// Calls the API and turns an error answer into an exception with the API message
async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data as T;
}

// Public: the showcase, with optional filters and the "next page" marker
export function listProducts(filters: { category?: string; sellerId?: string; cursor?: string }) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) query.set(name, value);
  }
  return call<ProductPage>(`/products?${query}`);
}

export interface NewProduct {
  name: string;
  description: string;
  priceCents: number;
  category: Category;
}

// Protected (seller): creates the product and returns it, with its new productId
export async function createProduct(input: NewProduct) {
  return call<Product>("/products", {
    method: "POST",
    headers: { "content-type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(input),
  });
}

// Protected (seller): the photo path, in two steps
export async function uploadImage(productId: string, file: File) {
  // 1. Asks the API for the "locker code" (presigned POST: url + signed fields)
  const { url, fields } = await call<{ url: string; fields: Record<string, string> }>(
    `/products/${productId}/image`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ contentType: file.type }),
    },
  );

  // 2. Sends the photo straight to S3: the signed fields first, the file always last
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", file);

  const response = await fetch(url, { method: "POST", body: form });
  // S3 refuses files above 2 MB or of another type (the rules signed by the Lambda)
  if (!response.ok) throw new Error("The photo was refused (max 2 MB, JPEG/PNG/WebP)");
}

// ---------- Cart and orders (Phase 3, only customers) ----------

export const MAX_QUANTITY = 10; // same limit as lambda/shared/orders.ts

export interface CartItem {
  productId: string;
  sellerId: string;
  name: string;
  priceCents: number; // copied when added: only an estimate, the order uses the current price
  imageKey?: string;
  quantity: number;
}

export interface Cart {
  items: CartItem[];
  totalCents: number;
}

export type OrderStatus = "PENDING" | "APPROVED";

export interface Order {
  orderId: string;
  status: OrderStatus;
  items: { productId: string; sellerId: string; name: string; priceCents: number; quantity: number }[];
  totalCents: number;
  createdAt: string;
}

// Protected routes: same call, with the access token (and a JSON body when there is one)
async function callSignedIn<T>(path: string, method: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { ...(await authHeader()) };
  if (body !== undefined) headers["content-type"] = "application/json";
  return call<T>(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

export const getCart = () => callSignedIn<Cart>("/cart", "GET");

// PUT = "set": adds the product or replaces its quantity
export const setCartItem = (productId: string, sellerId: string, quantity: number) =>
  callSignedIn<CartItem>(`/cart/${productId}`, "PUT", { sellerId, quantity });

export const removeCartItem = (productId: string) => callSignedIn<void>(`/cart/${productId}`, "DELETE");

// Checkout: the API turns the cart into a PENDING order and empties the cart
export const createOrder = () => callSignedIn<Order>("/orders", "POST");

export const listOrders = () => callSignedIn<{ orders: Order[] }>("/orders", "GET");

// The orderId is a long UUID: the first 8 characters are enough to show on screen
export const shortId = (orderId: string) => orderId.slice(0, 8).toUpperCase();
