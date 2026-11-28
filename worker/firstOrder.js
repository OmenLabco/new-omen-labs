// "Is this a first order?" — decides the 20% new-customer affiliate discount and
// first-order-only promo codes (WELCOME10).
//
// Matching on the email alone let one person take the first-order discount over
// and over with fresh accounts. A person is "returning" if ANY earlier order
// shares their email (after normalising), phone, or street address + ZIP — the
// address is what a repeat buyer can't change without changing where the vials
// ship to. Side effect, accepted: a second person at the same street address
// gets the returning-customer rate instead of the first-order one.

// Orders that never completed don't use up anyone's first order.
const NOT_AN_ORDER = ['cancelled', 'canceled', 'failed'];

// Gmail ignores dots and "+tags" in the local part, so j.doe+2@gmail.com and
// jdoe@gmail.com are the same inbox. Every provider ignores +tags in practice.
export function emailKey(email) {
  const e = String(email || '').trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return '';
  let local = e.slice(0, at).split('+')[0];
  let domain = e.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return local ? `${local}@${domain}` : '';
}

// Last 10 digits, so "+1 (555) 010-2030" and "5550102030" match.
export function phoneKey(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

const STREET_WORDS = {
  street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', boulevard: 'blvd',
  court: 'ct', place: 'pl', terrace: 'ter', circle: 'cir', parkway: 'pkwy', highway: 'hwy',
  north: 'n', south: 's', east: 'e', west: 'w',
};
// Unit markers are dropped so "Apt 4", "#4" and "Unit 4" all read as "4".
const UNIT_WORDS = new Set(['apt', 'apartment', 'suite', 'ste', 'unit', '#']);

// Street line + 5-digit ZIP, with spelling variants collapsed ("123 Main Street"
// and "123 main st." match). Needs a house number to count, so a vague line
// like "PO Box" alone can't lump unrelated people together.
export function addrKey(address, zip) {
  const z = String(zip || '').replace(/\D/g, '').slice(0, 5);
  const words = String(address || '').toLowerCase().replace(/#/g, ' # ').replace(/[^a-z0-9# ]/g, ' ').split(/\s+/).filter((w) => w && !UNIT_WORDS.has(w))
    .map((w) => STREET_WORDS[w] || w);
  const line = words.join('');
  if (z.length < 5 || !/\d/.test(line) || line.length < 4) return '';
  return `${line}|${z}`;
}

// Keys live on the orders table so the check is a single indexed lookup. Rows
// written before this existed (and every new order, which the insert doesn't
// key) are filled in lazily right before each check.
let schemaReady = false;
async function ensureKeys(env) {
  if (!schemaReady) {
    for (const col of ['email_key TEXT', 'phone_key TEXT', 'addr_key TEXT']) {
      try { await env.DB.prepare(`ALTER TABLE orders ADD COLUMN ${col}`).run(); } catch {}
    }
    for (const col of ['email_key', 'phone_key', 'addr_key']) {
      try { await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_${col} ON orders(${col})`).run(); } catch {}
    }
    schemaReady = true;
  }
  for (let pass = 0; pass < 10; pass++) {
    const { results } = await env.DB.prepare(
      'SELECT id, customer_email, customer_phone, address, zip FROM orders WHERE email_key IS NULL LIMIT 200'
    ).all();
    if (!results || results.length === 0) return;
    await env.DB.batch(results.map((r) => env.DB.prepare(
      'UPDATE orders SET email_key = ?, phone_key = ?, addr_key = ? WHERE id = ?'
    ).bind(emailKey(r.customer_email), phoneKey(r.customer_phone), addrKey(r.address, r.zip), r.id)));
    if (results.length < 200) return;
  }
}

// who: an email string, or { email, phone, address, zip }. Fails toward
// "returning" only on a real match; with no database it answers "new".
export async function isNewCustomer(env, who) {
  if (!env.DB || !who) return true;
  const c = typeof who === 'string' ? { email: who } : who;
  const keys = [
    ['email_key', emailKey(c.email)],
    ['phone_key', phoneKey(c.phone)],
    ['addr_key', addrKey(c.address, c.zip)],
  ].filter(([, v]) => v);
  if (keys.length === 0) return true;

  await ensureKeys(env);
  const where = keys.map(([col]) => `${col} = ?`).join(' OR ');
  const row = await env.DB.prepare(
    `SELECT 1 AS hit FROM orders WHERE (${where}) AND COALESCE(status, '') NOT IN (${NOT_AN_ORDER.map(() => '?').join(',')}) LIMIT 1`
  ).bind(...keys.map(([, v]) => v), ...NOT_AN_ORDER).first();
  return !row;
}
