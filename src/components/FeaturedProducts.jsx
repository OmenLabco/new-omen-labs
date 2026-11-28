import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, TrendingUp } from 'lucide-react';
import ProductVialImage from './ProductVialImage';
import { getFeaturedProducts } from '@/data/products';
import QuickAddButton from './QuickAddButton';
import { getStock, productStatus } from '@/lib/stockApi';

const products = getFeaturedProducts();
const top3 = products.slice(0, 3);
const rest = products.slice(3, 9);

export default function FeaturedProducts() {
  const [stock, setStock] = useState({});
  useEffect(() => { getStock().then(setStock).catch(() => {}); }, []);
  if (products.length === 0) return null;
  const soldOutOf = (p) => {
    const s = productStatus(p, stock);
    return s ? s.key === 'out' : (p.in_stock === false && !p.coming_soon);
  };

  return (
    <section className="py-24 md:py-36 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="flex flex-col md:flex-row items-start md:items-end justify-between mb-10 md:mb-14 gap-5"
        >
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="h-px w-8 bg-primary" />
              <span className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary">
                Most Researched
              </span>
            </div>
            <h2 className="text-3xl md:text-4xl xl:text-5xl font-bold tracking-[-0.03em] text-foreground">
              Top Compounds
            </h2>
            <p className="mt-2 text-sm text-muted-foreground flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              Ranked by researcher demand this month
            </p>
          </div>
          <Link
            to="/catalog"
            className="group inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors border border-border hover:border-black/20 px-5 py-2.5 rounded-xl hover:bg-black/[0.04]"
          >
            View All Compounds
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </motion.div>

        {/* ===== Top 3 — equal cards, same family as the catalog grid ===== */}
        <div className="hidden md:grid grid-cols-3 gap-5">
          {top3.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
            >
              <div className="card-lift group relative flex h-full flex-col rounded-3xl bg-secondary/40 overflow-hidden">
                <Link to={`/product/${p.slug}`} aria-label={p.name} className="absolute inset-0 z-[1] rounded-3xl" />
                <div className="relative aspect-[4/3.4] overflow-hidden rounded-3xl">
                  <ProductVialImage image={p.image} name={p.name} className="absolute inset-0 h-full w-full group-hover:scale-[1.04] transition-transform duration-700" style={{ objectFit: 'cover' }} />
                  <span className="absolute top-4 left-4 font-mono text-[11px] tracking-[0.2em] px-2.5 py-1 rounded-full bg-white/85 backdrop-blur text-foreground">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {i === 0 && (
                    <span className="absolute top-4 right-4 font-mono text-[10px] uppercase tracking-[0.18em] px-2.5 py-1 rounded-full bg-foreground text-background">
                      Best seller
                    </span>
                  )}
                </div>
                <div className="p-5 flex flex-col flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold tracking-tight group-hover:text-primary transition-colors">{p.name}</h3>
                      <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground truncate">{p.category}</p>
                    </div>
                    <p className="text-right shrink-0">
                      {p.has_multiple && <span className="block text-[10px] text-muted-foreground leading-none">From</span>}
                      <span className="text-xl font-extrabold">${p.price?.toFixed(2)}</span>
                    </p>
                  </div>
                  <div className="mt-auto pt-4">
                    <QuickAddButton product={p} stock={stock} soldOut={soldOutOf(p)} awaitingCoa={!!p.awaiting_coa} />
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        {/* ===== Top 3 — list (mobile) ===== */}
        <div className="md:hidden flex flex-col gap-2.5">
          {top3.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}>
              <div className="card-lift group relative flex items-center gap-3 rounded-2xl bg-secondary/40 p-2.5">
                <Link to={`/product/${p.slug}`} aria-label={p.name} className="absolute inset-0 z-[1] rounded-2xl" />
                <div className="relative h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-secondary">
                  <ProductVialImage image={p.image} name={p.name} className="absolute inset-0 h-full w-full" style={{ objectFit: 'cover' }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">
                    {String(i + 1).padStart(2, '0')}{i === 0 && <span className="ml-2 uppercase text-foreground">· Best seller</span>}
                  </p>
                  <p className="font-bold text-[15px] truncate group-hover:text-primary transition-colors">{p.name}</p>
                  <p className="text-[13px] font-bold">
                    {p.has_multiple && <span className="text-[10px] font-normal text-muted-foreground">from </span>}${p.price?.toFixed(2)}
                  </p>
                </div>
                <QuickAddButton product={p} stock={stock} soldOut={soldOutOf(p)} awaitingCoa={!!p.awaiting_coa} size="icon" />
              </div>
            </motion.div>
          ))}
        </div>

        {/* The rest — compact swipe strip */}
        {rest.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 }}
            className="mt-8 md:mt-10"
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground mb-4">
              Trending in the lab
            </p>
            <div className="flex gap-3 overflow-x-auto snap-x pt-3 pb-4 -mx-4 px-4 sm:mx-0 sm:px-2 sm:-mx-2 scrollbar-none">
              {rest.map((product) => (
                <div
                  key={product.id}
                  className="card-lift group relative shrink-0 w-44 sm:w-48 snap-start rounded-2xl border border-border bg-card overflow-hidden hover:border-primary/30"
                >
                  <Link to={`/product/${product.slug}`} aria-label={product.name} className="absolute inset-0 z-[1] rounded-2xl" />
                  <div className="relative aspect-square overflow-hidden">
                    <ProductVialImage
                      image={product.image}
                      name={product.name}
                      className="absolute inset-0 h-full w-full"
                      style={{ objectFit: 'cover' }}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#05070d]/90 to-transparent pointer-events-none" />
                  </div>
                  <div className="p-3.5">
                    <p className="text-sm font-semibold leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-primary transition-colors">{product.name}</p>
                    <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground truncate">{product.category}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="text-sm font-bold">
                        {product.has_multiple && <span className="text-[11px] font-normal text-muted-foreground">from </span>}
                        ${product.price?.toFixed(2)}
                      </p>
                    </div>
                    <div className="mt-2.5">
                      <QuickAddButton product={product} stock={stock} soldOut={soldOutOf(product)} awaitingCoa={!!product.awaiting_coa} size="xs" />
                    </div>
                  </div>
                </div>
              ))}
            </div>

          </motion.div>
        )}
      </div>
    </section>
  );
}
