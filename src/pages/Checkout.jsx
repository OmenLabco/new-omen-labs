import { useState, useEffect, useRef } from 'react';
import { Link, useOutletContext, useNavigate } from 'react-router-dom';
import { ArrowLeft, Package, Loader2, Check, Bitcoin, Receipt, Truck, Zap, Store, ShieldCheck, Copy, X, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cart } from '@/lib/cart';
import { adminAuth } from '@/lib/adminApi';
import { validateAffiliateCode } from '@/lib/affiliateApi';
import { customerAuth, customerMe } from '@/lib/customerApi';
import { FREE_SHIP_THRESHOLD } from '@/lib/shipping';
import { PRODUCTS, PAYPAL_OK_SKUS } from '@/data/products';
import { computeBundleDiscount } from '@/data/bundles';
import { computeBlackFriday } from '@/data/blackFriday';

// SKU → base unit price, so the checkout summary can mirror the server's
// authoritative bundle-discount math (one source of truth for the value).
const SKU_PRICE = {};
for (const p of PRODUCTS) for (const v of (p.variants || [])) {
  if (v.price != null) SKU_PRICE[`${p.id}_${v.dose}`] = v.price;
}

const STATE_ABBR = { alabama:'AL',alaska:'AK',arizona:'AZ',arkansas:'AR',california:'CA',colorado:'CO',connecticut:'CT',delaware:'DE','district of columbia':'DC',florida:'FL',georgia:'GA',hawaii:'HI',idaho:'ID',illinois:'IL',indiana:'IN',iowa:'IA',kansas:'KS',kentucky:'KY',louisiana:'LA',maine:'ME',maryland:'MD',massachusetts:'MA',michigan:'MI',minnesota:'MN',mississippi:'MS',missouri:'MO',montana:'MT',nebraska:'NE',nevada:'NV','new hampshire':'NH','new jersey':'NJ','new mexico':'NM','new york':'NY','north carolina':'NC','north dakota':'ND',ohio:'OH',oklahoma:'OK',oregon:'OR',pennsylvania:'PA','rhode island':'RI','south carolina':'SC','south dakota':'SD',tennessee:'TN',texas:'TX',utah:'UT',vermont:'VT',virginia:'VA',washington:'WA','west virginia':'WV',wisconsin:'WI',wyoming:'WY' };
const stateAbbr = (s) => STATE_ABBR[(s || '').toLowerCase()] || s || '';

const CRYPTO_DISCOUNT_RATE = 0.10;
const SHIPPING_OPTIONS = [
  { id: 'ground', title: '3–5 Day Ground', desc: 'Standard shipping', price: 9.99 },
  { id: 'first', title: '2-Day First Class', desc: 'Faster delivery', price: 14.99 },
  { id: 'pickup', title: 'Local Pickup (Spokane, WA)', desc: 'Free — pick up locally', price: 0 },
];

// Brand look for each payment method (colored tile + selected-state accent).
const PAY_META = {
  zelle:   { glyph: 'Z', tile: 'bg-gradient-to-br from-fuchsia-500 to-violet-700', sel: 'border-violet-400 bg-violet-500/[0.06] ring-1 ring-violet-400/40' },
  cashapp: { glyph: '$', tile: 'bg-[#00D54B]',                                      sel: 'border-emerald-400 bg-emerald-500/[0.06] ring-1 ring-emerald-400/40' },
  crypto:  { Icon: Bitcoin, tile: 'bg-gradient-to-br from-amber-400 to-orange-600', sel: 'border-amber-400 bg-amber-500/[0.06] ring-1 ring-amber-400/40' },
  manual:  { Icon: Receipt, tile: 'bg-gradient-to-br from-slate-400 to-slate-600',  sel: 'border-primary bg-primary/[0.05] ring-1 ring-primary/40' },
  paypal:  { glyph: 'P', tile: 'bg-gradient-to-br from-sky-500 to-indigo-700',      sel: 'border-sky-400 bg-sky-500/[0.06] ring-1 ring-sky-400/40' },
  square:  { Icon: CreditCard, tile: 'bg-gradient-to-br from-slate-700 to-black',   sel: 'border-foreground bg-foreground/[0.06] ring-1 ring-foreground/30' },
};
const SHIP_META = { ground: Truck, first: Zap, pickup: Store };

// Compact 6-column grid. m = columns on phones, span = columns on sm+ screens.
// Country is US-only and defaults in form state, so it isn't asked.
const SHIPPING_FIELDS = [
  { name: 'name', label: 'Full name', required: true, m: 6, span: 3, ac: 'shipping name' },
  { name: 'email', label: 'Email', required: true, m: 6, span: 3, type: 'email', ac: 'email' },
  { name: 'company', label: 'Research or Institution Use', placeholder: 'Select one', required: true, m: 6, span: 3, options: ['Research use', 'Institution use'] },
  { name: 'phone', label: 'Phone (optional)', m: 6, span: 3, type: 'tel', ac: 'shipping tel' },
  { name: 'address', label: 'Address', required: true, m: 4, span: 4, ac: 'shipping address-line1' },
  { name: 'address2', label: 'Apt / Suite', m: 2, span: 2, ac: 'shipping address-line2' },
  { name: 'city', label: 'City', required: true, m: 6, span: 2, ac: 'shipping address-level2' },
  { name: 'state', label: 'State', m: 3, span: 2, ac: 'shipping address-level1' },
  { name: 'zip', label: 'ZIP', required: true, m: 3, span: 2, ac: 'shipping postal-code', inputMode: 'numeric' },
];
// What the Pay button checks, in page order, with the words shown to the buyer.
const REQUIRED_SHIPPING = [
  ['name', 'your full name'], ['email', 'your email'], ['company', 'research or institution use'],
  ['address', 'your street address'], ['city', 'your city'], ['zip', 'your ZIP code'],
];

const BILLING_FIELDS = [
  { name: 'name', label: 'Full name', required: true, m: 6, span: 6 },
  { name: 'address', label: 'Address', required: true, m: 4, span: 4 },
  { name: 'address2', label: 'Apt / Suite', m: 2, span: 2 },
  { name: 'city', label: 'City', required: true, m: 6, span: 2 },
  { name: 'state', label: 'State', m: 3, span: 2 },
  { name: 'zip', label: 'ZIP', required: true, m: 3, span: 2 },
];
// Card / Apple Pay / Google Pay is the only checkout for now. Flip to true to
// bring back the Cash App / Zelle / crypto / PayPal / invoice picker.
const SHOW_PAYMENT_PICKER = false;

// Literal class names so Tailwind keeps them.
const MSPAN = { 2: 'col-span-2', 3: 'col-span-3', 4: 'col-span-4', 6: 'col-span-6' };
const SPAN = { 2: 'sm:col-span-2', 3: 'sm:col-span-3', 4: 'sm:col-span-4', 6: 'sm:col-span-6' };
const colClass = (f) => `${MSPAN[f.m || 6]} ${SPAN[f.span || 6]}`;
const inputClass =
  'w-full h-10 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30';
const labelClass = 'block font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-1';
// Zelle recipient shown to customers (keep in sync with worker/order.js ZELLE_HANDLE)
const ZELLE_HANDLE = '“omenlabs” — Zelle to (509) 842-7930';
// Cash App $cashtag shown to customers (keep in sync with worker/order.js CASHAPP_HANDLE)
const CASHAPP_HANDLE = '$omenlabs';
const ZELLE_PHONE = '(509) 842-7930'; // copyable Zelle recipient

// PayPal Smart Buttons — loads the SDK and renders the pay buttons. Amounts and
// eligibility are enforced server-side (/api/paypal/create + /capture).
function PayPalButtonsBox({ clientId, getPayload, onSuccess, onError }) {
  const ref = useRef(null);
  const payloadRef = useRef(getPayload);
  payloadRef.current = getPayload;
  useEffect(() => {
    let cancelled = false;
    const loadSdk = () => new Promise((resolve, reject) => {
      if (window.paypal) return resolve();
      let s = document.getElementById('paypal-sdk');
      if (s) { s.addEventListener('load', () => resolve()); s.addEventListener('error', reject); return; }
      s = document.createElement('script');
      s.id = 'paypal-sdk';
      s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture`;
      s.onload = () => resolve();
      s.onerror = reject;
      document.body.appendChild(s);
    });
    loadSdk().then(() => {
      if (cancelled || !window.paypal || !ref.current) return;
      ref.current.innerHTML = '';
      window.paypal.Buttons({
        style: { layout: 'vertical', color: 'blue', shape: 'pill', label: 'paypal' },
        createOrder: async () => {
          const p = payloadRef.current();
          const r = await fetch('/api/paypal/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: p.items, shipping_method: p.shipping_method }) });
          const d = await r.json();
          if (!d.id) throw new Error(d.error || 'PayPal error');
          return d.id;
        },
        onApprove: async (data) => {
          const p = payloadRef.current();
          const r = await fetch('/api/paypal/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderID: data.orderID, ...p }) });
          const d = await r.json();
          if (d.ok) onSuccess(d.order_number); else onError?.(d.error || 'Payment could not be completed.');
        },
        onError: (err) => onError?.(String(err?.message || 'PayPal error')),
      }).render(ref.current).catch(() => {});
    }).catch(() => onError?.('Could not load PayPal.'));
    return () => { cancelled = true; };
  }, [clientId]);
  return <div ref={ref} />;
}

// Square Web Payments SDK — card fields + Apple Pay + Google Pay rendered on our
// own page (iframes hosted by Square, so card numbers never touch our servers).
// The browser only produces a one-time token; /api/square/pay re-prices the
// order, charges the token, and records the order.
const SQ_CARD_STYLE = {
  '.input-container': { borderColor: '#E4E4E7', borderRadius: '12px', borderWidth: '1px' },
  '.input-container.is-focus': { borderColor: '#2B6CFF' },
  '.input-container.is-error': { borderColor: '#DC2626' },
  input: { color: '#0A0A0B', fontSize: '15px' },
  'input::placeholder': { color: '#8A8C94' },
  '.message-text': { color: '#65676F' },
  '.message-text.is-error': { color: '#DC2626' },
  '.message-icon.is-error': { color: '#DC2626' },
};

function loadSquareSdk(env) {
  const src = env === 'production' ? 'https://web.squarecdn.com/v1/square.js' : 'https://sandbox.web.squarecdn.com/v1/square.js';
  return new Promise((resolve, reject) => {
    if (window.Square) return resolve();
    let s = document.getElementById('square-sdk');
    if (s) { s.addEventListener('load', () => resolve()); s.addEventListener('error', reject); return; }
    s = document.createElement('script');
    s.id = 'square-sdk';
    s.src = src;
    s.onload = () => resolve();
    s.onerror = reject;
    document.body.appendChild(s);
  });
}

function SquarePayBox({ cfg, amount, checkReady, getPayload, onSuccess, onFallback }) {
  const cardRef = useRef(null);
  const appleRef = useRef(null);
  const googleRef = useRef(null);
  const reqRef = useRef(null);
  const payloadRef = useRef(getPayload);
  payloadRef.current = getPayload;
  const amountRef = useRef(amount);
  amountRef.current = amount;
  const [loaded, setLoaded] = useState(false);
  const [wallets, setWallets] = useState({ apple: false, google: false });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Set when the on-page card form can't load (blocker, network, insecure
  // context) — card checkout is the only option, so offer Square's hosted page.
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let card, gpay, apay;
    (async () => {
      try {
        await loadSquareSdk(cfg.env);
        if (cancelled || !window.Square) return;
        const payments = window.Square.payments(cfg.applicationId, cfg.locationId);
        card = await payments.card({ style: SQ_CARD_STYLE });
        if (cancelled) { card.destroy(); return; }
        await card.attach('#omen-sq-card');
        cardRef.current = card;
        const req = payments.paymentRequest({
          countryCode: 'US', currencyCode: 'USD',
          total: { amount: Number(amountRef.current).toFixed(2), label: 'Omen Labs' },
        });
        reqRef.current = req;
        const found = { apple: false, google: false };
        // Each wallet throws when the browser/device can't use it — that just hides it.
        try { apay = await payments.applePay(req); appleRef.current = apay; found.apple = true; } catch {}
        try {
          gpay = await payments.googlePay(req);
          await gpay.attach('#omen-sq-gpay', { buttonColor: 'black', buttonSizeMode: 'fill', buttonType: 'long' });
          googleRef.current = gpay; found.google = true;
        } catch {}
        if (!cancelled) { setWallets(found); setLoaded(true); }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      try { card?.destroy(); } catch {}
      try { gpay?.destroy(); } catch {}
      try { apay?.destroy?.(); } catch {}
    };
  }, [cfg.applicationId, cfg.locationId, cfg.env]);

  // Wallet sheets must show the same total we will charge.
  useEffect(() => {
    try { reqRef.current?.update({ total: { amount: Number(amount).toFixed(2), label: 'Omen Labs' } }); } catch {}
  }, [amount]);

  const pay = async (method) => {
    if (!method || busy) return;
    const missing = checkReady ? checkReady() : [];
    if (missing.length) {
      const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
      setMsg(`Still needed: ${list}. We’ve highlighted it above.`);
      return;
    }
    setMsg('');
    setBusy(true);
    try {
      const tok = await method.tokenize();
      if (tok.status !== 'OK') {
        // Card-field problems are shown inline by Square; wallet cancels are silent.
        if (tok.status === 'Cancel' || tok.status === 'Abort') { setBusy(false); return; }
        throw new Error(tok.errors?.[0]?.message || 'Please check your card details and try again.');
      }
      const r = await fetch('/api/square/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payloadRef.current(), source_id: tok.token, expected_total: Number(amountRef.current.toFixed(2)) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || 'Your payment could not be completed. You were not charged.');
      onSuccess(d);
    } catch (e) {
      setMsg(e.message);
      setBusy(false);
    }
  };

  if (failed) {
    return (
      <div className="mt-6">
        <p className="text-sm text-muted-foreground mb-3">The card form couldn’t load in this browser. You can still pay securely on Square’s checkout page.</p>
        <Button type="button" disabled={busy} onClick={async () => { setBusy(true); await onFallback?.(); setBusy(false); }} className="w-full h-12 text-sm font-medium tracking-wide">
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Opening secure checkout…</> : `Pay $${Number(amount).toFixed(2)} on Square’s secure page`}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <style>{`.omen-apple-pay{-webkit-appearance:-apple-pay-button;-apple-pay-button-type:plain;-apple-pay-button-style:black;display:block;width:100%;height:48px;border-radius:9999px;cursor:pointer}`}</style>
      {/* One stable Google Pay container: the SDK attaches into it while loading,
          so it must never be remounted. It needs real height during attach. */}
      <div className="grid gap-2.5">
        {wallets.apple && (
          <button type="button" aria-label="Pay with Apple Pay" className="omen-apple-pay" disabled={busy} onClick={() => pay(appleRef.current)} />
        )}
        <div
          id="omen-sq-gpay"
          className={wallets.google ? 'h-12 rounded-full overflow-hidden' : loaded ? 'hidden' : 'h-12'}
          onClickCapture={(e) => { e.preventDefault(); pay(googleRef.current); }}
        />
      </div>
      {(wallets.apple || wallets.google) && (
        <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
          <div className="h-px flex-1 bg-border" />or pay with card<div className="h-px flex-1 bg-border" />
        </div>
      )}
      <div id="omen-sq-card" className={loaded ? '' : 'min-h-[50px] rounded-xl bg-muted animate-pulse'} />
      {msg && <p className="mt-3 text-sm text-destructive">{msg}</p>}
      <Button type="button" disabled={!loaded || busy} onClick={() => pay(cardRef.current)} className="w-full h-12 mt-4 text-sm font-medium tracking-wide">
        {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing payment…</> : `Pay $${Number(amount).toFixed(2)}`}
      </Button>
    </div>
  );
}

export default function Checkout() {
  const { cartItems, loadCart } = useOutletContext();
  const navigate = useNavigate();

  // Custom offer link (/checkout?offer=ID): a fixed bundle at one all-in price,
  // priced by the server. Remembered for this tab so the sign-in detour returns.
  const [offerId] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('offer');
    try {
      if (fromUrl) sessionStorage.setItem('omen_offer', fromUrl);
      return fromUrl || sessionStorage.getItem('omen_offer') || '';
    } catch { return fromUrl || ''; }
  });
  const [offer, setOffer] = useState(null); // { loading } | { data } | { error }
  useEffect(() => {
    if (!offerId) return;
    setOffer({ loading: true });
    fetch(`/api/offer?id=${encodeURIComponent(offerId)}`)
      .then((r) => r.json())
      .then((d) => setOffer(d.valid ? { data: d } : { error: d.error || 'This offer link isn’t valid.' }))
      .catch(() => setOffer({ error: 'Couldn’t load this offer. Check your connection and try again.' }));
  }, [offerId]);
  const leaveOffer = () => { try { sessionStorage.removeItem('omen_offer'); } catch {} window.location.href = '/checkout'; };
  const offerMode = !!offer?.data;
  const items = offerMode ? offer.data.items.map((i) => ({ ...i, price: 0 })) : (cartItems || []);

  const [form, setForm] = useState({ country: 'United States' });
  // Latest form values, including anything autofill put in without an event.
  const latestForm = useRef(form);
  latestForm.current = form;
  const shipFormRef = useRef(null);
  const [flagged, setFlagged] = useState([]); // fields the Pay button found empty
  const [billing, setBilling] = useState({ country: 'United States' });
  const [billingSame, setBillingSame] = useState(true);
  const [payment, setPayment] = useState(SHOW_PAYMENT_PICKER ? '' : 'square');
  const [showNotes, setShowNotes] = useState(false);
  const [paypalCfg, setPaypalCfg] = useState(null);
  const [squareCfg, setSquareCfg] = useState(null);
  const [copiedPay, setCopiedPay] = useState('');
  const copyPay = (key, text) => { navigator.clipboard?.writeText(text); setCopiedPay(key); setTimeout(() => setCopiedPay(''), 1500); };
  const [shipMethod, setShipMethod] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const [affInput, setAffInput] = useState('');
  const [affiliate, setAffiliate] = useState(null); // { code, discountPct }
  const [affMsg, setAffMsg] = useState('');
  const [affChecking, setAffChecking] = useState(false);

  const [account, setAccount] = useState(null);
  const [redeem, setRedeem] = useState(false);


  // Load logged-in customer (points balance, tier) and prefill name/email
  useEffect(() => {
    if (customerAuth.isLoggedIn()) {
      customerMe()
        .then((me) => {
          setAccount(me);
          setForm((f) => ({ ...f, name: f.name || me.name, email: me.email }));
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const who = { email: form.email, phone: form.phone, address: form.address, zip: form.zip };
  const codeMessage = (res) => (res.valid
    ? `Code ${res.code} applied — ${res.discountPct}% off${res.newCustomer ? ' (new customer)' : res.promo ? '' : ' (returning customer)'}!`
    : res.reason === 'first_order_only'
      ? 'That code is for first orders only, and an earlier order matches this email, phone or address.'
      : 'That code is not valid.');

  const applyCode = async (raw) => {
    const code = (raw ?? affInput).trim();
    if (!code) return;
    setAffChecking(true);
    setAffMsg('');
    try {
      const res = await validateAffiliateCode(code, who);
      setAffiliate(res.valid ? res : null);
      setAffMsg(codeMessage(res));
    } catch {
      setAffMsg('Could not check code. Try again.');
    } finally {
      setAffChecking(false);
    }
  };

  // The first-order rate depends on the email, phone and address, which are
  // often typed after the code. Re-check once they settle so the total shown
  // is the total charged (the server prices it the same way).
  const appliedCode = affiliate?.code;
  useEffect(() => {
    if (!appliedCode) return;
    const t = setTimeout(() => {
      validateAffiliateCode(appliedCode, who).then((res) => {
        setAffiliate(res.valid ? res : null);
        setAffMsg(codeMessage(res));
      }).catch(() => {});
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedCode, form.email, form.phone, form.address, form.zip]);

  const removeCode = () => { setAffiliate(null); setAffMsg(''); setAffInput(''); };

  // Auto-apply ?ref=CODE from affiliate share links
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) { setAffInput(ref); applyCode(ref); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-check the rate when the email changes (new vs returning customer affects %)
  useEffect(() => {
    if (affiliate && form.email) applyCode(affiliate.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.email]);

  // Black Friday weekend (same function the server uses). When it applies, lines
  // are priced at the base catalog price and it replaces quantity tiers, bundles
  // and codes; crypto 10% and points still stack on top.
  const blackFriday = computeBlackFriday(items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, price: SKU_PRICE[i.product_id] ?? i.price })));
  const bfActive = blackFriday.discount > 0;
  const linePrice = (i) => (bfActive ? (SKU_PRICE[i.product_id] ?? i.price) : i.price);
  const subtotal = items.reduce((s, i) => s + linePrice(i) * i.quantity, 0);

  // Bundle discount (mirrors the server) — applies when a full set is in the
  // cart. Everything else layers on the POST-BUNDLE amount.
  const bundleResult = bfActive ? { discount: 0, applied: [] } : computeBundleDiscount(items, (sku) => SKU_PRICE[sku] ?? null);
  const bundleDiscount = bundleResult.discount;
  const hasBundle = bundleDiscount > 0;
  const postBundle = Math.max(0, subtotal - bundleDiscount - blackFriday.discount);

  const cryptoDiscount = payment === 'crypto' ? postBundle * CRYPTO_DISCOUNT_RATE : 0;
  // A bundle or Black Friday deal is exclusive with codes (crypto/points still stack).
  const affiliateDiscount = (affiliate && !hasBundle && !bfActive) ? postBundle * ((affiliate.discountPct || 10) / 100) : 0;

  // Points redemption (logged-in only): 100 pts = $5
  const redeemablePoints = account ? Math.floor((account.points || 0) / 100) * 100 : 0;
  const preDiscount = Math.max(0, postBundle - cryptoDiscount - affiliateDiscount);
  const pointsValue = redeem && account ? Math.min(redeemablePoints * 0.05, preDiscount) : 0;
  const pointsToRedeem = pointsValue > 0 && !offerMode ? redeemablePoints : 0;

  const memberFreeShip = !!account?.membership?.freeShipping;
  const freeByThreshold = subtotal >= FREE_SHIP_THRESHOLD;
  const freeShipping = memberFreeShip || freeByThreshold || offerMode;
  const shipOpt = SHIPPING_OPTIONS.find((o) => o.id === shipMethod); // undefined until the customer picks
  const shippingChosen = !!shipOpt;
  const shipping = freeShipping ? 0 : (shipOpt ? shipOpt.price : 0);
  const total = offerMode ? offer.data.total : subtotal - bundleDiscount - blackFriday.discount - cryptoDiscount - affiliateDiscount - pointsValue + shipping;
  const canSubmit = shippingChosen && !!payment;

  // PayPal — only for carts made up entirely of PayPal-safe supplies, and only
  // when configured. (Peptides are never eligible.)
  useEffect(() => { fetch('/api/paypal/config').then((r) => r.json()).then(setPaypalCfg).catch(() => {}); }, []);
  // Square — hosted card checkout for the whole catalog (temporary main checkout).
  useEffect(() => { fetch('/api/square/config').then((r) => r.json()).then(setSquareCfg).catch(() => {}); }, []);
  // In sandbox (test) mode, only reveal Square via the secret ?squaretest=1 link so
  // real customers never hit a test checkout that declines real cards. Live = always.
  const squareTestUnlock = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('squaretest') === '1';
  const squareAvailable = !!(squareCfg?.enabled && (squareCfg?.env === 'production' || squareTestUnlock));
  const paypalEligible = items.length > 0 && items.every((i) => PAYPAL_OK_SKUS.has(i.product_id));
  // In sandbox (test) mode, only reveal PayPal via the secret ?paypaltest=1 link,
  // so real customers never see a test button that can't complete. Live = always.
  const paypalTestUnlock = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('paypaltest') === '1';
  const paypalAvailable = !!(paypalCfg?.enabled && paypalCfg?.clientId && paypalEligible && (paypalCfg?.env === 'live' || paypalTestUnlock));
  const paypalFormReady = !!(form.name && form.email && form.company && shipMethod && (shipMethod === 'pickup' || (form.address && form.city && form.zip)));
  const onPaypalSuccess = (orderNumber) => {
    cart.clear();
    loadCart();
    const confirmState = { paid: true, paypal: true, orderNumber: orderNumber || '', total: Number(total.toFixed(2)) };
    try { sessionStorage.setItem('omenlabs_last_order', JSON.stringify(confirmState)); } catch {}
    navigate('/order-confirmed', { state: confirmState });
  };

  // On-site card form (Square Web Payments). Needs the public application id;
  // without it we fall back to the hosted Square page via handleSubmit.
  const squareEmbedded = squareAvailable && !!squareCfg?.applicationId && !!squareCfg?.locationId;
  // The server requires a full address even for pickup, so the card form does too.
  const cardFormReady = !!(items.length && form.name && form.email && form.company
    && form.address && form.city && form.zip && shipMethod);
  const syncFromDom = () => {
    const el = shipFormRef.current;
    if (!el) return latestForm.current;
    const merged = { ...latestForm.current };
    for (const f of SHIPPING_FIELDS) {
      const node = el.elements.namedItem(f.name);
      const v = node && typeof node.value === 'string' ? node.value.trim() : '';
      if (v && f.name !== 'email') merged[f.name] = v;
    }
    latestForm.current = merged;
    setForm(merged);
    return merged;
  };
  // Returns the list of things still needed (empty = ready to pay).
  const checkReady = () => {
    const f = syncFromDom();
    const missing = REQUIRED_SHIPPING.filter(([k]) => !String(f[k] || '').trim());
    const keys = missing.map(([k]) => k);
    const words = missing.map(([, w]) => w);
    if (!shipMethod) { keys.push('shipMethod'); words.push('a shipping method'); }
    setFlagged(keys);
    if (keys.length) {
      const first = keys[0] === 'shipMethod' ? document.getElementById('ship-method') : document.getElementById(`ship-${keys[0]}`);
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (keys[0] !== 'shipMethod') setTimeout(() => first?.focus?.({ preventScroll: true }), 350);
    }
    return words;
  };
  const cardPayload = () => ({
    customer: { ...latestForm.current, notes },
    items,
    shipping_method: shipMethod,
    affiliate_code: affiliate && !offerMode ? affiliate.code : null,
    offer_id: offerMode ? offer.data.id : null,
    customer_token: customerAuth.token() || null,
    points_to_redeem: pointsToRedeem,
    billing: billingSame ? null : billing,
    sid: sessionStorage.getItem('omenlabs_sid') || null,
  });
  const onCardSuccess = (d) => {
    // An offer purchase leaves the shopper's own cart alone.
    if (offerMode) { try { sessionStorage.removeItem('omen_offer'); } catch {} } else { cart.clear(); loadCart(); }
    const confirmState = { paid: true, orderNumber: d.order_number || '', statusToken: d.status_token || '', total: Number(d.total ?? total) };
    try { sessionStorage.setItem('omenlabs_last_order', JSON.stringify(confirmState)); } catch {}
    navigate('/order-confirmed', { state: confirmState });
  };

  // Points the customer will earn on this order
  const pointsWillEarn = Math.floor((offerMode ? offer.data.total : subtotal) * (account?.membership?.multiplier || 1));

  // Funnel: record that this session reached checkout (once), so the admin can
  // see reached-vs-purchased. Skips the owner (signed into admin in this browser).
  const funnelReported = useRef(false);
  useEffect(() => {
    if (funnelReported.current || adminAuth.get() || items.length === 0) return;
    funnelReported.current = true;
    let sid = sessionStorage.getItem('omenlabs_sid');
    if (!sid) { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('omenlabs_sid', sid); }
    fetch('/api/checkout-reached', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({
        sid,
        email: account?.email || form.email || null,
        cartCount: items.reduce((s, i) => s + (i.quantity || 0), 0),
        cartValue: subtotal,
      }),
    }).catch(() => {});
  }, [items, account]);

  if (offerId && (!offer || offer.loading)) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (offerId && offer?.error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <Package className="h-12 w-12 text-muted-foreground/30" />
        <p className="max-w-sm text-muted-foreground">{offer.error}</p>
        <Button variant="outline" onClick={leaveOffer}>Go to my cart</Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <Package className="h-12 w-12 text-muted-foreground/20" />
        <p className="text-muted-foreground">Your cart is empty.</p>
        <Button asChild variant="outline">
          <Link to="/catalog">Browse catalog</Link>
        </Button>
      </div>
    );
  }

  // Account required to purchase (research-customer verification gate)
  if (!customerAuth.isLoggedIn()) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center">
        <Package className="h-12 w-12 text-primary/30" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight mb-2">Account required</h1>
          <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
            To purchase, you must create a research account and confirm your research field.
            Sign in or create your account to continue to checkout.
          </p>
        </div>
        <div className="flex gap-3">
          <Button asChild><Link to={`/account?next=${encodeURIComponent(offerMode ? `/checkout?offer=${offer.data.id}` : '/checkout')}`}>Sign in / create account</Link></Button>
          <Button asChild variant="outline"><Link to="/catalog">Back to Catalog</Link></Button>
        </div>
        <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-wider mt-2 max-w-md">
          For laboratory, academic, or institutional research only — not for human or animal consumption.
        </p>
      </div>
    );
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => (f[name] === value ? f : { ...f, [name]: value }));
    if (value) setFlagged((fl) => (fl.includes(name) ? fl.filter((k) => k !== name) : fl));
  };
  const handleBilling = (e) => setBilling({ ...billing, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!shipMethod) { setError('Please choose a shipping method.'); return; }
    if (!payment) { setError('Please choose a payment method.'); return; }
    setSubmitting(true);

    // Square: create the order + a hosted payment link, then redirect to Square.
    if (payment === 'square') {
      try {
        const resp = await fetch('/api/square/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer: { ...form, notes },
            items,
            shipping_method: shipMethod,
            affiliate_code: affiliate && !offerMode ? affiliate.code : null,
            offer_id: offerMode ? offer.data.id : null,
            customer_token: customerAuth.token() || null,
            points_to_redeem: pointsToRedeem,
            billing: billingSame ? null : billing,
            sid: sessionStorage.getItem('omenlabs_sid') || null,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.url) throw new Error(data.error || 'Could not start card checkout.');
        // Remember the order so the confirmation page can show it after redirect-back.
        try { sessionStorage.setItem('omenlabs_last_order', JSON.stringify({ orderNumber: data.order_number || '', total: Number(data.total ?? total) })); } catch {}
        if (offerMode) { try { sessionStorage.removeItem('omen_offer'); } catch {} } else cart.clear();
        window.location.href = data.url;
        return;
      } catch (err) {
        setError(err.message);
        setSubmitting(false);
        return;
      }
    }

    try {
      const resp = await fetch('/api/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer: { ...form, notes },
          items,
          payment_method: payment,
          shipping_method: shipMethod,
          affiliate_code: affiliate && !offerMode ? affiliate.code : null,
          offer_id: offerMode ? offer.data.id : null,
          customer_token: customerAuth.token() || null,
          points_to_redeem: pointsToRedeem,
          billing: billingSame ? null : billing,
          sid: sessionStorage.getItem('omenlabs_sid') || null,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Something went wrong submitting your order.');
      }
      cart.clear();
      loadCart();
      const confirmState = {
        zelle: payment === 'zelle',
        cashapp: payment === 'cashapp',
        crypto: payment === 'crypto',
        orderNumber: data.order_number || '',
        statusToken: data.status_token || '',
        total: Number(total.toFixed(2)),
        handle: ZELLE_HANDLE,
        cashappHandle: CASHAPP_HANDLE,
      };
      // Persist so the payment-instructions page survives a refresh / revisit.
      try { sessionStorage.setItem('omenlabs_last_order', JSON.stringify(confirmState)); } catch {}
      navigate('/order-confirmed', { state: confirmState });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen py-16 px-6">
      <div className="max-w-2xl mx-auto">
        <Link
          to="/catalog"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-10"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Catalog
        </Link>

        <div className="flex items-center gap-2 mb-2">
          <div className="h-px w-6 bg-primary" />
          <span className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary">Checkout</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight mb-10">Review Your Order</h1>

        {/* Order summary */}
        <div className="p-6 rounded-2xl border border-border bg-card mb-6">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-5">Order Summary</h2>
          {offerMode ? (
            <>
              <div className="space-y-3">
                {items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4">
                    <p className="text-sm font-medium">{item.product_name}</p>
                    <span className="font-mono text-sm text-muted-foreground shrink-0">× {item.quantity}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-border mt-5 pt-5 space-y-2 font-mono text-[12px]">
                <div className="flex justify-between text-muted-foreground"><span>Shipping</span><span>Free</span></div>
                <div className="flex justify-between items-center pt-2 border-t border-border">
                  <span className="uppercase tracking-widest text-muted-foreground">Total</span>
                  <span className="text-2xl font-bold">${total.toFixed(2)}</span>
                </div>
              </div>
              <button type="button" onClick={leaveOffer} className="mt-4 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">Check out my own cart instead</button>
            </>
          ) : (<>
          <div className="space-y-4">
            {items.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">{item.product_name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground mt-0.5">
                    {item.quantity} × ${linePrice(item).toFixed(2)}
                  </p>
                </div>
                <span className="text-sm font-semibold shrink-0">${(linePrice(item) * item.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-border mt-5 pt-5 space-y-2 font-mono text-[12px]">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span><span>${subtotal.toFixed(2)}</span>
            </div>
            {bfActive && (
              <div className="flex justify-between text-emerald-500">
                <span className="truncate pr-2">
                  Black Friday: {[
                    blackFriday.kits ? `${blackFriday.kits} kit${blackFriday.kits > 1 ? 's' : ''} 60% off` : '',
                    blackFriday.freeVials ? `${blackFriday.freeVials} free vial${blackFriday.freeVials > 1 ? 's' : ''}` : '',
                    blackFriday.halfOffVials ? `${blackFriday.halfOffVials} vial${blackFriday.halfOffVials > 1 ? 's' : ''} 50% off` : '',
                  ].filter(Boolean).join(', ')}
                </span>
                <span className="shrink-0">-${blackFriday.discount.toFixed(2)}</span>
              </div>
            )}
            {bundleResult.applied.map((b) => (
              <div key={b.id} className="flex justify-between text-emerald-500">
                <span className="truncate pr-2">Bundle: {b.name} ({b.pct}%)</span><span className="shrink-0">-${b.amount.toFixed(2)}</span>
              </div>
            ))}
            <div className="flex justify-between text-muted-foreground">
              <span>{shipMethod === 'pickup' ? 'Local Pickup' : 'Shipping'}{memberFreeShip ? ' (Free — ' + account.membership.name + ')' : freeByThreshold ? ' (Free — $150+ order)' : ''}</span>
              <span>{!shippingChosen ? <span className="text-muted-foreground/60">Select a method</span> : shipping === 0 ? 'Free' : `$${shipping.toFixed(2)}`}</span>
            </div>
            {pointsValue > 0 && (
              <div className="flex justify-between text-emerald-500">
                <span>Points redeemed</span><span>-${pointsValue.toFixed(2)}</span>
              </div>
            )}
            {affiliateDiscount > 0 && (
              <div className="flex justify-between text-emerald-500">
                <span>{affiliate?.code ? `${affiliate.code} ` : ''}discount ({affiliate?.discountPct || 10}%)</span><span>-${affiliateDiscount.toFixed(2)}</span>
              </div>
            )}
            {cryptoDiscount > 0 && (
              <div className="flex justify-between text-emerald-500">
                <span>Crypto discount (10%)</span><span>-${cryptoDiscount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-border">
              <span className="uppercase tracking-widest text-muted-foreground">Total</span>
              <span className="text-2xl font-bold">${total.toFixed(2)}</span>
            </div>
          </div>
          </>)}
        </div>

        {/* Rewards */}
        {account ? (
          <div className="p-6 rounded-2xl border border-primary/20 bg-primary/[0.04] mb-6">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">Omen Rewards</h2>
              <span className="text-xs text-muted-foreground">{account.membership?.name}, {account.points} points</span>
            </div>
            <p className="text-sm text-muted-foreground">You'll earn <strong className="text-foreground">{pointsWillEarn} points</strong> on this order.</p>
            {redeemablePoints >= 100 && !offerMode && (
              <label className="flex items-center gap-2 mt-4 cursor-pointer select-none">
                <input type="checkbox" checked={redeem} onChange={(e) => setRedeem(e.target.checked)} className="h-4 w-4 accent-primary" />
                <span className="text-sm">Redeem {redeemablePoints} points for <strong className="text-emerald-500">${(redeemablePoints * 0.05).toFixed(2)} off</strong></span>
              </label>
            )}
          </div>
        ) : (
          <div className="p-5 rounded-2xl border border-border bg-card mb-6 flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">Earn {Math.floor(subtotal)} points</strong> on this order — create an account to start earning rewards.
            </p>
            <Button asChild variant="outline" className="h-9 shrink-0"><Link to="/account">Sign in</Link></Button>
          </div>
        )}

        {/* Affiliate / referral code (not on a custom offer: its price is final) */}
        <div className={`p-6 rounded-2xl border border-border bg-card mb-6 ${offerMode ? 'hidden' : ''}`}>
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-5">Promo or Referral Code</h2>
          {bfActive && (
            <p className="mb-3 text-sm text-amber-600">
              Black Friday pricing is applied to this order, so promo and referral codes can’t be combined with it.
            </p>
          )}
          {affiliate ? (
            <div className="flex items-center justify-between gap-2 h-11 px-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06]">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-emerald-600 min-w-0">
                <Check className="h-4 w-4 shrink-0" />
                <span className="truncate"><span className="font-mono font-semibold">{affiliate.code}</span> — {bfActive ? 'Black Friday pricing applied instead' : hasBundle ? 'bundle pricing applied instead' : `${affiliate.discountPct}% off applied`}</span>
              </span>
              <button type="button" onClick={removeCode} className="shrink-0 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <input
                  value={affInput}
                  onChange={(e) => setAffInput(e.target.value)}
                  placeholder="e.g. WELCOME10"
                  className="flex-1 h-11 px-3 rounded-lg border border-border bg-background text-sm uppercase focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <Button type="button" variant="outline" onClick={() => applyCode()} disabled={affChecking} className="h-11 px-5">
                  {affChecking ? '…' : 'Apply'}
                </Button>
              </div>
              {affMsg && <p className="text-sm mt-2 text-destructive">{affMsg}</p>}
            </>
          )}
          <p className="text-[11px] text-muted-foreground mt-2">One code per order — applying a new code replaces the current one.</p>
        </div>

        {/* Shipping method */}
        <div id="ship-method" className={`p-6 rounded-2xl border bg-card mb-6 ${flagged.includes('shipMethod') ? 'border-destructive/60 ring-2 ring-destructive/40' : 'border-border'}`}>
          <div className="flex items-center justify-between mb-5 gap-2 flex-wrap">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Shipping Method</h2>
            {freeShipping && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 bg-emerald-500/10 rounded-full px-2.5 py-1">
                <ShieldCheck className="h-3.5 w-3.5" /> {offerMode ? 'Free shipping included' : memberFreeShip ? `Free shipping with ${account?.membership?.name || 'membership'}` : 'Free shipping on $150+ orders'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {SHIPPING_OPTIONS.map((opt) => {
              const Icon = SHIP_META[opt.id] || Truck;
              const selected = shipMethod === opt.id;
              const free = opt.price === 0 || freeShipping;
              return (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => { setShipMethod(opt.id); setFlagged((fl) => fl.filter((k) => k !== 'shipMethod')); }}
                  className={`text-left p-4 rounded-xl border transition-all ${selected ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30' : 'border-border hover:bg-accent/40'}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">{opt.title}</span>
                        <span className={`text-sm font-bold shrink-0 ${free ? 'text-emerald-600' : ''}`}>
                          {free
                            ? (freeShipping && opt.price > 0
                                ? <><span className="text-muted-foreground/60 font-normal line-through mr-1.5">${opt.price.toFixed(2)}</span>Free</>
                                : 'Free')
                            : `$${opt.price.toFixed(2)}`}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Payment method (hidden while card checkout is the only option) */}
        {SHOW_PAYMENT_PICKER && (
        <div className="p-6 rounded-2xl border border-border bg-card mb-6">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-5">Payment Method</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              ...(squareAvailable ? [{ id: 'square', title: 'Credit / Debit Card', desc: 'Card, Apple Pay or Google Pay', badge: 'Instant' }] : []),
              { id: 'cashapp', title: 'Cash App', desc: 'Pay to $omenlabs', badge: 'Auto-confirm' },
              { id: 'zelle', title: 'Zelle', desc: 'Pay from your bank', badge: 'Auto-confirm' },
              { id: 'crypto', title: 'Crypto', desc: 'USDC, USDT or BTC', badge: '10% off', badgeTone: 'save' },
              ...(paypalAvailable ? [{ id: 'paypal', title: 'PayPal', desc: 'Pay with PayPal or card' }] : []),
              { id: 'manual', title: 'Manual / Invoice', desc: 'Invoice to follow' },
            ].map((opt) => {
              const m = PAY_META[opt.id];
              const selected = payment === opt.id;
              return (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setPayment(opt.id)}
                  className={`text-left p-4 rounded-xl border transition-all ${selected ? m.sel : 'border-border hover:bg-accent/40'}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`h-10 w-10 rounded-lg flex items-center justify-center text-white shrink-0 shadow-sm ${m.tile}`}>
                      {m.Icon ? <m.Icon className="h-5 w-5" /> : <span className="text-lg font-black leading-none">{m.glyph}</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold">{opt.title}</span>
                        {opt.badge && (
                          <span className={`text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${opt.badgeTone === 'save' ? 'bg-amber-500/15 text-amber-600' : 'bg-emerald-500/15 text-emerald-600'}`}>
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </div>
                    {selected && <Check className="h-4 w-4 text-foreground shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>

          {payment && (
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              {payment === 'square'
                ? 'Enter your card, or use Apple Pay / Google Pay, at the bottom of this page.'
                : 'Secure payment instructions are shown on the next step, right after you place your order.'}
            </p>
          )}
        </div>
        )}

        {/* Shipping + billing + submit */}
        <form ref={shipFormRef} onSubmit={handleSubmit} className="p-5 sm:p-6 rounded-2xl border border-border bg-card">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-4">Shipping Details</h2>
          <div className="grid grid-cols-6 gap-x-3 gap-y-3">
            {SHIPPING_FIELDS.map((f) => {
              const lockEmail = f.name === 'email' && !!account?.email;
              return (
              <div key={f.name} className={colClass(f)}>
                <label className={labelClass}>{f.label}{lockEmail && ' (account)'}</label>
                {f.options ? (
                  <select name={f.name} id={`ship-${f.name}`} required={f.required} value={form[f.name] || ''} onChange={handleChange} className={`${inputClass} ${flagged.includes(f.name) ? 'ring-2 ring-destructive/60 border-destructive/60' : ''}`}>
                    <option value="" disabled>{f.placeholder || 'Select…'}</option>
                    {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : lockEmail ? (
                  <input name={f.name} type="email" readOnly value={account.email} className={`${inputClass} opacity-70 cursor-not-allowed`} title="Orders are tied to your account email" />
                ) : (
                  <input name={f.name} id={`ship-${f.name}`} type={f.type || 'text'} required={f.required} autoComplete={f.ac} inputMode={f.inputMode} value={form[f.name] || ''} onChange={handleChange} onBlur={handleChange} className={`${inputClass} ${flagged.includes(f.name) ? 'ring-2 ring-destructive/60 border-destructive/60' : ''}`} />
                )}
              </div>
            );})}
            <div className="col-span-6">
              {showNotes || notes ? (
                <>
                  <label className={labelClass}>Order Notes (optional)</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </>
              ) : (
                <button type="button" onClick={() => setShowNotes(true)} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                  + Add order notes
                </button>
              )}
            </div>
          </div>

          {/* Billing */}
          <label className="flex items-center gap-2 mt-5 mb-1 cursor-pointer select-none">
            <input type="checkbox" checked={billingSame} onChange={(e) => setBillingSame(e.target.checked)} className="h-4 w-4 accent-primary" />
            <span className="text-sm text-muted-foreground">Billing address same as shipping</span>
          </label>
          {!billingSame && (
            <div className="grid grid-cols-6 gap-3 mt-3">
              {BILLING_FIELDS.map((f) => (
                <div key={f.name} className={colClass(f)}>
                  <label className={labelClass}>{f.label}</label>
                  <input name={f.name} type="text" required={f.required} value={billing[f.name] || ''} onChange={handleBilling} className={inputClass} />
                </div>
              ))}
            </div>
          )}

          {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

          {payment === 'square' && squareEmbedded ? (
            <SquarePayBox
              cfg={squareCfg}
              amount={Number(total.toFixed(2))}
              checkReady={checkReady}
              getPayload={cardPayload}
              onSuccess={onCardSuccess}
              // Hosted Square page (handleSubmit's square branch) if the card form can't load.
              onFallback={() => handleSubmit({ preventDefault() {} })}
            />
          ) : payment === 'paypal' && paypalAvailable ? (
            paypalFormReady ? (
              <div className="mt-6">
                <PayPalButtonsBox
                  clientId={paypalCfg.clientId}
                  getPayload={() => ({ customer: { ...form, notes }, items, shipping_method: shipMethod, sid: sessionStorage.getItem('omenlabs_sid') || null })}
                  onSuccess={onPaypalSuccess}
                  onError={(m) => setError(m)}
                />
                <p className="mt-2 text-[12px] text-muted-foreground text-center">Secure PayPal checkout — no card details touch this site.</p>
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-foreground text-center">Fill in your shipping details above to pay with PayPal.</p>
            )
          ) : (
            <Button type="submit" disabled={submitting || !canSubmit} className="w-full h-12 mt-6 text-sm font-medium tracking-wide">
              {submitting ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting Order…</>
              ) : !shipMethod ? (
                'Choose a shipping method'
              ) : !payment ? (
                'Choose a payment method'
              ) : (
                `Place Order — $${total.toFixed(2)}`
              )}
            </Button>
          )}

          <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-emerald-600">
            <ShieldCheck className="h-4 w-4" />
            <span className="font-medium">Secure, encrypted and discreet checkout</span>
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground text-center">
            {payment === 'square' && squareEmbedded
              ? 'Card details are encrypted and processed by Square — they never touch our servers.'
              : "We'll email you to confirm payment and shipping. No card is charged on this page."}
          </p>
          <p className="mt-2 font-mono text-[10px] text-destructive text-center uppercase tracking-wider">
            All sales are final — no returns or exchanges
          </p>
        </form>

        <p className="mt-6 font-mono text-[10px] text-muted-foreground text-center uppercase tracking-wider">
          For Research Use Only
        </p>
      </div>
    </div>
  );
}
