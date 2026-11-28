// Shared branded HTML email templates for Omen Labs — dark theme matching the storefront.

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

// Customer-facing status messages
export const STATUS_MESSAGE = {
  processing: "Your order has been received and is being processed. You'll receive a shipping notification once your compounds are dispatched.",
  confirmed: 'Your order has been confirmed and is being prepared for shipment.',
  shipped: 'Good news — your order is on its way! Use the tracking number below to follow its progress.',
  out_for_delivery: 'Your order is out for delivery and should arrive today.',
  delivered: 'Your order has been delivered. Thank you for choosing Omen Labs.',
};

// Palette
const BG = '#0a0e1a';
const CARD = '#0c1222';
const PANEL = '#0e1426';
const BORDER = '#1b2438';
const ROW_BORDER = '#161d30';
const BLUE = '#5b8bf7';
const WHITE = '#ffffff';
const MUTED = '#9aa3b8';
const MONO = "'SF Mono',ui-monospace,Menlo,Consolas,monospace";

function layout(inner) {
  return `<!doctype html>
<html>
<body style="margin:0;background:${BG};padding:32px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${CARD};border-radius:16px;border:1px solid ${BORDER}">
      <tr><td style="padding:40px 40px 0">
        <div style="color:${BLUE};font-family:${MONO};font-size:12px;letter-spacing:5px;text-transform:uppercase">OMEN&nbsp;LABS</div>
        ${inner}
      </td></tr>
      <tr><td style="padding:28px 40px 36px">
        <div style="border-top:1px solid ${BORDER};padding-top:22px">
          <p style="color:${MUTED};font-size:13px;line-height:1.6;margin:0">Questions? Reply to this email or contact us at <a href="mailto:support@omenlabs.co" style="color:${BLUE};text-decoration:none">support@omenlabs.co</a></p>
          <p style="color:#566076;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;margin:16px 0 0">For Research Use Only — Not for Human Consumption</p>
        </div>
      </td></tr>
    </table>
    <p style="color:#3f475c;font-size:11px;margin-top:16px">© ${new Date().getFullYear()} Omen Labs · omenlabs.co</p>
  </td></tr></table>
</body>
</html>`;
}

const heading = (t) => `<h1 style="color:${WHITE};font-size:30px;font-weight:700;margin:14px 0 0;letter-spacing:-0.5px">${esc(t)}</h1>`;
const divider = () => `<div style="border-top:1px solid ${BORDER};margin:28px 0"></div>`;
const para = (t) => `<p style="color:${MUTED};font-size:16px;line-height:1.65;margin:0 0 14px">${t}</p>`;
const label = (t) => `<div style="color:${BLUE};font-family:${MONO};font-size:12px;letter-spacing:2px;text-transform:uppercase;margin:0 0 8px">${esc(t)}</div>`;

function orderNumberBlock(order) {
  return `<div style="margin:26px 0">
    ${label('Order Number')}
    <div style="color:${WHITE};font-family:${MONO};font-size:22px;font-weight:700">#${esc(order.order_number)}</div>
  </div>`;
}

function itemsTable(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:16px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#e5e8ef">${esc(i.product_name || i.name)}</td>
        <td style="padding:16px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#c2c8d4;text-align:center">${esc(i.quantity)}</td>
        <td style="padding:16px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#e5e8ef;text-align:right">$${(Number(i.price) * Number(i.quantity)).toFixed(2)}</td>
      </tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">
      <tr>
        <td style="padding:14px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE}">Product</td>
        <td style="padding:14px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE};text-align:center">Qty</td>
        <td style="padding:14px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE};text-align:right">Amount</td>
      </tr>
      ${rows}
      <tr>
        <td style="padding:18px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE}">Total</td>
        <td></td>
        <td style="padding:18px 20px;font-size:18px;font-weight:700;color:${WHITE};text-align:right">$${Number(order.total).toFixed(2)}</td>
      </tr>
    </table>`;
}

// Customer order confirmation — recreates the Base44 "Order Confirmed" email
export function renderOrderConfirmation(order) {
  return layout(`
    ${heading('Order Confirmed')}
    ${divider()}
    ${para(`Hi ${esc(order.customer_name || 'there')},`)}
    ${para("Your order has been received and is being processed. You'll receive a shipping notification once your compounds are dispatched.")}
    ${orderNumberBlock(order)}
    ${itemsTable(order)}
  `);
}

// Customer status update email
export function renderStatusUpdate(order, status) {
  const lbl = (status || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const msg = STATUS_MESSAGE[status] || `Your order status is now: ${lbl}.`;
  const tracking = order.tracking_number
    ? `<div style="margin:26px 0">${label('Tracking Number')}<div style="color:${WHITE};font-family:${MONO};font-size:16px">${esc(order.tracking_number)}</div></div>`
    : '';
  return layout(`
    ${heading(lbl)}
    ${divider()}
    ${para(`Hi ${esc(order.customer_name || 'there')},`)}
    ${para(esc(msg))}
    ${tracking}
    ${orderNumberBlock(order)}
    ${itemsTable(order)}
  `);
}

// Admin dashboard sign-in 2FA code.
// Owner alert: repeated wrong admin passwords. Escaped like every other field.
export function renderFailedLoginAlert({ count, minutes, recent = [] }) {
  const rows = recent.map((r) => `<tr>
    <td style="padding:10px 16px;border-bottom:1px solid ${ROW_BORDER};font-size:13px;color:#e5e8ef;font-family:${MONO}">${esc(r.ip)}</td>
    <td style="padding:10px 16px;border-bottom:1px solid ${ROW_BORDER};font-size:13px;color:${MUTED}">${esc(r.country || '?')}</td>
    <td style="padding:10px 16px;border-bottom:1px solid ${ROW_BORDER};font-size:13px;color:${MUTED};text-align:right">${esc(new Date(r.at).toISOString().replace('T', ' ').slice(0, 16))} UTC</td>
  </tr>`).join('');
  return layout(`
    ${heading('Failed admin sign-ins')}
    ${divider()}
    ${para(`<strong style="color:${WHITE}">${Number(count)}</strong> wrong-password attempts on the admin login in the last ${Number(minutes)} minutes. The rate limiter is already blocking repeats from the same address.`)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">${rows}</table>
    ${para("If this wasn't you, nothing is needed unless it keeps happening. Repeated bursts from many addresses mean someone is guessing; consider changing the admin password (that signs everyone out).")}
  `);
}

export function renderAdminLoginCode({ code }) {
  return layout(`
    ${heading('Admin sign-in code')}
    ${divider()}
    ${para('Use this code to finish signing in to the Omen Labs admin dashboard:')}
    <div style="margin:26px 0;text-align:center">
      <div style="display:inline-block;font-family:${MONO};font-size:34px;font-weight:800;letter-spacing:10px;color:${WHITE};background:${PANEL};border:1px solid ${BORDER};border-radius:12px;padding:18px 12px 18px 22px">${esc(code)}</div>
    </div>
    ${para('This code expires in 10 minutes. If you did not just try to sign in, someone may have your admin password — change it immediately.')}
  `);
}

// Account email-verification code (first-time sign-in).
export function renderVerifyCode({ name, code }) {
  return layout(`
    ${heading('Verify your email')}
    ${divider()}
    ${para(`Hi ${esc(name || 'there')},`)}
    ${para('Enter this code to finish setting up your Omen Labs account:')}
    <div style="margin:26px 0;text-align:center">
      <div style="display:inline-block;font-family:${MONO};font-size:34px;font-weight:800;letter-spacing:10px;color:${WHITE};background:${PANEL};border:1px solid ${BORDER};border-radius:12px;padding:18px 12px 18px 22px">${esc(code)}</div>
    </div>
    ${para('This code expires in 15 minutes. If you didn’t create an account, you can safely ignore this email.')}
  `);
}

// Internal owner digest — low / out-of-stock tracked SKUs that need restocking.
export function renderLowStockDigest(items = []) {
  const rows = items.map((it) => {
    const out = (Number(it.count) || 0) <= 0;
    const state = out
      ? `<span style="color:#f8776b;font-weight:700">SOLD OUT</span>`
      : `<span style="color:#f2c14e;font-weight:700">${Number(it.count)} left</span>`;
    return `<tr>
      <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#e5e8ef">${esc(it.name)}</td>
      <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;text-align:right">${state}</td>
    </tr>`;
  }).join('');
  return layout(`
    ${heading('Low Stock Report')}
    ${divider()}
    ${para(`${items.length} tracked item${items.length === 1 ? '' : 's'} at or below the low-stock threshold. Restock these soon to avoid sold-out listings.`)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">
      <tr>
        <td style="padding:14px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE}">Product</td>
        <td style="padding:14px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE};text-align:right">Stock</td>
      </tr>
      ${rows}
    </table>
    <p style="color:${MUTED};font-size:13px;line-height:1.6;margin:22px 0 0">Update stock levels in the admin Stock tab.</p>
  `);
}

// Internal owner notification (sent to support@) with full shipping details
export function renderOwnerNotification(order) {
  const c = order;
  return layout(`
    ${heading('New Order Received')}
    ${divider()}
    ${label('Customer')}
    ${para(`<span style="color:#e5e8ef;font-weight:600">${esc(c.customer_name)}</span><br/>
      ${esc(c.customer_email)}${c.customer_phone ? ' · ' + esc(c.customer_phone) : ''}<br/>
      ${esc(c.address)}${c.address2 ? ', ' + esc(c.address2) : ''}<br/>
      ${esc(c.city)}, ${esc(c.state || '')} ${esc(c.zip)}<br/>
      ${esc(c.country || 'United States')}`)}
    ${c.notes ? para(`<span style="color:${BLUE}">Notes:</span> ${esc(c.notes)}`) : ''}
    ${c.billing ? label('Billing Address') + para(`${esc(c.billing.name || '')}<br/>${esc(c.billing.address || '')}${c.billing.address2 ? ', ' + esc(c.billing.address2) : ''}<br/>${esc(c.billing.city || '')}, ${esc(c.billing.state || '')} ${esc(c.billing.zip || '')}<br/>${esc(c.billing.country || 'United States')}`) : para(`<span style="color:${BLUE}">Billing:</span> Same as shipping`)}
    ${order.payment_method ? para(`<span style="color:${BLUE}">Payment:</span> ${esc(order.payment_method)}`) : ''}
    ${order.shipping_method ? para(`<span style="color:${BLUE}">Shipping:</span> ${esc(order.shipping_method)} — $${Number(order.shipping_cost || 0).toFixed(2)}`) : ''}
    ${orderNumberBlock(order)}
    ${itemsTable(order)}
  `);
}

// Image-based email — the receipt is a PNG (immune to Gmail dark-mode inversion).
// Includes a hidden preheader + a real text summary so it isn't "image-only"
// (image-only emails get spam-filtered).
// The one-line preview a phone shows under the subject. Formal register, like a
// large retailer: no emoji, no first-name familiarity — just the key fact and
// the next step. The order number lives in the subject, so it isn't repeated.
function previewLine(order, status) {
  const total = `$${Number(order.total || 0).toFixed(2)}`;
  switch (status) {
    case 'shipped':
      return order.tracking_number
        ? `Your order is on its way via UPS. Tracking number: ${order.tracking_number}.`
        : 'Your order is on its way via UPS. Tracking details are available in your account.';
    case 'out_for_delivery':
      return 'Your package is out for delivery and is scheduled to arrive today.';
    case 'delivered':
      return 'Your package has been delivered. For any questions, contact support@omenlabs.co.';
    default:
      return `Thank you for your order. Order total: ${total}. A shipping confirmation with tracking will follow once your order ships.`;
  }
}

// Subject per status. The sender already reads "Omen Labs", so the subject
// states the event plainly, followed by the order number.
export function orderSubject(orderNumber, status) {
  const n = `– #${orderNumber}`;
  switch (status) {
    case 'shipped': return `📦 Your order has shipped ${n}`;
    case 'out_for_delivery': return `🚚 Your order is out for delivery ${n}`;
    case 'delivered': return `✅ Your order has been delivered ${n}`;
    default: return `Order confirmation ${n}`;
  }
}

export function renderImageEmail({ imageUrl, order, heading = 'Order Confirmed', status = 'confirmed' }) {
  // Hidden preheader carries the text content for spam filters / previews,
  // but nothing visible is HTML — so there is no background to invert. The whole
  // visible email is the PNG, which stays navy in every mode. The trailing
  // spacer stops mail apps from padding the preview with the image's alt text.
  const spacer = '&#847;&zwnj;&nbsp;'.repeat(90);
  const preheader = `${esc(previewLine(order, status))}${spacer}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
</head>
<body style="margin:0;padding:0;background:#0a0c14;font-family:-apple-system,Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0a0c14">${preheader}</div>
  <a href="https://omenlabs.co" style="text-decoration:none;border:0">
    <img src="${imageUrl}" width="600" alt="${esc(heading)} — Order #${esc(order.order_number)}" style="display:block;width:100%;max-width:600px;margin:0 auto;border:0" />
  </a>
</body>
</html>`;
}

// Black Friday weekend marketing email. Real HTML (not one big image) so it
// reads, scales, and passes spam filters; product renders are hosted images.
// Compliance: research-use wording only, no benefit claims; footer carries the
// physical address and an unsubscribe link (CAN-SPAM).
export function renderBlackFridayEmail({ products = [], unsubscribeUrl, mailingAddress, shopUrl, site = 'https://omenlabs.co' }) {
  // Navy, product-forward layout that continues the banner: real vial renders
  // grouped the way the deal
  // works (a pair for BOGO, a 5 + 5 box for the kit). The groupings are
  // pre-composed PNGs from scripts/gen-email-art.py, since email clients
  // can't overlap images with CSS.
  const ART = `${site}/email/bf`;
  // Bump when the art is regenerated: Gmail's image proxy caches by URL, so
  // an unchanged link keeps showing the old picture.
  const V = '?v=3';
  const INK = '#ffffff';
  const SUB = '#a9b3cc';
  const LINE = '#243056';
  const TILE = '#1a2548';
  const ACC = '#7aa2ff';
  const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";
  const label = (t, color = SUB) => `<div style="font-family:${MONO};font-size:10px;letter-spacing:3px;text-transform:uppercase;color:${color}">${t}</div>`;
  const offer = (img, tag, title, body) => `
    <td width="50%" valign="top" style="padding:6px">
      <a href="${shopUrl}" style="display:block;text-decoration:none;background:${TILE};border-radius:14px">
        <img src="${ART}/${img}.png${V}" width="260" alt="" style="display:block;width:100%;max-width:260px;height:auto;margin:0 auto;border:0" />
        <div style="padding:4px 18px 20px">
          ${label(tag, ACC)}
          <div style="font-family:${SANS};font-size:22px;font-weight:800;color:${INK};margin:6px 0 4px;line-height:1.15">${title}</div>
          <div style="font-family:${SANS};font-size:13px;line-height:1.5;color:${SUB}">${body}</div>
        </div>
      </a>
    </td>`;
  const tile = (p) => `
    <td width="33%" valign="top" style="padding:5px">
      <a href="${p.url}" style="display:block;text-decoration:none;background:${TILE};border-radius:12px">
        <img src="${ART}/pair-${p.art}.png${V}" width="170" alt="${esc(p.name)}" style="display:block;width:100%;max-width:170px;height:auto;margin:0 auto;border:0" />
        <div style="padding:0 12px 14px;font-family:${SANS}">
          <div style="font-size:13px;font-weight:700;color:${INK};white-space:nowrap">${esc(p.name)}</div>
          <div style="font-size:12px;color:${SUB};margin-top:2px">2 for $${Number(p.from).toFixed(2)}</div>
        </div>
      </a>
    </td>`;
  const rows = [];
  for (let i = 0; i < products.length; i += 3) {
    const r = products.slice(i, i + 3);
    rows.push(`<tr>${r.map(tile).join('')}${'<td width="33%"></td>'.repeat(3 - r.length)}</tr>`);
  }
  // Gmail Promotions annotations: shows the deal and its end date as a badge on
  // the message in the Promotions tab, plus an image preview in grid view.
  const annotations = JSON.stringify([
    { '@context': 'http://schema.org/', '@type': 'Organization', name: 'Omen Labs', url: site, logo: `${site}/favicon-512.png` },
    {
      '@context': 'http://schema.org/', '@type': 'DiscountOffer',
      description: 'Buy one, get one free', discountValue: '2nd vial free',
      availabilityStarts: '2026-11-27T00:00:00-08:00', availabilityEnds: '2026-11-29T23:59:00-08:00',
    },
    { '@context': 'http://schema.org/', '@type': 'PromotionCard', image: `${ART}/banner.jpg${V}`, url: shopUrl, headline: 'Black Friday: buy one, get one free + 60% off 10-vial kits' },
  ]).replace(/</g, '\\u003c');
  const preheader = 'Buy one vial, get one free — or 60% off 10-vial kits. Black Friday weekend through Sunday at midnight PT.';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>Black Friday Weekend — Omen Labs</title>
<script type="application/ld+json">${annotations}</script>
</head>
<body style="margin:0;padding:0;background:#070a14;font-family:${SANS}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#070a14">${preheader}${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070a14"><tr><td align="center" style="padding:24px 10px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#121b38;border-radius:18px;overflow:hidden">
      <tr><td style="padding:0;line-height:0">
        <a href="${shopUrl}"><img src="${ART}/banner.jpg${V}" width="600" alt="Omen Labs Black Friday: buy one, get one free, plus 60% off 10-vial kits. Through Sunday, November 29." style="display:block;width:100%;max-width:600px;height:auto;border:0" /></a>
      </td></tr>
      <tr><td style="padding:24px 30px 0">
        <p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.6;color:${SUB}">Two of the same vial and the second is on us. Mixing it up? Any second vial is 50% off. No code needed — deals apply automatically at checkout through Sunday, November 29 at 11:59pm PT.</p>
      </td></tr>
      <tr><td align="center" style="padding:20px 30px 8px">
        <a href="${shopUrl}" style="display:inline-block;background:#ffffff;color:#0a0e1a;text-decoration:none;font-family:${SANS};font-weight:700;font-size:15px;padding:15px 38px;border-radius:999px">Shop the sale</a>
      </td></tr>
      <tr><td style="padding:22px 18px 4px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          ${offer('bogo', 'BOGO', '2nd vial free', 'Same vial, 2nd is free. Any other vial, 50% off.')}
          ${offer('kit', 'Kit of 10', '60% off', '10 of one vial, or split it 5 + 5 between two.')}
        </tr></table>
      </td></tr>
      <tr><td style="padding:24px 19px 6px">
        <div style="padding:0 6px 10px">${label('Shop by compound')}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join('')}</table>
      </td></tr>
      <tr><td align="center" style="padding:18px 30px 4px">
        <a href="${shopUrl}" style="font-family:${SANS};font-size:14px;font-weight:700;color:${ACC};text-decoration:none">See the full catalog →</a>
      </td></tr>
      <tr><td style="padding:22px 30px 30px">
        <div style="border-top:1px solid ${LINE};padding-top:18px;font-family:${SANS};font-size:11px;line-height:1.6;color:#8790ab">
          Offers valid Friday, November 27 through Sunday, November 29, 2026 at 11:59pm PT, on peptides only (excludes bacteriostatic water and lab supplies). Kit pricing applies to 10 vials of one product or 5 + 5 of two products. Cannot be combined with promo or referral codes, bundle pricing, or quantity discounts; crypto payment discount and reward points still apply. While supplies last.<br/><br/>
          <strong style="color:${INK}">For research use only. Not for human or animal consumption.</strong> Products are sold exclusively as laboratory reference materials.<br/><br/>
          Omen Labs · ${esc(mailingAddress || '[MAILING ADDRESS REQUIRED BEFORE SENDING]')}<br/>
          You’re receiving this because you created an account or placed an order at omenlabs.co.
          <a href="${unsubscribeUrl}" style="color:${ACC};text-decoration:underline">Unsubscribe</a>
        </div>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;
}

// Generic single-image email (no order context) — e.g. account-credit notices.
export function renderImageOnlyEmail({ imageUrl, heading = 'Omen Labs', preheader = '', alt = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
</head>
<body style="margin:0;padding:0;background:#0a0c14;font-family:-apple-system,Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0a0c14">${esc(preheader)}</div>
  <a href="https://omenlabs.co" style="text-decoration:none;border:0">
    <img src="${imageUrl}" width="600" alt="${esc(alt || heading)}" style="display:block;width:100%;max-width:600px;margin:0 auto;border:0" />
  </a>
</body>
</html>`;
}

// Owner alert — an affiliate asked to be paid. Says exactly what to send where,
// so the owner can pay from their phone, then mark it paid in Admin.
export function renderPayoutRequestAlert({ name, email, code, amount, methodLabel, handle, available, site = 'https://omenlabs.co' }) {
  const row = (k, v, opts = {}) => `<tr>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:13px;color:${MUTED}">${esc(k)}</td>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:${opts.big ? '20px' : '14px'};font-weight:${opts.big ? '700' : '400'};color:${opts.big ? '#fbbf24' : '#e5e8ef'};text-align:right${opts.mono ? `;font-family:${MONO}` : ''}">${v}</td>
  </tr>`;
  return layout(`
    ${heading('Payout Requested')}
    ${divider()}
    ${para(`<strong style="color:${WHITE}">${esc(name || code)}</strong> asked to be paid their affiliate commission.`)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">
      ${row('Amount', `$${Number(amount).toFixed(2)}`, { big: true })}
      ${row('Send via', esc(methodLabel))}
      ${row('Send to', esc(handle), { mono: true })}
      ${row('Affiliate code', esc(code), { mono: true })}
      ${row('Affiliate email', esc(email))}
      ${row('Left after this', `$${Math.max(0, Number(available) - Number(amount)).toFixed(2)}`)}
    </table>
    ${para(`Once you've sent it, open <a href="${site}/admin/orders" style="color:${BLUE}">Admin → Affiliates</a> and press <strong style="color:${WHITE}">Mark paid</strong>. That emails them their receipt.`)}
  `);
}

// Affiliate payout receipt — sent when the owner marks a payout as paid.
export function renderPayoutReceipt({ name, code, amount, methodLabel, handle, receiptNo, paidDate }) {
  let when;
  try { when = new Date(paidDate).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/New_York' }) + ' ET'; }
  catch { when = new Date(paidDate).toUTCString(); }
  const row = (k, v, opts = {}) => `<tr>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:13px;color:${MUTED}">${esc(k)}</td>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:${opts.big ? '20px' : '14px'};font-weight:${opts.big ? '700' : '400'};color:${opts.big ? '#4ade80' : '#e5e8ef'};text-align:right${opts.mono ? `;font-family:${MONO}` : ''}">${v}</td>
  </tr>`;
  return layout(`
    ${heading('Payout Sent')}
    ${divider()}
    ${para(`Hi ${esc(name || 'there')},`)}
    ${para('Your affiliate commission payout has been sent. Keep this receipt for your records.')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">
      ${row('Amount paid', `$${Number(amount).toFixed(2)}`, { big: true })}
      ${row('Method', esc(methodLabel))}
      ${row('Sent to', esc(handle), { mono: true })}
      ${row('Date & time', esc(when))}
      ${row('Receipt #', esc(receiptNo), { mono: true })}
      ${row('Affiliate code', esc(code), { mono: true })}
    </table>
    ${para('If anything looks off, just reply to this email and we\'ll sort it out.')}
  `);
}

// Abandoned-cart reminder for a logged-in shopper.
export function renderAbandonedCart({ name, items, subtotal }) {
  const rows = (Array.isArray(items) ? items : []).map((i) => `<tr>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#e5e8ef">${esc(i.product_name)}</td>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#c2c8d4;text-align:center">×${esc(i.quantity)}</td>
    <td style="padding:14px 20px;border-bottom:1px solid ${ROW_BORDER};font-size:15px;color:#e5e8ef;text-align:right">$${(Number(i.price) * Number(i.quantity)).toFixed(2)}</td>
  </tr>`).join('');
  return layout(`
    ${heading('You left something behind')}
    ${divider()}
    ${para(`Hi ${esc(name || 'there')},`)}
    ${para('Your cart is still saved — pick up right where you left off whenever you’re ready.')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;background:${PANEL};border:1px solid ${BORDER};border-radius:12px;border-collapse:separate;overflow:hidden">
      ${rows}
      <tr>
        <td style="padding:16px 20px;font-family:${MONO};font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${BLUE}">Subtotal</td>
        <td></td>
        <td style="padding:16px 20px;font-size:17px;font-weight:700;color:${WHITE};text-align:right">$${Number(subtotal || 0).toFixed(2)}</td>
      </tr>
    </table>
    <div style="margin:26px 0 6px">
      <a href="https://omenlabs.co/checkout" style="display:inline-block;background:${BLUE};color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:10px">Return to checkout →</a>
    </div>
    ${para('<span style="font-size:13px;color:#8a90a0">Prices and availability may change. Questions? Just reply to this email.</span>')}
  `);
}

// Back-in-stock notification.
export function renderRestockBack({ productName, url }) {
  return layout(`
    ${heading('Back in stock')}
    ${divider()}
    ${para(`Good news — <b style="color:${WHITE}">${esc(productName || 'the item you wanted')}</b> is back in stock at Omen Labs.`)}
    ${para('Stock can move fast, so grab it while it lasts:')}
    <div style="margin:24px 0 6px">
      <a href="${esc(url)}" style="display:inline-block;background:${BLUE};color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:10px">Shop it now →</a>
    </div>
    ${para('<span style="font-size:13px;color:#8a90a0">You asked to be notified when this restocked. No further emails for this item.</span>')}
  `);
}

// Helper to send via Resend
export async function sendEmail(env, { to, subject, html, replyTo, headers }) {
  if (!env.RESEND_API_KEY) return false;
  const from = env.ORDER_FROM_EMAIL || 'Omen Labs <support@omenlabs.co>';
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}), ...(headers ? { headers } : {}) }),
    });
    return resp.ok;
  } catch {
    // best effort
    return false;
  }
}
