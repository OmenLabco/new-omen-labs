import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Minus, Plus, ShoppingBag, Gift, Truck, Check, Tag } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import OmenLogo from './OmenLogo';
import ProductVialImage from './ProductVialImage';
import { FREE_SHIP_THRESHOLD } from '@/lib/shipping';
import { PRODUCTS } from '@/data/products';
import { computeBlackFriday } from '@/data/blackFriday';

// SKU → base price + image, for Black Friday math and thumbnails.
const SKU = {};
for (const p of PRODUCTS) for (const v of (p.variants || [])) {
  SKU[`${p.id}_${v.dose}`] = { price: v.price, image: v.image || p.image, name: p.name };
}

// Bottom sheet on phones, left-side drawer on desktop. Opens on its own when an
// item is added, with Checkout and Continue shopping right there.
function useIsDesktop() {
  const q = '(min-width: 768px)';
  const [d, setD] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setD(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return d;
}

export default function CartDock({ isOpen, onClose, items = [], onUpdateQuantity, onRemove, justAdded = null }) {
  const navigate = useNavigate();
  const desktop = useIsDesktop();
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  // Same deal math as checkout: base prices, deal replaces quantity tiers.
  const bf = computeBlackFriday(items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, price: SKU[i.product_id]?.price ?? i.price })));
  const bfActive = bf.discount > 0;
  const baseSubtotal = items.reduce((s, i) => s + (SKU[i.product_id]?.price ?? i.price) * i.quantity, 0);
  const total = bfActive ? baseSubtotal - bf.discount : subtotal;
  const count = items.reduce((s, i) => s + i.quantity, 0);

  const panel = desktop
    ? { initial: { x: '-100%' }, animate: { x: 0 }, exit: { x: '-100%' }, cls: 'fixed top-0 bottom-0 left-0 w-[420px] max-w-[90vw] z-[130] bg-card border-r border-border flex flex-col shadow-2xl' }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' }, cls: 'fixed bottom-0 left-0 right-0 z-[130] bg-card border-t border-border rounded-t-2xl max-h-[80vh] flex flex-col shadow-2xl' };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[125]"
          />
          <motion.div
            key={desktop ? 'side' : 'sheet'}
            initial={panel.initial} animate={panel.animate} exit={panel.exit}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            className={panel.cls}
          >
            {!desktop && <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border" />}
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
              <div className="flex items-center gap-2.5">
                {justAdded ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600"><Check className="h-4 w-4" /> Added to cart</span>
                ) : (
                  <><OmenLogo size={18} className="text-primary" /><span className="font-semibold text-sm">Your Cart</span></>
                )}
                <span className="font-mono text-[10px] text-muted-foreground px-2 py-0.5 rounded-full bg-secondary">
                  {count} {count === 1 ? 'vial' : 'vials'}
                </span>
              </div>
              <button onClick={onClose} aria-label="Close cart" className="p-2 hover:bg-accent rounded-lg transition-colors text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Items */}
            <div className="flex-1 overflow-y-auto px-5 py-3">
              {items.length === 0 ? (
                <div className="text-center py-14 flex flex-col items-center gap-4">
                  <ShoppingBag className="h-10 w-10 text-muted-foreground/20" />
                  <p className="text-sm text-muted-foreground">Your cart is empty</p>
                  <Link to="/catalog" onClick={onClose} className="h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold grid place-items-center hover:bg-primary transition-colors">Browse the catalog</Link>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map((item) => {
                    const fresh = justAdded && item.product_id === justAdded;
                    return (
                      <div key={item.id} className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${fresh ? 'border-emerald-500/40 bg-emerald-500/[0.05]' : 'border-border bg-background/50'}`}>
                        <div className="h-12 w-12 shrink-0 rounded-lg overflow-hidden bg-secondary">
                          <ProductVialImage image={SKU[item.product_id]?.image} name={item.product_name} style={{ objectFit: 'cover' }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{item.product_name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground mt-0.5">${(bfActive ? (SKU[item.product_id]?.price ?? item.price) : item.price).toFixed(2)} each</p>
                          {/* Remove lives under the name, away from the + button, so a
                              quick "one more" tap can't delete the line by mistake. */}
                          <button onClick={() => onRemove(item.id)} className="mt-1 text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-destructive hover:underline transition-colors">Remove</button>
                        </div>
                        <div className="flex items-center rounded-full border border-border bg-card">
                          <button onClick={() => onUpdateQuantity(item.id, Math.max(0, item.quantity - 1))} aria-label="Decrease" className="h-9 w-9 grid place-items-center hover:bg-accent rounded-full transition-colors"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="font-mono text-sm w-6 text-center">{item.quantity}</span>
                          <button onClick={() => onUpdateQuantity(item.id, item.quantity + 1)} aria-label="Increase" className="h-9 w-9 grid place-items-center hover:bg-accent rounded-full transition-colors"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="px-5 pt-4 pb-5 border-t border-border">
                {bfActive && (
                  <div className="mb-3 flex items-center justify-between text-[12px] font-medium text-emerald-600">
                    <span className="inline-flex items-center gap-1.5"><Tag className="h-3.5 w-3.5" /> Black Friday savings</span>
                    <span>-${bf.discount.toFixed(2)}</span>
                  </div>
                )}
                {total >= FREE_SHIP_THRESHOLD ? (
                  <div className="mb-3 flex items-center gap-1.5 text-[12px] font-medium text-emerald-600">
                    <Truck className="h-4 w-4" /> Free shipping unlocked
                  </div>
                ) : (
                  <div className="mb-3">
                    <div className="text-[11px] mb-1.5 text-muted-foreground inline-flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" /> Add <span className="font-semibold text-foreground">${(FREE_SHIP_THRESHOLD - total).toFixed(2)}</span> for free shipping
                    </div>
                    <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${Math.min(100, (total / FREE_SHIP_THRESHOLD) * 100)}%` }} />
                    </div>
                  </div>
                )}
                <div className="flex items-baseline justify-between mb-1">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Total</span>
                  <span className="text-xl font-bold">
                    {bfActive && <span className="mr-2 text-sm font-normal text-muted-foreground line-through">${baseSubtotal.toFixed(2)}</span>}
                    ${total.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mb-4 text-[11px] text-muted-foreground">
                  <Gift className="h-3.5 w-3.5 text-emerald-600" /> Earn {Math.floor(total)} reward points
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button onClick={onClose} className="h-12 rounded-xl border border-border text-sm font-semibold hover:bg-accent transition-colors">
                    Continue shopping
                  </button>
                  <button onClick={() => { onClose(); navigate('/checkout'); }} className="h-12 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20">
                    Checkout
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
