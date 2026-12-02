// Honeypots + IP bans.
//
// Real visitors never touch any of the bait below, so whatever does is a bot or
// someone probing the site:
//   1. Decoy paths: WordPress/PHP admin pages, .env, .git, backups, and a fake
//      "internal export" API that robots.txt tells crawlers not to visit.
//      Hitting one bans the IP (7 days) and returns a plain 404.
//   2. Canary key: a fake API key sits in an HTML comment in the page source.
//      Nothing legitimate ever sends it, so any request carrying it is someone
//      scraping secrets: ban + email the owner straight away.
//   3. Form field: every public form has a hidden input people can't see. If
//      it comes back filled, a bot filled the form. The submission is quietly
//      dropped (the bot sees "success") and logged, but not banned, in case a
//      browser autofill ever fills it for a real person.
//
// Bans are by Cloudflare's client IP, cached per isolate for a minute so the
// check costs one D1 read per minute, not per request. IPs listed in the
// HONEYPOT_ALLOW_IPS var (comma-separated) are never banned, e.g. the owner's
// own address while running the security audit.
import { clientIp, verifyAdminSession } from './security.js';
import { sendEmail, esc } from './email.js';

const OWNER_ALERT_EMAIL = 'JacobBurlachenko@gmail.com';
export const BAN_DAYS = 7;
export const CANARY_KEY = 'omk_live_4d1f9b7ec2a84f06b35e9d1a7c60f2b8';
export const HP_FIELD = 'omn_hpt';

const DECOYS = [
  /^\/wp-(admin|login|content|includes|config)/i,
  /^\/xmlrpc\.php/i,
  /^\/(phpmyadmin|pma|myadmin|adminer)(\/|\.php|$)/i,
  /^\/(administrator|admin\.php|admin\/config\.php)/i,
  /^\/\.env(\.|$|\/)/i,
  /^\/\.git(\/|$)/i,
  /^\/\.aws\//i,
  /^\/\.ssh\//i,
  /^\/(config|configuration)\.(php|json|yml|yaml)$/i,
  /^\/[^/]*\.(sql|bak|old|backup)$/i,
  /^\/(backup|db|database|dump)\.(zip|tar|gz|tgz|sql)$/i,
  /^\/server-status$/i,
  /^\/cgi-bin\//i,
  /^\/vendor\/phpunit\//i,
  /^\/api\/v1\/internal\/export/i, // listed under Disallow in robots.txt
];
export const isDecoyPath = (pathname) => DECOYS.some((re) => re.test(pathname));

// No assets.run_worker_first: setting it makes Cloudflare send every other
// unmatched path (including /api/*) to the SPA fallback. Scanners don't send
// browser navigation headers, so their requests for these paths already reach
// the worker; a person typing /wp-admin in a browser just gets the site.

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS security_events (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, ip TEXT, country TEXT, at INTEGER)').run();
  try { await env.DB.prepare('ALTER TABLE security_events ADD COLUMN detail TEXT').run(); } catch {}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS banned_ips (ip TEXT PRIMARY KEY, reason TEXT, country TEXT, banned_at INTEGER, until INTEGER, hits INTEGER DEFAULT 0)').run();
  schemaReady = true;
}

// Networks where one IP is shared by many unrelated people: iCloud Private
// Relay (egress via Cloudflare, Akamai and Fastly), Cloudflare WARP, and the big
// US mobile carriers (carrier-grade NAT). A scanner using one of these must not
// get the address banned, or real shoppers behind it are locked out for days.
// Their hits are still logged; they're just never banned, and an existing ban
// on such an address is ignored for visitors coming from these networks.
// Matched on Cloudflare's ASN for the request (request.cf.asn).
const SHARED_ASNS = new Set([
  13335, 209242,       // Cloudflare (Private Relay egress, WARP)
  36183, 20940, 16625, // Akamai (36183 = Akamai Private Relay)
  54113,               // Fastly (Private Relay egress)
  21928,               // T-Mobile USA
  22394, 6167,         // Verizon Wireless
  20057, 7018,         // AT&T Mobility / AT&T
]);
export const sharedNetwork = (request) => SHARED_ASNS.has(Number(request.cf?.asn));

const allowList = (env) => new Set(String(env.HONEYPOT_ALLOW_IPS || '').split(',').map((s) => s.trim()).filter(Boolean));

let cache = { at: 0, set: new Set() };
async function bannedSet(env) {
  if (Date.now() - cache.at < 60_000) return cache.set;
  try {
    await ensureSchema(env);
    const { results } = await env.DB.prepare('SELECT ip FROM banned_ips WHERE until > ?').bind(Date.now()).all();
    cache = { at: Date.now(), set: new Set((results || []).map((r) => r.ip)) };
  } catch { cache = { at: Date.now(), set: cache.set }; }
  return cache.set;
}

export async function isBanned(request, env) {
  if (!env.DB) return false;
  const ip = clientIp(request);
  if (ip === 'unknown' || allowList(env).has(ip) || sharedNetwork(request)) return false;
  return (await bannedSet(env)).has(ip);
}

export async function logEvent(request, env, kind, detail = '') {
  if (!env.DB) return;
  try {
    await ensureSchema(env);
    await env.DB.prepare('INSERT INTO security_events (kind, ip, country, at, detail) VALUES (?,?,?,?,?)')
      .bind(kind, clientIp(request), request.cf?.country || null, Date.now(), String(detail).slice(0, 300)).run();
  } catch {}
}

export async function banIp(request, env, reason) {
  const ip = clientIp(request);
  if (!env.DB || ip === 'unknown' || allowList(env).has(ip) || sharedNetwork(request)) return false;
  try {
    await ensureSchema(env);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO banned_ips (ip, reason, country, banned_at, until, hits) VALUES (?,?,?,?,?,1) ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, until = excluded.until, hits = banned_ips.hits + 1'
    ).bind(ip, String(reason).slice(0, 200), request.cf?.country || null, now, now + BAN_DAYS * 86_400_000).run();
    cache.set.add(ip); // takes effect in this isolate immediately
    return true;
  } catch { return false; }
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });

// Runs first on every request. Returns a Response to short-circuit, or null.
export async function honeypotGate(request, env, pathname) {
  if (await isBanned(request, env)) {
    return new Response('Access denied.', { status: 403, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
  }
  if (isDecoyPath(pathname)) {
    await logEvent(request, env, 'decoy_path', `${request.method} ${pathname}${sharedNetwork(request) ? ` (shared network ${request.cf?.asOrganization || request.cf?.asn}, not banned)` : ''}`);
    await banIp(request, env, `Requested decoy ${pathname}`);
    return notFound();
  }
  const auth = request.headers.get('Authorization') || '';
  const url = new URL(request.url);
  if (auth.includes(CANARY_KEY) || request.headers.get('X-API-Key') === CANARY_KEY || url.search.includes(CANARY_KEY)) {
    await logEvent(request, env, 'canary_key', `${request.method} ${pathname}`);
    await banIp(request, env, 'Used the planted fake API key');
    try {
      await sendEmail(env, {
        to: OWNER_ALERT_EMAIL,
        subject: 'Security: someone used the planted fake API key',
        html: `<p>A request used the fake API key planted in the site's page source, so someone is scraping the site for secrets.</p>
<p>IP <b>${esc(clientIp(request))}</b> (${esc(request.cf?.country || '?')}) was banned for ${BAN_DAYS} days.<br>Request: ${esc(request.method)} ${esc(pathname)}</p>
<p>No real key was exposed. Review it in Admin → Security.</p>`,
      });
    } catch {}
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  return null;
}

// For form handlers: true when the hidden field came back filled (a bot).
export function filledHoneypot(body) {
  return !!(body && typeof body === 'object' && String(body[HP_FIELD] || '').trim());
}
export async function recordFormBot(request, env, form) {
  await logEvent(request, env, 'form_honeypot', form);
}

// ---- Admin (owner only) ----
const jsonRes = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const bearer = (request) => (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
function ownerOnly(role) {
  if (!role) return jsonRes({ error: 'Unauthorized' }, 401);
  if (role !== 'admin') return jsonRes({ error: 'Only the owner account can see security events.' }, 403);
  return null;
}
// GET /api/admin/security
export async function adminSecurity(request, env) {
  const denied = ownerOnly(await verifyAdminSession(env, bearer(request)));
  if (denied) return denied;
  if (!env.DB) return jsonRes({ events: [], bans: [], week: {} });
  return jsonRes(await securityOverview(env));
}
// POST /api/admin/security/unban {ip}
export async function adminUnban(request, env) {
  const denied = ownerOnly(await verifyAdminSession(env, bearer(request)));
  if (denied) return denied;
  const b = await request.json().catch(() => ({}));
  if (!b.ip) return jsonRes({ error: 'Which IP should be unbanned?' }, 400);
  await unbanIp(env, b.ip);
  return jsonRes({ ok: true });
}

export async function securityOverview(env) {
  await ensureSchema(env);
  const now = Date.now();
  const [ev, bans, counts] = await Promise.all([
    env.DB.prepare('SELECT kind, ip, country, at, detail FROM security_events ORDER BY at DESC LIMIT 150').all(),
    env.DB.prepare('SELECT ip, reason, country, banned_at, until, hits FROM banned_ips WHERE until > ? ORDER BY banned_at DESC LIMIT 300').bind(now).all(),
    env.DB.prepare('SELECT kind, COUNT(*) AS n FROM security_events WHERE at > ? GROUP BY kind').bind(now - 7 * 86_400_000).all(),
  ]);
  return { events: ev.results || [], bans: bans.results || [], week: Object.fromEntries((counts.results || []).map((r) => [r.kind, Number(r.n)])) };
}
export async function unbanIp(env, ip) {
  await ensureSchema(env);
  await env.DB.prepare('DELETE FROM banned_ips WHERE ip = ?').bind(String(ip).slice(0, 64)).run();
  cache.set.delete(String(ip));
}
