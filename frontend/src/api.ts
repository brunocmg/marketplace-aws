import { fetchAuthSession } from "aws-amplify/auth";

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

const SITE_URL = import.meta.env.VITE_SITE_URL ?? "";
const API_URL = `${SITE_URL}/api`;

export const imageUrl = (key: string) => `${SITE_URL}/${key}`;

export const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function authHeader(): Promise<Record<string, string>> {
  const { tokens } = await fetchAuthSession();
  if (!tokens?.accessToken) throw new Error("Please sign in first");
  return { authorization: `Bearer ${tokens.accessToken.toString()}` };
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data as T;
}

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

export async function createProduct(input: NewProduct) {
  return call<Product>("/products", {
    method: "POST",
    headers: { "content-type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(input),
  });
}

export async function uploadImage(productId: string, file: File) {
  const { url, fields } = await call<{ url: string; fields: Record<string, string> }>(
    `/products/${productId}/image`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ contentType: file.type }),
    },
  );

  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", file);

  const response = await fetch(url, { method: "POST", body: form });
  if (!response.ok) throw new Error("The photo was refused (max 2 MB, JPEG/PNG/WebP)");
}

export const MAX_QUANTITY = 10;

export interface CartItem {
  productId: string;
  sellerId: string;
  name: string;
  priceCents: number;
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

async function callSignedIn<T>(path: string, method: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { ...(await authHeader()) };
  if (body !== undefined) headers["content-type"] = "application/json";
  return call<T>(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

export const getCart = () => callSignedIn<Cart>("/cart", "GET");

export const setCartItem = (productId: string, sellerId: string, quantity: number) =>
  callSignedIn<CartItem>(`/cart/${productId}`, "PUT", { sellerId, quantity });

export const removeCartItem = (productId: string) => callSignedIn<void>(`/cart/${productId}`, "DELETE");

export const createOrder = () => callSignedIn<Order>("/orders", "POST");

export const listOrders = () => callSignedIn<{ orders: Order[] }>("/orders", "GET");

export const shortId = (orderId: string) => orderId.slice(0, 8).toUpperCase();
