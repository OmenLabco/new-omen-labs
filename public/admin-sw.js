// Service worker for the admin home-screen app (scope /admin/). Its only job is
// order alerts: show the push as a notification, tell any open admin window to
// play the cha-ching, and open the orders page when the alert is tapped.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'Omen Labs', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'Omen Labs', {
      body: d.body || '',
      icon: '/admin-192.png?v=2',
      badge: '/admin-192.png?v=2',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      data: { url: d.url || '/admin/orders' },
    });
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) w.postMessage({ type: 'omen-push', sound: d.sound !== false, title: d.title, body: d.body });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/admin/orders';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).pathname.startsWith('/admin')) { await w.focus(); w.navigate?.(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});
