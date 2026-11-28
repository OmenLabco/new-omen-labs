import { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { cart } from '@/lib/cart';
import { adminAuth } from '@/lib/adminApi';
import { syncCart } from '@/lib/cartSync';
import { getProductBySlug } from '@/data/products';
import Navbar from './Navbar';
import Footer from './Footer';
import ScrollProgress from './ScrollProgress';
import CartDock from './CartDock';
import SupportWidget from './SupportWidget';
import EmailCapturePopup from './EmailCapturePopup';
import SocialProof from './SocialProof';
import { isBlackFriday } from '@/data/blackFriday';
import { SkipLink, BackToTop, PageErrorBoundary } from './SiteExtras';

export default function Layout() {
  const location = useLocation();
  // Site-wide promo bar during the sale window (not on admin pages).
  const promoBar = isBlackFriday() && !location.pathname.startsWith('/admin');
  // Scroll to top whenever the route (path) changes
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [justAdded, setJustAdded] = useState(null);
  // Called right after a page adds to the cart: refresh, open, highlight.
  const openCart = (productId = null) => {
    setCartItems(cart.list());
    setJustAdded(productId);
    setCartOpen(true);
  };

  // Live presence heartbeat (powers the admin Live View). Skips admin pages,
  // and skips entirely if this browser is signed into admin/staff — so the owner
  // never counts as a visitor (and never shows up at their own VPN's city).
  useEffect(() => {
    const path = location.pathname;
    if (path.startsWith('/admin')) return;
    if (adminAuth.get()) return;
    let sid = sessionStorage.getItem('omenlabs_sid');
    if (!sid) { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('omenlabs_sid', sid); }
    const pageLabel = () => {
      if (path === '/') return 'Home';
      if (path.startsWith('/product/')) return 'Product page';
      if (path === '/catalog') return 'Catalog';
      if (path === '/checkout') return 'Checkout';
      if (path === '/account') return 'Account';
      if (path === '/order-confirmed') return 'Order confirmation';
      if (path === '/affiliates') return 'Affiliates';
      return path.replace('/', '').replace(/-/g, ' ') || 'Site';
    };
    const stateOf = () => (path === '/checkout' ? 'checkout' : path.startsWith('/product/') ? 'product' : 'browsing');
    // On a product page, resolve the slug to the real product name so the admin
    // Live View can show exactly which product each visitor is viewing.
    const productName = () => {
      if (!path.startsWith('/product/')) return null;
      const slug = path.split('/product/')[1]?.split('/')[0];
      return slug ? (getProductBySlug(slug)?.name || null) : null;
    };
    const ping = () => {
      const items = cart.list();
      const cartCount = items.reduce((s, i) => s + (i.quantity || 0), 0);
      // Compact cart summary (name + qty) so the admin Live View can show what's
      // actually in each cart, not just a count. Capped to keep the payload small.
      const cartItems = items.slice(0, 20).map((i) => ({ n: String(i.product_name || 'Item').slice(0, 60), q: i.quantity || 0 }));
      try {
        fetch('/api/presence', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
          body: JSON.stringify({ sid, path, page: pageLabel(), state: stateOf(), cartCount, cartItems, product: productName() }),
        });
      } catch {}
    };
    ping();

    // Append-only pageview log for the admin Traffic analytics (one row per
    // navigation, not per heartbeat). The traffic "source" (referrer + utm_source)
    // is captured once on the session's landing page and reused for every hit.
    try {
      let srcRaw = sessionStorage.getItem('omenlabs_src');
      if (srcRaw == null) {
        const utm = new URLSearchParams(window.location.search).get('utm_source') || '';
        srcRaw = JSON.stringify({ ref: document.referrer || '', utm });
        sessionStorage.setItem('omenlabs_src', srcRaw);
      }
      const { ref, utm } = JSON.parse(srcRaw);
      fetch('/api/pageview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ sid, path, ref, utm }),
      });
    } catch {}

    // 45s heartbeat — stays within the server's 60s "online" window while cutting
    // D1 write volume ~3× vs. a 15s ping (the top capacity lever).
    const id = setInterval(ping, 45000);
    return () => clearInterval(id);
  }, [location.pathname]);

  const loadCart = () => {
    setCartItems(cart.list());
  };

  useEffect(() => {
    loadCart();
    window.addEventListener('storage', loadCart);
    return () => window.removeEventListener('storage', loadCart);
  }, []);

  // Mirror a logged-in shopper's cart to the server (abandoned-cart recovery).
  useEffect(() => {
    const t = setTimeout(() => syncCart(cartItems), 900);
    return () => clearTimeout(t);
  }, [cartItems]);

  const handleUpdateQuantity = (id, quantity) => {
    if (quantity <= 0) {
      cart.remove(id);
    } else {
      cart.update(id, { quantity });
    }
    loadCart();
  };

  const handleRemove = (id) => {
    cart.remove(id);
    loadCart();
  };

  return (
    <div className="min-h-screen bg-background">
      <SkipLink />
      <ScrollProgress />
      <Navbar cartCount={cartItems.reduce((s, i) => s + i.quantity, 0)} onCartOpen={() => { setJustAdded(null); setCartOpen(true); }} promo={promoBar} />
      {/* Same height as the promo bar inside the fixed nav, so no page content hides under it. */}
      {promoBar && <div className="h-9" aria-hidden="true" />}
      <main id="main" tabIndex={-1} className="outline-none">
        <PageErrorBoundary key={location.pathname}>
          <Outlet context={{ cartItems, loadCart, openCart }} />
        </PageErrorBoundary>
      </main>
      <Footer />
      <CartDock
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemove={handleRemove}
        justAdded={justAdded}
      />
      {/* Floating UI: left off printed pages (see @media print in index.css). */}
      <div data-noprint>
        <BackToTop hideOnMobile={location.pathname.startsWith('/product/')} />
        <SupportWidget />
        <EmailCapturePopup />
        <SocialProof />
      </div>
    </div>
  );
}