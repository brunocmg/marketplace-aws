// Cart and order rules shared by the API Lambdas: one place for the key format
// agreed in Phase 3.1, so no Lambda "invents" a different one

// Single-table keys: the drawer is the user, the folders are cart items and orders
export const userPk = (userId: string) => `USER#${userId}`;
export const cartSk = (productId: string) => `CART#${productId}`;
export const orderSk = (orderId: string) => `ORDER#${orderId}`;
export const CART_PREFIX = "CART#";
export const ORDER_PREFIX = "ORDER#";

// Small on purpose: an order (1 item) plus one delete per cart line
// must fit in one DynamoDB transaction (100 items max)
export const MAX_QUANTITY = 10;
export const MAX_CART_LINES = 20;

// Remove the internal keys before sending a cart item or an order to the site
export function toCartItem(item: Record<string, unknown>) {
  const { PK, SK, ...cartItem } = item;
  return cartItem;
}

export function toOrder(item: Record<string, unknown>) {
  const { PK, SK, ...order } = item;
  return order;
}
