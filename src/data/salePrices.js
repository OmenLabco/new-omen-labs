// Time-boxed flat sale prices, shared by the storefront and the server
// (worker/order.js) so the price a customer sees is exactly what checkout
// charges. While a sale is live the SKU is a flat price per unit — no quantity
// tiers on top. Outside the window everything falls back to normal pricing.

// Black Friday + Cyber Monday 2026: bacteriostatic water $5 a bottle,
// through Monday Nov 30, 11:59 PM PT.
export const SALE_END = Date.parse('2026-12-01T08:00:00Z');
export const SALE_PRICES = {
  '69fc30ecf179623737bd64e9_10mL': 5,
};

// Permanent price changes that start at a set moment, so they can be shipped
// ahead of time and flip on their own. Unlike SALE_PRICES these become the
// normal list price: quantity tiers apply on top and nothing is struck through.
// GLP-3 RT (retatrutide) drops the Tuesday after Cyber Monday, 12:00 AM PT.
const RETA_DROP = Date.parse('2026-12-01T08:00:00Z');
export const SCHEDULED_PRICES = {
  '69f9871d9cc1fe91aec19c8f_10mg': { from: RETA_DROP, price: 64.99 },
  '69f9871d9cc1fe91aec19c8f_20mg': { from: RETA_DROP, price: 89.99 },
};
export const scheduledPrice = (sku, now = Date.now()) => {
  const s = SCHEDULED_PRICES[sku];
  return s && now >= s.from ? s.price : null;
};

export const isSaleSku = (sku) => sku in SALE_PRICES;
// Carts store a unit price, so any SKU whose price can change on a date must be
// re-priced when the cart is read, or checkout would refuse a stale total.
export const isRepricedSku = (sku) => sku in SALE_PRICES || sku in SCHEDULED_PRICES;
export const salePrice = (sku, now = Date.now()) => (now < SALE_END && sku in SALE_PRICES ? SALE_PRICES[sku] : null);
