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

export const isSaleSku = (sku) => sku in SALE_PRICES;
export const salePrice = (sku, now = Date.now()) => (now < SALE_END && sku in SALE_PRICES ? SALE_PRICES[sku] : null);
