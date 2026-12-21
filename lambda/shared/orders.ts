export const userPk = (userId: string) => `USER#${userId}`;
export const cartSk = (productId: string) => `CART#${productId}`;
export const orderSk = (orderId: string) => `ORDER#${orderId}`;
export const CART_PREFIX = "CART#";
export const ORDER_PREFIX = "ORDER#";

export const MAX_QUANTITY = 10;
export const MAX_CART_LINES = 20;

export function toCartItem(item: Record<string, unknown>) {
  const { PK, SK, ...cartItem } = item;
  return cartItem;
}

export function toOrder(item: Record<string, unknown>) {
  const { PK, SK, ...order } = item;
  return order;
}
