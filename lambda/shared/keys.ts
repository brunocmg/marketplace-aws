import { randomUUID } from 'node:crypto';

export const keys = {
  product: (id: string) => ({ PK: `PRODUCT#${id}`, SK: 'METADATA' }),
  cartItem: (userId: string, productId: string) => ({
    PK: `USER#${userId}`,
    SK: `CART#${productId}`,
  }),
  order: (userId: string, orderId: string) => ({
    PK: `USER#${userId}`,
    SK: `ORDER#${orderId}`,
  }),
  user: (userId: string) => `USER#${userId}`,
  seller: (sellerId: string) => `SELLER#${sellerId}`,
};

/** Time-ordered id: newer orders sort last inside the user's partition. */
export function newOrderId(): string {
  return `${Date.now()}-${randomUUID().slice(0, 8)}`;
}

/** Strips internal fields (PK, SK, GSI...) before returning an item to the frontend. */
export function withoutKeys<T extends Record<string, unknown>>(item: T) {
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, ...rest } = item;
  return rest;
}
