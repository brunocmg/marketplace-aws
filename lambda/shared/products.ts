// Product rules shared by the API Lambdas: one place for keys and categories,
// so no Lambda "invents" a different format

// Closed list: the category filter only works if everybody writes the same value
export const CATEGORIES = ["electronics", "fashion", "home", "books", "sports", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (value: unknown): value is Category =>
  typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);

// Ids we accept in paths and keys (Cognito sub and randomUUID both fit)
export const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

// Single-table keys: the drawer is the seller, the folder is the product
export const sellerPk = (sellerId: string) => `SELLER#${sellerId}`;
export const productSk = (productId: string) => `PRODUCT#${productId}`;
export const PRODUCT_PREFIX = "PRODUCT#";

// Removes the internal keys before sending a product to the site
export function toProduct(item: Record<string, unknown>) {
  const { PK, SK, ...product } = item;
  return product;
}
