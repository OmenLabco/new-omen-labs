import { handleOrder, orderStatus } from './order.js';
import { listOrders, updateOrder, adminLogin, adminVerify2fa, adminResend2fa, listAffiliates, listCustomers, setMembership, adjustPoints, sendCreditEmail, deleteCustomer, zelleSetup, cryptoCheck, deleteOrder, profitCosts, listPayouts, updatePayout, createOrder, setAffiliatePartner } from './admin.js';
import { receiptImage, creditImage } from './receiptImage.js';
import { verifyOrder } from './token.js';
import { loginAffiliate, affiliateStats, validateCode, requestPayout } from './affiliate.js';
import { signupCustomer, loginCustomer, customerMe, enrollAffiliate, verifyCustomer, resendVerification } from './customer.js';
import { withSecurity, rateLimit, tooMany, clientIp } from './security.js';
import { getOffer } from './offers.js';
import { pushKey, pushSubscribe, pushUnsubscribe, pushTest } from './push.js';
import { honeypotGate, filledHoneypot, recordFormBot, adminSecurity, adminUnban } from './honeypot.js';
import { handleZelleNotify } from './zelle.js';
import { listStock, updateStock, publicStock, restockNotifySignup, runLowStockDigest } from './stock.js';
import { listPromos, upsertPromo, deletePromo } from './promos.js';
import { handleSubscribe, listSubscribers } from './subscribe.js';
import { syncCart, runAbandonedCartWatch } from './cart.js';
import { getProductBySlug, PRODUCTS } from '../src/data/products.js';

// Per-product SEO / social-unfurl meta injected into the SPA HTML shell so
// shared product links preview with the right name, description, and image
// (crawlers don't run the app's JS, so this has to happen server-side).
const escAttr = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function injectProductMeta(html, p) {
  const title = `${p.name} — Omen Labs`;
  const desc = (p.short_description || p.description || '').replace(/\s+/g, ' ').slice(0, 180);
  const url = `https://omenlabs.co/product/${p.slug}`;
  const img = p.image ? `https://omenlabs.co${p.image}` : 'https://omenlabs.co/og-image.png?v=2';
  const DEF_T = 'Omen Labs — Research-Grade Peptides';
  const DEF_D1 = 'Pharmaceutical-grade peptide compounds for advanced research. HPLC-verified, COA included, cold-chain shipped.';
  // Must match the og/twitter description in index.html exactly.
  const DEF_D2 = 'HPLC-tested research peptides, cold-chain shipped.';
  return html
    .replace(`<title>${DEF_T}</title>`, `<title>${escAttr(title)}</title>`)
    .replaceAll(`content="${DEF_T}"`, `content="${escAttr(title)}"`)
    .replace(`content="${DEF_D1}"`, `content="${escAttr(desc)}"`)
    .replaceAll(`content="${DEF_D2}"`, `content="${escAttr(desc)}"`)
    .replace('content="https://omenlabs.co"', `content="${escAttr(url)}"`)
    .replaceAll('https://omenlabs.co/og-image.png?v=2', escAttr(img));
}

// For /admin/* pages, serve HTML that points at the ADMIN web-app manifest + Apple
// PWA tags, so "Add to Home Screen" installs a standalone "Omen Admin" app that
// opens straight to /admin/orders (iOS reads these from the served HTML, not JS).
function injectAdminMeta(html) {
  return html
    .replace(
      '<link rel="manifest" href="/manifest.json" />',
      '<link rel="manifest" href="/admin.webmanifest" />\n'
      + '    <meta name="apple-mobile-web-app-capable" content="yes" />\n'
      + '    <meta name="mobile-web-app-capable" content="yes" />\n'
      + '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />\n'
      + '    <meta name="apple-mobile-web-app-title" content="Omen Admin" />'
    )
    .replace('<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3" />', '<link rel="apple-touch-icon" href="/admin-180.png?v=2" />')
    .replace('<title>Omen Labs — Research-Grade Peptides</title>', '<title>Omen Admin</title>');
}
import { runCryptoWatch } from './cryptoWatch.js';
import { handleShipstationWebhook, runShipstationSync } from './shipstation.js';
import { runTrackingWatch } from './tracking.js';
import { recordPresence, liveStats, socialProof } from './presence.js';
import { recordCheckoutReached, funnelStats, returningStats } from './funnel.js';
import { recordPageview, trafficStats } from './traffic.js';
import { emailList } from './emails.js';
import { paypalConfig, paypalCreate, paypalCapture } from './paypal.js';
import { squareConfig, squareCreate, squareReturn, squarePay } from './square.js';
import { campaignPreview, campaignStatus, campaignSend, unsubscribe } from './campaign.js';
import { createPaymentSession, paymentCallback, paymentStatus } from './payment.js';
import { handleIncomingEmail } from './emailIn.js';

// Per-endpoint rate limits (max attempts / window). Keyed by client IP.
const M10 = 10 * 60 * 1000;
const M30 = 30 * 60 * 1000;
const H1 = 60 * 60 * 1000;
// Every public endpoint that writes to D1, sends email, or calls a paid API is
// listed here. max = per client IP; globalMax = across ALL IPs, which is what
// stops a distributed botnet from burning the email quota or the D1 bill.
const LIMITS = {
  // Sign-in
  '/api/admin/login': { max: 8, windowMs: M10, globalMax: 40 },
  '/api/admin/verify-2fa': { max: 20, windowMs: M10, globalMax: 60 },
  '/api/admin/resend-2fa': { max: 6, windowMs: M30, globalMax: 20 },
  '/api/customer/login': { max: 10, windowMs: M10, globalMax: 300 },
  '/api/affiliate/login': { max: 10, windowMs: M10, globalMax: 300 },
  '/api/customer/verify': { max: 20, windowMs: M10 },
  // Send email to an address the caller chooses — capped globally so the Resend
  // quota (and our sender reputation) can't be burned to block real receipts.
  '/api/customer/signup': { max: 10, windowMs: H1, globalMax: 60 },
  '/api/customer/resend': { max: 6, windowMs: M30, globalMax: 60 },
  '/api/subscribe': { max: 20, windowMs: H1, globalMax: 150 },
  '/api/restock-notify': { max: 20, windowMs: H1, globalMax: 150 },
  '/api/order': { max: 20, windowMs: M10, globalMax: 300 },
  // Money
  '/api/square/pay': { max: 8, windowMs: M10, globalMax: 120 }, // card-testing target
  '/api/square/create': { max: 20, windowMs: M10, globalMax: 200 },
  '/api/square/return': { max: 30, windowMs: M10 },
  '/api/paypal/create': { max: 20, windowMs: M10 },
  '/api/paypal/capture': { max: 20, windowMs: M10 },
  '/api/pay/session': { max: 40, windowMs: M10 },
  '/api/affiliate/payout': { max: 12, windowMs: H1 },
  '/api/customer/affiliate-enroll': { max: 10, windowMs: H1 },
  // Lookups that could be enumerated (promo / affiliate codes, order status)
  '/api/affiliate/validate': { max: 30, windowMs: M10 },
  '/api/order/status': { max: 120, windowMs: M10 }, // confirmation page polls every 12s
  // High-volume analytics writes — generous per visitor, hard ceiling overall
  '/api/presence': { max: 60, windowMs: M10, globalMax: 20000 },
  '/api/pageview': { max: 120, windowMs: M10, globalMax: 20000 },
  '/api/checkout-reached': { max: 30, windowMs: M10 },
  '/api/cart/sync': { max: 60, windowMs: M10 },
  // Inbound webhooks (secret-checked too, but don't let them be flooded)
  '/api/zelle/notify': { max: 60, windowMs: M10 },
  '/api/shipstation/webhook': { max: 120, windowMs: M10 },
  '/api/pay/callback': { max: 120, windowMs: M10 },
  // Marketing: the test send only mails the owner, but don't let it be spammed.
  '/api/campaign/blackfriday/preview': { max: 5, windowMs: H1, globalMax: 5 },
  '/api/unsubscribe': { max: 30, windowMs: M10 },
  // Offer IDs are unguessable, but don't let anyone try them quickly.
  '/api/offer': { max: 30, windowMs: M10 },
  // Test pushes go to Apple/Google; keep it a tap, not a flood.
  '/api/admin/push/test': { max: 10, windowMs: M10 },
};
// Webhook senders we don't control may stream bodies without Content-Length.
const NO_LENGTH_OK = new Set(['/api/zelle/notify', '/api/shipstation/webhook', '/api/pay/callback', '/api/unsubscribe']);
const MAX_BODY_BYTES = 100 * 1024; // 100 KB cap on any request body
// Forms with the hidden honeypot field -> the fake "success" a bot gets back.
const HP_FORMS = {
  '/api/subscribe': { ok: true, code: 'WELCOME10', discountPct: 10 },
  '/api/customer/signup': { ok: true, verify: true },
  '/api/restock-notify': { ok: true },
};

const STATUS_MESSAGE = {
  processing: "Your order has been received and is being processed. You'll receive a shipping notification once your compounds are dispatched.",
  confirmed: 'Your order has been confirmed and is being prepared for shipment.',
  shipped: 'Good news — your order is on its way! Use the tracking number below to follow its progress.',
  out_for_delivery: 'Your order is out for delivery and should arrive today.',
  delivered: 'Your order has been delivered. Thank you for choosing Omen Labs.',
};

function safeParse(s) {
  try { return JSON.parse(s || '[]'); } catch { return []; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    // Banned IPs, decoy paths and the planted canary key (worker/honeypot.js).
    const trap = await honeypotGate(request, env, pathname);
    if (trap) return withSecurity(trap);

    // Reject oversized request bodies before doing any work.
    if ((method === 'POST' || method === 'PUT' || method === 'PATCH') && pathname.startsWith('/api/')) {
      const raw = request.headers.get('Content-Length');
      // Without a length the cap above can't be enforced up front, so browsers
      // (which always send it) are required to; known webhooks are exempt.
      if (raw == null && !NO_LENGTH_OK.has(pathname)) {
        return withSecurity(new Response(JSON.stringify({ error: 'Content-Length required.' }), { status: 411, headers: { 'Content-Type': 'application/json' } }));
      }
      const len = Number(raw || 0);
      if (!Number.isFinite(len) || len > MAX_BODY_BYTES) {
        return withSecurity(new Response(JSON.stringify({ error: 'Request too large.' }), { status: 413, headers: { 'Content-Type': 'application/json' } }));
      }
    }

    // Rate-limit sensitive endpoints by client IP.
    const limit = LIMITS[pathname];
    if (limit && method !== 'OPTIONS' && method !== 'HEAD') {
      const { allowed, retryAfter } = await rateLimit(env, `${pathname}:${clientIp(request)}`, limit.max, limit.windowMs);
      if (!allowed) return withSecurity(tooMany(retryAfter));
      if (limit.globalMax) {
        const g = await rateLimit(env, `${pathname}:__global__`, limit.globalMax, limit.windowMs);
        if (!g.allowed) return withSecurity(tooMany(g.retryAfter));
      }
    }

    // Public forms carry a hidden bait field; if a bot filled it, pretend it
    // worked so it moves on, and record it. Runs after the rate limiter.
    if (method === 'POST' && HP_FORMS[pathname]) {
      const body = await request.clone().json().catch(() => null);
      if (filledHoneypot(body)) {
        await recordFormBot(request, env, pathname);
        return withSecurity(new Response(JSON.stringify(HP_FORMS[pathname]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    }

    return withSecurity(await route(request, env, url, pathname, method));
  },

  // Cron trigger: auto-confirm crypto payments + advance shipped orders via USPS tracking.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.all([runCryptoWatch(env), runShipstationSync(env), runTrackingWatch(env), runAbandonedCartWatch(env), runLowStockDigest(env)]));
  },

  // Email Routing: Cash App receipt emails → auto-confirm the matching order.
  async email(message, env, ctx) {
    ctx.waitUntil(handleIncomingEmail(message, env));
  },
};

async function route(request, env, url, pathname, method) {
    if (pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /checkout\nDisallow: /account\nDisallow: /api/v1/internal/\n\nSitemap: https://omenlabs.co/sitemap.xml\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (pathname === '/sitemap.xml') {
      const staticPaths = ['/', '/catalog', '/verify', '/about', '/faq', '/handling', '/affiliates', '/order-status', '/terms', '/privacy', '/refund', '/shipping'];
      const productPaths = PRODUCTS.filter((p) => p.slug && p.slug !== 'test-item').map((p) => `/product/${p.slug}`);
      const url2 = (loc, pri) => `  <url><loc>https://omenlabs.co${loc}</loc><priority>${pri}</priority></url>`;
      const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[url2('/', '1.0'), ...staticPaths.slice(1).map((p) => url2(p, '0.7')), ...productPaths.map((p) => url2(p, '0.8'))].join('\n')}\n</urlset>`;
      return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
    }
    if (pathname === '/api/order') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return handleOrder(request, env);
    }
    if (pathname === '/api/order/status') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return orderStatus(request, env);
    }
    if (pathname === '/api/presence') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return recordPresence(request, env);
    }
    if (pathname === '/api/checkout-reached') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return recordCheckoutReached(request, env);
    }
    if (pathname === '/api/paypal/config') {
      return paypalConfig(request, env);
    }
    if (pathname === '/api/paypal/create') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return paypalCreate(request, env);
    }
    if (pathname === '/api/paypal/capture') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return paypalCapture(request, env);
    }
    if (pathname === '/api/square/config') {
      return squareConfig(request, env);
    }
    if (pathname === '/api/square/create') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return squareCreate(request, env);
    }
    if (pathname === '/api/square/return') {
      return squareReturn(request, env);
    }
    if (pathname === '/api/campaign/blackfriday/preview') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return campaignPreview(request, env);
    }
    if (pathname === '/api/admin/campaign/blackfriday') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return campaignStatus(request, env);
    }
    if (pathname === '/api/admin/campaign/blackfriday/send') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return campaignSend(request, env);
    }
    if (pathname === '/api/unsubscribe') {
      return unsubscribe(request, env);
    }
    if (pathname === '/api/square/pay') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return squarePay(request, env);
    }
    if (pathname === '/api/admin/funnel') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return funnelStats(request, env);
    }
    if (pathname === '/api/admin/returning') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return returningStats(request, env);
    }
    if (pathname === '/api/pageview') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return recordPageview(request, env);
    }
    if (pathname === '/api/admin/emails') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return emailList(request, env);
    }
    if (pathname === '/api/admin/traffic') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return trafficStats(request, env);
    }
    if (pathname === '/api/admin/live') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return liveStats(request, env);
    }

    // Card payments (hosted/tokenized) — inert until configured
    if (pathname === '/api/pay/status') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return paymentStatus(request, env);
    }
    if (pathname === '/api/pay/session') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return createPaymentSession(request, env);
    }
    if (pathname === '/api/pay/callback') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return paymentCallback(request, env);
    }

    // Receipt image (referenced from emails; public but token-gated)
    if (pathname === '/api/receipt-image') {
      const o = url.searchParams.get('o');
      const t = url.searchParams.get('t');
      const type = url.searchParams.get('type') || 'confirmation';
      const statusParam = url.searchParams.get('status') || 'shipped';
      if (!o || !(await verifyOrder(o, t, env.ADMIN_PASSWORD))) {
        return new Response('Not found', { status: 404 });
      }
      if (!env.DB) return new Response('Not configured', { status: 500 });
      const dbOrder = await env.DB.prepare('SELECT * FROM orders WHERE order_number = ?').bind(o).first();
      if (!dbOrder) return new Response('Not found', { status: 404 });
      const order = { ...dbOrder, items: safeParse(dbOrder.items), billing: dbOrder.billing ? safeParse(dbOrder.billing) : null };

      let opts = { title: 'Order Confirmed' };
      if (type === 'status') {
        const label = statusParam.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        opts = { title: label, message: STATUS_MESSAGE[statusParam], tracking: order.tracking_number };
      }
      const resp = await receiptImage(order, opts);
      const headers = new Headers(resp.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(resp.body, { status: resp.status, headers });
    }
    if (pathname === '/api/credit-image') {
      const e = (url.searchParams.get('e') || '').toLowerCase();
      const p = Math.round(Number(url.searchParams.get('p')));
      const t = url.searchParams.get('t');
      if (!e || !Number.isFinite(p) || p <= 0 || !(await verifyOrder(`credit:${e}:${p}`, t, env.ADMIN_PASSWORD))) {
        return new Response('Not found', { status: 404 });
      }
      let name = '';
      if (env.DB) {
        const cust = await env.DB.prepare('SELECT name FROM customers WHERE LOWER(email) = ?').bind(e).first();
        name = cust?.name || '';
      }
      const resp = await creditImage({ name, points: p, dollars: +(p * 0.05).toFixed(2) });
      const headers = new Headers(resp.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(resp.body, { status: resp.status, headers });
    }

    // Customer accounts + rewards
    if (pathname === '/api/customer/signup') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return signupCustomer(request, env);
    }
    if (pathname === '/api/customer/login') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return loginCustomer(request, env);
    }
    if (pathname === '/api/customer/verify') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return verifyCustomer(request, env);
    }
    if (pathname === '/api/customer/resend') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return resendVerification(request, env);
    }
    if (pathname === '/api/customer/me') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return customerMe(request, env);
    }
    if (pathname === '/api/customer/affiliate-enroll') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return enrollAffiliate(request, env);
    }

    // Affiliate program (unified login — join/enroll happens via the customer account)
    if (pathname === '/api/affiliate/login') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return loginAffiliate(request, env);
    }
    if (pathname === '/api/affiliate/stats') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return affiliateStats(request, env);
    }
    if (pathname === '/api/affiliate/payout') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return requestPayout(request, env);
    }
    if (pathname === '/api/affiliate/validate') {
      if (method !== 'GET' && method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return validateCode(request, env);
    }

    if (pathname === '/api/shipstation/webhook') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return handleShipstationWebhook(request, env);
    }
    if (pathname === '/api/zelle/notify') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return handleZelleNotify(request, env);
    }
    if (pathname === '/api/admin/login') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return adminLogin(request, env);
    }
    if (pathname === '/api/admin/verify-2fa') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return adminVerify2fa(request, env);
    }
    if (pathname === '/api/admin/resend-2fa') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return adminResend2fa(request, env);
    }
    if (pathname === '/api/admin/push/key') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return pushKey(request, env);
    }
    if (pathname === '/api/admin/push/subscribe') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return pushSubscribe(request, env);
    }
    if (pathname === '/api/admin/push/unsubscribe') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return pushUnsubscribe(request, env);
    }
    if (pathname === '/api/admin/push/test') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return pushTest(request, env);
    }
    if (pathname === '/api/offer') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return getOffer(request, env);
    }
    if (pathname === '/api/admin/security') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return adminSecurity(request, env);
    }
    if (pathname === '/api/admin/security/unban') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return adminUnban(request, env);
    }
    if (pathname === '/api/admin/affiliates/partner') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return setAffiliatePartner(request, env);
    }
    if (pathname === '/api/admin/affiliates') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return listAffiliates(request, env);
    }
    if (pathname === '/api/admin/customers') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return listCustomers(request, env);
    }
    if (pathname === '/api/stock') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return publicStock(request, env);
    }
    if (pathname === '/api/social-proof') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return socialProof(request, env);
    }
    if (pathname === '/api/restock-notify') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return restockNotifySignup(request, env);
    }
    if (pathname === '/api/subscribe') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return handleSubscribe(request, env);
    }
    if (pathname === '/api/cart/sync') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return syncCart(request, env);
    }
    if (pathname === '/api/admin/subscribers') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return listSubscribers(request, env);
    }
    if (pathname === '/api/admin/stock') {
      if (method === 'GET') return listStock(request, env);
      if (method === 'POST') return updateStock(request, env);
      return new Response('Method Not Allowed', { status: 405 });
    }
    if (pathname === '/api/admin/promos') {
      if (method === 'GET') return listPromos(request, env);
      if (method === 'POST') return upsertPromo(request, env);
      return new Response('Method Not Allowed', { status: 405 });
    }
    if (pathname === '/api/admin/promos/delete') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return deletePromo(request, env);
    }
    if (pathname === '/api/admin/payouts') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return listPayouts(request, env);
    }
    if (pathname === '/api/admin/payouts/update') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return updatePayout(request, env);
    }
    if (pathname === '/api/admin/customers/membership') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return setMembership(request, env);
    }
    if (pathname === '/api/admin/customers/points') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return adjustPoints(request, env);
    }
    if (pathname === '/api/admin/customers/credit-email') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return sendCreditEmail(request, env);
    }
    if (pathname === '/api/admin/customers/delete') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return deleteCustomer(request, env);
    }
    if (pathname === '/api/admin/crypto-check') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return cryptoCheck(request, env);
    }
    if (pathname === '/api/admin/zelle-setup') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return zelleSetup(request, env);
    }
    if (pathname === '/api/admin/profit-costs') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return profitCosts(request, env);
    }
    if (pathname === '/api/admin/orders') {
      if (method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      return listOrders(request, env);
    }
    if (pathname === '/api/admin/orders/create') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return createOrder(request, env);
    }
    if (pathname === '/api/admin/orders/update') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return updateOrder(request, env);
    }
    if (pathname === '/api/admin/orders/delete') {
      if (method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
      return deleteOrder(request, env);
    }

    // Static assets / SPA shell. Force browsers to revalidate the HTML shell so
    // a new deploy is picked up immediately (hashed JS/CSS stay cacheable).
    const assetResp = await env.ASSETS.fetch(request);
    const ct = assetResp.headers.get('Content-Type') || '';
    if (ct.includes('text/html')) {
      const h = new Headers(assetResp.headers);
      h.set('Cache-Control', 'no-cache, must-revalidate');
      // Inject per-product meta so shared product links unfurl correctly.
      const pm = pathname.match(/^\/product\/([a-z0-9-]+)\/?$/i);
      const product = pm && getProductBySlug(pm[1]);
      if (product) {
        const html = injectProductMeta(await assetResp.text(), product);
        return new Response(html, { status: assetResp.status, statusText: assetResp.statusText, headers: h });
      }
      // Admin pages advertise the installable "Omen Admin" app.
      if (pathname === '/admin' || pathname.startsWith('/admin/')) {
        const html = injectAdminMeta(await assetResp.text());
        return new Response(html, { status: assetResp.status, statusText: assetResp.statusText, headers: h });
      }
      return new Response(assetResp.body, { status: assetResp.status, statusText: assetResp.statusText, headers: h });
    }
    return assetResp;
}
