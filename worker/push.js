// Web Push to the admin home-screen app (iPhone "Omen Admin", iOS 16.4+, and
// any desktop browser). Standard Web Push: VAPID (RFC 8292) + aes128gcm payload
// encryption (RFC 8291), all with WebCrypto, no dependencies.
//
// The VAPID key pair is generated on first use and kept in D1, so there is no
// secret to paste into Cloudflare. Subscriptions are stored per device; dead
// ones (404/410 from the push service) are removed automatically.
//
// Sound: Apple doesn't let web apps pick a notification sound, so a push plays
// the iPhone's standard alert. The service worker also messages any open admin
// window, which plays the custom cha-ching (public/sounds/cha-ching.wav).
import { verifyAdminSession } from './security.js';

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const bearer = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
const enc = (s) => new TextEncoder().encode(s);
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

// Only real browser push services; never let a stored "endpoint" make the
// worker call an arbitrary URL.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
const okEndpoint = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(x.hostname)); } catch { return false; } };

let ready = false;
async function ensureSchema(env) {
  if (ready) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS push_config (id INTEGER PRIMARY KEY, priv_jwk TEXT, pub_raw TEXT)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, role TEXT, label TEXT, created_at INTEGER)').run();
  ready = true;
}

async function vapid(env) {
  await ensureSchema(env);
  let row = await env.DB.prepare('SELECT priv_jwk, pub_raw FROM push_config WHERE id = 1').first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const priv = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey));
    const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
    await env.DB.prepare('INSERT OR IGNORE INTO push_config (id, priv_jwk, pub_raw) VALUES (1, ?, ?)').bind(priv, pub).run();
    row = await env.DB.prepare('SELECT priv_jwk, pub_raw FROM push_config WHERE id = 1').first();
  }
  const key = await crypto.subtle.importKey('jwk', JSON.parse(row.priv_jwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return { key, pub: row.pub_raw };
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

// RFC 8291 aes128gcm, single record.
export async function encryptPayload(text, p256dh, auth) {
  const uaPub = unb64u(p256dh);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(unb64u(auth), shared, concat(enc('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

async function sendOne(env, v, sub, payload) {
  const aud = new URL(sub.endpoint).origin;
  const head = b64u(enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:support@omenlabs.co' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc(`${head}.${body}`));
  const jwt = `${head}.${body}.${b64u(sig)}`;
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${v.pub}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: await encryptPayload(JSON.stringify(payload), sub.p256dh, sub.auth),
  });
  if (res.status === 404 || res.status === 410) {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(sub.endpoint).run();
  }
  return res.status;
}

// Fire-and-forget from order code: never let a push problem affect an order.
export async function notifyAdmins(env, { title, body, url = '/admin/orders', tag, sound = true, roles = ['admin', 'staff'] }) {
  if (!env.DB) return;
  try {
    await ensureSchema(env);
    const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth, role FROM push_subscriptions').all();
    const subs = (results || []).filter((s) => roles.includes(s.role) && okEndpoint(s.endpoint));
    if (!subs.length) return;
    const v = await vapid(env);
    await Promise.all(subs.map((s) => sendOne(env, v, s, { title, body, url, tag, sound }).catch(() => 0)));
  } catch {}
}

// GET /api/admin/push/key
export async function pushKey(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (!env.DB) return json({ error: 'Notifications need the database.' }, 500);
  return json({ publicKey: (await vapid(env)).pub });
}

// POST /api/admin/push/subscribe {subscription, label}
export async function pushSubscribe(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (!env.DB) return json({ error: 'Notifications need the database.' }, 500);
  const b = await request.json().catch(() => ({}));
  const s = b.subscription || {};
  if (!okEndpoint(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) return json({ error: 'This browser sent an unusable subscription. Try turning alerts off and on again.' }, 400);
  await ensureSchema(env);
  await env.DB.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth, role, label, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, role = excluded.role, label = excluded.label')
    .bind(s.endpoint, String(s.keys.p256dh).slice(0, 200), String(s.keys.auth).slice(0, 100), role, String(b.label || '').slice(0, 60), Date.now()).run();
  return json({ ok: true });
}

// POST /api/admin/push/unsubscribe {endpoint}
export async function pushUnsubscribe(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (!env.DB) return json({ ok: true });
  const b = await request.json().catch(() => ({}));
  await ensureSchema(env);
  await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(String(b.endpoint || '')).run();
  return json({ ok: true });
}

// POST /api/admin/push/test — sends to this device only.
export async function pushTest(request, env) {
  const role = await verifyAdminSession(env, bearer(request));
  if (!role) return json({ error: 'Unauthorized' }, 401);
  if (!env.DB) return json({ error: 'Notifications need the database.' }, 500);
  const b = await request.json().catch(() => ({}));
  await ensureSchema(env);
  const sub = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?').bind(String(b.endpoint || '')).first();
  if (!sub || !okEndpoint(sub.endpoint)) return json({ error: 'Alerts aren’t on for this device yet.' }, 400);
  const status = await sendOne(env, await vapid(env), sub, { title: 'Cha-ching! Test alert', body: 'Order alerts are working on this device.', url: '/admin/orders', tag: 'test', sound: true });
  return status >= 200 && status < 300 ? json({ ok: true }) : json({ error: `The push service refused it (${status}). Turn alerts off and on again.` }, 502);
}
