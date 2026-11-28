import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X, ArrowRight, CornerDownLeft } from 'lucide-react';
import { PRODUCTS, getCategories, sortByPopularity } from '@/data/products';
import ProductVialImage from './ProductVialImage';

// Site-wide search: the navbar magnifier, "/" or Cmd/Ctrl+K opens it. Searches
// products (name, aliases in the description, category, doses) plus the main
// info pages, entirely client-side; Enter opens the top hit.
const PAGES = [
  { label: 'Lab results & COAs', to: '/verify', words: 'coa certificate analysis lab results hplc janoshik purity verify test' },
  { label: 'Handling & storage', to: '/handling', words: 'storage store reconstitute bac water handling fridge freezer protocol' },
  { label: 'FAQ', to: '/faq', words: 'faq questions shipping payment refund help' },
  { label: 'Track my order', to: '/order-status', words: 'track order status tracking shipped where' },
  { label: 'Shipping policy', to: '/shipping', words: 'shipping delivery ups ground overnight' },
  { label: 'Refund policy', to: '/refund', words: 'refund return damaged replace' },
  { label: 'Affiliate program', to: '/affiliates', words: 'affiliate commission partner code earn creator' },
  { label: 'Rewards & membership', to: '/membership', words: 'rewards points membership vip tier' },
  { label: 'My account', to: '/account', words: 'account login sign in password orders' },
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
const compact = (s) => norm(s).replace(/\s+/g, '');

function score(q, fields) {
  // Name hits beat category/description hits; prefix beats substring. "bpc157"
  // and "bpc 157" both match "BPC-157".
  const [name, rest] = fields;
  const nq = norm(q), cq = compact(q);
  if (!nq) return 0;
  if (compact(name).startsWith(cq)) return 100;
  if (compact(name).includes(cq)) return 80;
  const words = nq.split(' ');
  if (words.every((w) => norm(name).includes(w))) return 60;
  if (words.every((w) => rest.includes(w))) return 30;
  return 0;
}

export default function SiteSearch({ open, onClose }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    setQ(''); setActive(0);
    const t = setTimeout(() => input.current?.focus(), 30);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); document.body.style.overflow = prev; };
  }, [open]);

  const results = useMemo(() => {
    const products = PRODUCTS.filter((p) => p.slug !== 'test-item')
      .map((p) => ({
        kind: 'product', p, to: `/product/${p.slug}`,
        s: score(q, [p.name, norm([getCategories(p).join(' '), p.short_description, (p.variants || []).map((v) => v.dose).join(' ')].join(' '))]),
      }))
      .filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 6);
    const pages = PAGES.map((pg) => ({ kind: 'page', pg, to: pg.to, s: score(q, [pg.label, pg.words]) }))
      .filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 3);
    return [...products, ...pages];
  }, [q]);

  // Nothing typed yet: show the best sellers so the box is never empty.
  const popular = useMemo(() => sortByPopularity(PRODUCTS.filter((p) => p.slug !== 'test-item')).slice(0, 5), []);
  const list = q.trim() ? results : popular.map((p) => ({ kind: 'product', p, to: `/product/${p.slug}` }));

  const go = (r) => { if (!r) return; onClose(); navigate(r.to); };
  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(list[active]); }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-start justify-center px-4 pt-[12vh]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
          role="dialog" aria-modal="true" aria-label="Search"
        >
          <motion.div
            initial={{ y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.2, 0.7, 0.3, 1] }}
            className="w-full max-w-xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 h-14 border-b border-border">
              <Search className="h-5 w-5 text-muted-foreground shrink-0" />
              <input
                ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
                placeholder="Search compounds, COAs, shipping…" aria-label="Search the site"
                className="flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <button onClick={onClose} aria-label="Close search" className="p-1.5 rounded-lg hover:bg-secondary"><X className="h-4 w-4" /></button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {!q.trim() && <p className="px-3 pt-2 pb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Popular</p>}
              {q.trim() && list.length === 0 && (
                <div className="px-3 py-8 text-center">
                  <p className="text-sm text-muted-foreground">No matches for “{q}”. Try a compound name like BPC-157.</p>
                  <button onClick={() => go({ to: '/catalog' })} className="mt-4 h-10 px-5 rounded-full bg-foreground text-background text-sm font-semibold hover:bg-primary transition-colors">See all products</button>
                </div>
              )}
              {list.map((r, i) => (
                <button
                  key={r.to} onMouseEnter={() => setActive(i)} onClick={() => go(r)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${i === active ? 'bg-secondary' : ''}`}
                >
                  {r.kind === 'product' ? (
                    <>
                      <div className="relative h-11 w-11 shrink-0 rounded-lg overflow-hidden bg-secondary">
                        <ProductVialImage image={r.p.image} name={r.p.name} className="absolute inset-0 h-full w-full" style={{ objectFit: 'cover' }} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[15px] truncate">{r.p.name}</p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground truncate">
                          {(r.p.variants || []).map((v) => v.dose).join(' · ')}
                        </p>
                      </div>
                      {r.p.price != null && <span className="text-sm font-bold shrink-0">{r.p.has_multiple ? 'from ' : ''}${r.p.price.toFixed(2)}</span>}
                    </>
                  ) : (
                    <>
                      <div className="h-11 w-11 shrink-0 rounded-lg bg-primary/10 grid place-items-center"><ArrowRight className="h-4 w-4 text-primary" /></div>
                      <p className="flex-1 font-semibold text-[15px]">{r.pg.label}</p>
                    </>
                  )}
                  {i === active && <CornerDownLeft className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
