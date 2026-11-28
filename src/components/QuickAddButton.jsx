import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, ShoppingBag } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

function SwapIcon({ done }) {
  return (
    <span className="relative grid h-4 w-4 place-items-center">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={done ? 'done' : 'bag'}
          initial={{ opacity: 0, scale: 0.5, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.5, filter: 'blur(4px)' }}
          transition={{ duration: 0.18 }}
          className="grid place-items-center"
        >
          {done ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
import { cart } from '@/lib/cart';

// "Add to cart" for product cards. The card itself is a stretched link to the
// product page; this button sits above it (z-[2]) so tapping the button adds
// the default dose, and tapping anywhere else on the card opens the product.
//
// Default dose = the first priced variant that isn't sold out, the same rule
// the product page uses for one-tap "Frequently Paired" adds. When a product
// has several doses the button names the one it will add.
export function defaultVariant(product, stock = {}) {
  const priced = (product.variants || []).filter((v) => v.price != null);
  return priced.find((v) => !(stock[`${product.id}_${v.dose}`] <= 0)) || null;
}

export default function QuickAddButton({ product, stock = {}, soldOut = false, awaitingCoa = false, size = 'md' }) {
  const { openCart, loadCart } = useOutletContext() || {};
  const [added, setAdded] = useState(false);
  const v = defaultVariant(product, stock);
  const pad = size === 'sm' ? 'text-[13px] sm:text-sm py-2.5 sm:py-3'
    : size === 'xs' ? 'text-xs h-8'
    : 'text-sm py-3';

  // Not purchasable: a plain label that lets the tap fall through to the card
  // link, so the shopper lands on the product page (restock alerts live there).
  const blocked = product.coming_soon ? 'Coming Soon' : soldOut || !v ? 'Sold Out' : awaitingCoa ? 'Unavailable' : null;
  if (blocked) {
    if (size === 'icon') return null;
    return (
      <span className={`pointer-events-none flex w-full items-center justify-center text-center rounded-full font-bold ${pad} bg-secondary text-muted-foreground`}>
        {blocked}
      </span>
    );
  }

  const add = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const sku = `${product.id}_${v.dose}`;
    cart.add({ product_id: sku, product_name: `${product.name} ${v.dose}`, quantity: 1, price: v.price });
    openCart ? openCart(sku) : loadCart?.();
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };

  if (size === 'icon') {
    return (
      <button
        type="button"
        onClick={add}
        aria-label={`Add ${product.name} ${v.dose} to cart`}
        className={`relative z-[2] grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors active:scale-95 ${added ? 'bg-emerald-600 text-white' : 'bg-foreground text-background hover:bg-primary'}`}
      >
        <SwapIcon done={added} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={add}
      aria-label={`Add ${product.name} ${v.dose} to cart`}
      className={`relative z-[2] flex w-full items-center justify-center gap-1.5 rounded-full font-bold ${pad} transition-colors active:scale-[0.98] ${added ? 'bg-emerald-600 text-white' : 'bg-foreground text-background hover:bg-primary'}`}
    >
      <SwapIcon done={added} />
      {added ? 'Added' : <>Add to cart{product.has_multiple && size !== 'xs' && <span className="hidden sm:inline font-medium opacity-70">({v.dose})</span>}</>}
    </button>
  );
}
