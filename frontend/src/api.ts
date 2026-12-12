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

const API_URL = import.meta.env.VITE_API_URL;
// The photos come from the site CloudFront (<SiteUrl>/products/...).
// Empty = same domain as the site, which is the case once it is deployed.
const IMAGES_URL = import.meta.env.VITE_IMAGES_URL ?? "";

export const imageUrl = (key: string) => `${IMAGES_URL}/${key}`;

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
