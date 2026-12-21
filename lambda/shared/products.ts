export const CATEGORIES = ["electronics", "fashion", "home", "books", "sports", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (value: unknown): value is Category =>
  typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);

export const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export const sellerPk = (sellerId: string) => `SELLER#${sellerId}`;
export const productSk = (productId: string) => `PRODUCT#${productId}`;
export const PRODUCT_PREFIX = "PRODUCT#";

export function toProduct(item: Record<string, unknown>) {
  const { PK, SK, ...product } = item;
  return product;
}
