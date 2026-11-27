// GET /api/admin/emails — every email address the store has ever collected,
// merged from orders, customer accounts and newsletter sign-ups, with order
// counts and unsubscribe status. Owner only: it's the whole customer list.
import { verifyAdminSession } from './security.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const bearer = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

// Orders that never turned into money don't make someone a customer.
const UNPAID = new Set(['awaiting_payment', 'cancelled', 'canceled', 'refunded', 'failed']);

const iso = (v) => {
  if (v == null || v === '') return null;
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export async function emailList(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (role !== 'admin') return json({ error: 'Only the owner account can do this.' }, 403);
  if (!env.DB) return json({ people: [] });

  // Tables created lazily elsewhere may not exist yet on a fresh database.
  const pull = async (sql) => { try { return (await env.DB.prepare(sql).all()).results || []; } catch { return []; } };
  const [orders, accounts, subs, unsubs] = await Promise.all([
    pull('SELECT customer_email AS email, customer_name AS name, status, total, created_date FROM orders'),
    pull('SELECT email, name, created_date FROM customers'),
    pull('SELECT email, source, created_at FROM subscribers'),
    pull('SELECT email, created_at FROM email_suppressions'),
  ]);

  const people = new Map();
  const get = (raw) => {
    const email = String(raw || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return null;
    if (!people.has(email)) {
      people.set(email, { email, name: '', account: false, subscriber: false, orders: 0, unpaid_orders: 0, spent: 0, first_seen: null, last_order: null, unsubscribed: false });
    }
    return people.get(email);
  };
  const seen = (p, when) => { if (when && (!p.first_seen || when < p.first_seen)) p.first_seen = when; };

  for (const o of orders) {
    const p = get(o.email); if (!p) continue;
    const when = iso(o.created_date);
    seen(p, when);
    if (!p.name && o.name) p.name = o.name;
    if (UNPAID.has(String(o.status || '').toLowerCase())) { p.unpaid_orders++; continue; }
    p.orders++;
    p.spent += Number(o.total) || 0;
    if (when && (!p.last_order || when > p.last_order)) p.last_order = when;
  }
  for (const a of accounts) {
    const p = get(a.email); if (!p) continue;
    p.account = true;
    if (a.name) p.name = a.name;
    seen(p, iso(a.created_date));
  }
  for (const s of subs) {
    const p = get(s.email); if (!p) continue;
    p.subscriber = true;
    seen(p, iso(s.created_at));
  }
  for (const u of unsubs) {
    const p = get(u.email); if (!p) continue;
    p.unsubscribed = true;
  }

  const list = [...people.values()]
    .map((p) => ({ ...p, spent: Math.round(p.spent * 100) / 100 }))
    .sort((a, b) => (b.first_seen || '').localeCompare(a.first_seen || ''));
  return json({
    people: list,
    totals: {
      all: list.length,
      ordered: list.filter((p) => p.orders > 0).length,
      accounts: list.filter((p) => p.account).length,
      subscribers: list.filter((p) => p.subscriber).length,
      unsubscribed: list.filter((p) => p.unsubscribed).length,
    },
  });
}
