import { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { adminPushKey, adminPushSubscribe, adminPushUnsubscribe, adminPushTest } from '@/lib/adminApi';

// Order alerts for the admin home-screen app. On iPhone, web push only works
// from the app added to the Home Screen (iOS 16.4+), and permission must come
// from a tap. Apple doesn't allow custom sounds on web notifications, so the
// lock-screen alert uses the standard iPhone sound; while this page is open the
// service worker pings it and it plays the cha-ching itself.
const SOUND = '/sounds/cha-ching.wav';
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const deviceLabel = () => (isIOS() ? 'iPhone app' : /Android/.test(navigator.userAgent) ? 'Android' : 'Desktop');
const keyBytes = (b64) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

export default function PushAlerts() {
  const [reg, setReg] = useState(null);
  const [sub, setSub] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const audio = useRef(null);

  const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  // Register the worker, find this device's subscription, and play the
  // cha-ching whenever an alert arrives while the app is open.
  useEffect(() => {
    audio.current = new Audio(SOUND);
    audio.current.preload = 'auto';
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin/' })
      .then(async (r) => { setReg(r); setSub(await r.pushManager?.getSubscription?.() || null); })
      .catch(() => {});
    const onMsg = (e) => { if (e.data?.type === 'omen-push' && e.data.sound) play(); };
    navigator.serviceWorker.addEventListener('message', onMsg);
    // iOS only lets a page play sound after a tap; prime it on the first one.
    const unlock = () => {
      const a = audio.current; if (!a) return;
      a.muted = true; a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => { navigator.serviceWorker.removeEventListener('message', onMsg); window.removeEventListener('pointerdown', unlock); };
  }, []);

  const play = () => { const a = audio.current; if (!a) return; try { a.currentTime = 0; a.play().catch(() => {}); } catch {} };

  const turnOn = async () => {
    setMsg('');
    if (!supported) {
      setMsg(isIOS() && !isStandalone()
        ? 'On iPhone, open Omen Admin from your Home Screen (not Safari) and tap this again.'
        : 'This browser can’t receive push alerts. On iPhone you need iOS 16.4 or newer and the Home Screen app.');
      return;
    }
    setBusy('on');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setMsg('Notifications are blocked. Allow them in iPhone Settings → Notifications → Omen Admin, then try again.'); return; }
      const r = reg || await navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin/' });
      await navigator.serviceWorker.ready;
      const { publicKey } = await adminPushKey();
      const s = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      await adminPushSubscribe(s.toJSON(), deviceLabel());
      setSub(s);
      await adminPushTest(s.endpoint);
      setMsg('Alerts are on. A test alert is on its way.');
    } catch (e) {
      setMsg(e.message || 'Couldn’t turn alerts on. Try again.');
    } finally { setBusy(''); }
  };

  const test = async () => {
    setBusy('test'); setMsg('');
    try { await adminPushTest(sub.endpoint); setMsg('Test sent. Lock your phone to see it.'); }
    catch (e) { setMsg(e.message); } finally { setBusy(''); }
  };

  const turnOff = async () => {
    setBusy('off'); setMsg('');
    try { await adminPushUnsubscribe(sub.endpoint); await sub.unsubscribe(); setSub(null); setMsg('Alerts are off for this device.'); }
    catch (e) { setMsg(e.message); } finally { setBusy(''); }
  };

  return (
    <div className="relative">
      <Button variant={sub ? 'default' : 'outline'} onClick={() => setOpen((o) => !o)} className="gap-2 h-9" title="Order alerts on this device">
        {sub ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        {sub ? 'Alerts on' : 'Alerts'}
      </Button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-[290px] rounded-2xl border border-border bg-card p-4 shadow-xl">
          <p className="text-sm font-semibold">Order alerts</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Get a notification on this device for new and paid orders. The cha-ching plays while this app is open; on the lock screen your phone uses its normal alert sound.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {sub ? (
              <>
                <Button onClick={test} disabled={!!busy} className="h-9">{busy === 'test' ? 'Sending…' : 'Send a test alert'}</Button>
                <Button variant="outline" onClick={turnOff} disabled={!!busy} className="h-9">{busy === 'off' ? 'Turning off…' : 'Turn off on this device'}</Button>
              </>
            ) : (
              <Button onClick={turnOn} disabled={!!busy} className="h-9">{busy === 'on' ? 'Turning on…' : 'Turn on alerts'}</Button>
            )}
            <Button variant="ghost" onClick={play} className="h-9 gap-2 text-muted-foreground"><Volume2 className="h-4 w-4" /> Preview the cha-ching</Button>
          </div>
          {msg && <p className="mt-3 text-xs leading-relaxed text-foreground">{msg}</p>}
        </div>
      )}
    </div>
  );
}
