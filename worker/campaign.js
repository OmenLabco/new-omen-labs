// Marketing email: the Black Friday weekend campaign, and unsubscribe handling.
//
// Safety rails, because this mails real customers:
//   - The test send goes ONLY to the owner's review inbox.
//   - The real send is owner-only (not staff), only inside the sale window, and
//     refuses to run until MAILING_ADDRESS is set (CAN-SPAM requires a postal
//     address in every marketing email).
//   - Each recipient is recorded in campaign_sends, so a retried or interrupted
//     send never emails anyone twice.
//   - Unsubscribed addresses (email_suppressions) are never mailed.
import { verifyAdminSession } from './security.js';
import { signOrder, verifyOrder } from './token.js';
import { sendEmail, renderBlackFridayEmail, renderBlackFridayLetter } from './email.js';
import { PRODUCTS } from '../src/data/products.js';
import { isBlackFriday, BF_END } from '../src/data/blackFriday.js';

const SITE = 'https://omenlabs.co';
const OWNER_REVIEW_EMAIL = 'JacobBurlachenko@gmail.com';
const CAMPAIGN = 'blackfriday-2026';
const SUBJECT = 'Black Friday Weekend: Buy One, Get One Free';
const FEATURED = ['bpc-157', 'glp-rt', 'tirzepatide', 'ghk-cu', 'klow', 'tb-500'];
// Addresses made up during checkout testing — one is a real-looking gmail that
// may belong to a stranger, so it must never receive marketing.
const NEVER_MAIL = new Set(['orders.check@gmail.com', 'test@example.com', 't@example.org', 'audit@example.org']);
const FAKE_DOMAIN = /@(example\.(com|org|net)|test\.local|localhost)$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BATCH = 100;           // Resend batch API maximum
const PER_REQUEST = 500;     // keep each admin request well inside Worker limits

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const bearer = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
const utm = (path) => `${SITE}${path}${path.includes('?') ? '&' : '?'}utm_source=email&utm_campaign=blackfriday`;

let tablesReady = false;
async function ensureTables(env) {
  if (tablesReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS email_suppressions (email TEXT PRIMARY KEY, created_at INTEGER)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS campaign_sends (campaign TEXT, email TEXT, sent_at INTEGER, PRIMARY KEY (campaign, email))').run();
  tablesReady = true;
}

const unsubToken = (env, email) => signOrder(`unsub:${email}`, env.ADMIN_PASSWORD);
async function unsubscribeUrl(env, email) {
  return `${SITE}/api/unsubscribe?e=${encodeURIComponent(email)}&t=${await unsubToken(env, email)}`;
}

function featuredProducts() {
  return FEATURED.map((slug) => PRODUCTS.find((p) => p.slug === slug)).filter(Boolean).map((p) => ({
    name: p.name,
    art: p.slug === 'glp-rt' ? 'glp-rt-10mg' : p.slug,
    from: Math.min(...p.variants.map((v) => v.price).filter((x) => typeof x === 'number')),
    url: utm(`/product/${p.slug}`),
  }));
}

async function buildMessage(env, email) {
  const unsub = await unsubscribeUrl(env, email);
  return {
    subject: SUBJECT,
    html: renderBlackFridayEmail({ products: featuredProducts(), unsubscribeUrl: unsub, mailingAddress: env.MAILING_ADDRESS, shopUrl: utm('/catalog') }),
    // One-click unsubscribe in Gmail / Apple Mail (RFC 8058).
    headers: { 'List-Unsubscribe': `<${unsub}>, <mailto:support@omenlabs.co?subject=unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

async function buildLetter(env, email) {
  const unsub = await unsubscribeUrl(env, email);
  const { html, text } = renderBlackFridayLetter({ unsubscribeUrl: unsub, mailingAddress: env.MAILING_ADDRESS, shopUrl: utm('/catalog') });
  return {
    subject: 'Black Friday at Omen Labs',
    html, text,
    fromName: 'Jacob at Omen Labs',
    headers: { 'List-Unsubscribe': `<${unsub}>, <mailto:support@omenlabs.co?subject=unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// Subscribers + everyone who has ordered or has an account, de-duplicated,
// minus unsubscribes, test addresses, and anyone already sent this campaign.
async function pendingRecipients(env) {
  await ensureTables(env);
  const pull = async (sql) => { try { return (await env.DB.prepare(sql).all()).results || []; } catch { return []; } };
  const all = new Set();
  for (const r of await pull('SELECT email AS e FROM subscribers')) all.add(String(r.e || '').trim().toLowerCase());
  for (const r of await pull('SELECT DISTINCT customer_email AS e FROM orders')) all.add(String(r.e || '').trim().toLowerCase());
  for (const r of await pull('SELECT email AS e FROM customers')) all.add(String(r.e || '').trim().toLowerCase());
  const suppressed = new Set((await pull('SELECT email AS e FROM email_suppressions')).map((r) => r.e));
  const sent = new Set((await pull(`SELECT email AS e FROM campaign_sends WHERE campaign = '${CAMPAIGN}'`)).map((r) => r.e));
  return [...all].filter((e) => EMAIL_RE.test(e) && !FAKE_DOMAIN.test(e) && !NEVER_MAIL.has(e) && !suppressed.has(e) && !sent.has(e));
}

// POST /api/campaign/blackfriday/preview — one test email to the owner's inbox
// only. The recipient is fixed, so this can't be used to mail anyone else.
export async function campaignPreview(request, env) {
  if (!env.RESEND_API_KEY) return json({ error: 'Email is not configured.' }, 500);
  let variant = 'designed';
  try { variant = (await request.json())?.variant === 'letter' ? 'letter' : 'designed'; } catch { /* default */ }
  const msg = variant === 'letter' ? await buildLetter(env, OWNER_REVIEW_EMAIL) : await buildMessage(env, OWNER_REVIEW_EMAIL);
  const ok = await sendEmail(env, { to: OWNER_REVIEW_EMAIL, ...msg });
  return json({ ok, to: OWNER_REVIEW_EMAIL });
}

// GET /api/admin/campaign/blackfriday — how many would receive it, how many sent.
export async function campaignStatus(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (role !== 'admin') return json({ error: 'Only the owner account can send campaigns.' }, 403);
  if (!env.DB) return json({ error: 'Database not configured.' }, 500);
  const pending = await pendingRecipients(env);
  const sentRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM campaign_sends WHERE campaign = ?').bind(CAMPAIGN).first();
  return json({
    campaign: CAMPAIGN, subject: SUBJECT, active: isBlackFriday(), endsAt: new Date(BF_END).toISOString(),
    pending: pending.length, sent: Number(sentRow?.n || 0), mailingAddressSet: !!env.MAILING_ADDRESS,
  });
}

// POST /api/admin/campaign/blackfriday/send — sends the next PER_REQUEST
// recipients in batches; the admin UI calls it until `remaining` is 0.
export async function campaignSend(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (role !== 'admin') return json({ error: 'Only the owner account can send campaigns.' }, 403);
  if (!env.DB || !env.RESEND_API_KEY) return json({ error: 'Email is not configured.' }, 500);
  if (!env.MAILING_ADDRESS) return json({ error: 'Add MAILING_ADDRESS (your business postal address) in Cloudflare → Variables first — it is legally required in marketing email.' }, 400);
  if (!isBlackFriday()) return json({ error: 'The Black Friday sale window has ended, so this email can no longer be sent.' }, 400);

  const pending = (await pendingRecipients(env)).slice(0, PER_REQUEST);
  const from = env.ORDER_FROM_EMAIL || 'Omen Labs <support@omenlabs.co>';
  let sent = 0, failed = 0;
  for (let i = 0; i < pending.length; i += BATCH) {
    const chunk = pending.slice(i, i + BATCH);
    const payload = await Promise.all(chunk.map(async (to) => {
      const m = await buildMessage(env, to);
      return { from, to: [to], subject: m.subject, html: m.html, headers: m.headers, reply_to: 'support@omenlabs.co' };
    }));
    let ok = false;
    try {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      ok = r.ok;
    } catch {}
    if (!ok) { failed += chunk.length; break; } // stop; the rest stay pending for a retry
    const now = Date.now();
    await env.DB.batch(chunk.map((e) => env.DB.prepare('INSERT OR IGNORE INTO campaign_sends (campaign, email, sent_at) VALUES (?,?,?)').bind(CAMPAIGN, e, now)));
    sent += chunk.length;
  }
  const remaining = (await pendingRecipients(env)).length;
  return json({ ok: failed === 0, sent, failed, remaining });
}

// GET/POST /api/unsubscribe?e=&t= — signed link from the email footer / header.
export async function unsubscribe(request, env) {
  const url = new URL(request.url);
  const email = String(url.searchParams.get('e') || '').trim().toLowerCase();
  const t = url.searchParams.get('t');
  const valid = email && env.DB && (await verifyOrder(`unsub:${email}`, t, env.ADMIN_PASSWORD));
  if (valid) {
    await ensureTables(env);
    await env.DB.prepare('INSERT OR IGNORE INTO email_suppressions (email, created_at) VALUES (?,?)').bind(email, Date.now()).run();
  }
  if (request.method === 'POST') return new Response(null, { status: valid ? 200 : 400 }); // one-click
  const msg = valid
    ? `<h1>You’re unsubscribed</h1><p>${email.replace(/[<>&"]/g, '')} won’t receive Omen Labs marketing emails anymore. Order confirmations and shipping updates will still arrive.</p>`
    : '<h1>Link not recognized</h1><p>This unsubscribe link is invalid. Reply to any of our emails or write to support@omenlabs.co and we’ll remove you.</p>';
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe — Omen Labs</title></head>
<body style="margin:0;background:#0a0e1a;color:#e5e8ef;font-family:-apple-system,Arial,sans-serif"><div style="max-width:520px;margin:12vh auto;padding:32px;background:#0c1222;border:1px solid #1b2438;border-radius:16px">
<div style="font-family:monospace;letter-spacing:6px;color:#5b8bf7;font-size:12px;margin-bottom:18px">OMEN LABS</div>${msg}
<p><a href="${SITE}" style="color:#5b8bf7">Back to omenlabs.co</a></p></div></body></html>`, { status: valid ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
