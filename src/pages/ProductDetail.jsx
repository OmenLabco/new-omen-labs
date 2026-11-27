import { useState, useMemo, useEffect } from 'react';
import { useParams, Link, useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Shield, FileCheck, Thermometer, Plus, Minus, Check, Tag, Gift } from 'lucide-react';
import OmenLogo from '../components/OmenLogo';
import { PRODUCTS, getProductBySlug } from '@/data/products';
import { cart } from '@/lib/cart';
import ProductVialImage from '../components/ProductVialImage';
import BundlesSection from '../components/BundlesSection';
import BlackFridayBanner from '../components/BlackFridayBanner';
import { Button } from '@/components/ui/button';
import PurityBadge from '../components/PurityBadge';
import { DISCOUNT_TIERS, getDiscountPct, getDiscountedPrice } from '../lib/discountTiers';
import { getStock, stockStatus, notifyRestock } from '../lib/stockApi';

export default function ProductDetail() {
  const { slug } = useParams();
  const { loadCart } = useOutletContext();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [variantIdx, setVariantIdx] = useState(0);
  const [stock, setStock] = useState({});
  useEffect(() => { getStock().then(setStock); }, []);

  // Restock notify (for sold-out doses)
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [notifyDone, setNotifyDone] = useState(false);
  const [notifyErr, setNotifyErr] = useState('');
  useEffect(() => { setNotifyDone(false); setNotifyErr(''); }, [variantIdx]);

  const product = useMemo(() => getProductBySlug(slug), [slug]);
  const pairedProducts = useMemo(
    () => product ? PRODUCTS.filter(p => product.paired_products?.includes(p.name)) : [],
    [product]
  );

  const variants = product?.variants || [];
  const variant = variants[Math.min(variantIdx, variants.length - 1)] || { dose: '', price: product?.price || 0 };
  const basePrice = variant.price || 0;

  const discountPct = getDiscountPct(quantity);
  const discountedUnitPrice = product ? getDiscountedPrice(basePrice, quantity) : 0;
  const vStatus = product ? stockStatus(stock[`${product.id}_${variant.dose}`]) : null;
  // Live stock wins once a dose is tracked; otherwise fall back to the static flag.
  const soldOut = vStatus ? vStatus.key === 'out' : (!!product && product.in_stock === false && !product.coming_soon);
  // Visible but not purchasable — priced/in-stock but still awaiting a COA.
  const awaitingCoa = !!product?.awaiting_coa;

  const handleNotify = async (e) => {
    e.preventDefault(); setNotifyErr(''); setNotifyBusy(true);
    try {
      await notifyRestock({ sku: `${product.id}_${variant.dose}`, email: notifyEmail, product_name: `${product.name} ${variant.dose}`, slug: product.slug });
      setNotifyDone(true);
    } catch (err) { setNotifyErr(err.message); } finally { setNotifyBusy(false); }
  };

  const handleAddToCart = () => {
    if (product.coming_soon || soldOut || awaitingCoa) return;
    cart.add({
      product_id: `${product.id}_${variant.dose}`,
      product_name: `${product.name} ${variant.dose}`,
      quantity,
      price: discountedUnitPrice,
    });
    setAdded(true);
    loadCart();
    setTimeout(() => setAdded(false), 2000);
  };

  // One-tap add for a "Frequently Paired" compound — drops its default (first,
  // in-stock) variant straight into the cart without leaving this page.
  const [pairedAdded, setPairedAdded] = useState({});
  const defaultVariant = (p) => p.variants?.find((v) => v.price != null) || p.variants?.[0];
  const pairedSoldOut = (p, v) => v && stockStatus(stock[`${p.id}_${v.dose}`])?.key === 'out';
  const addPaired = (p) => {
    const v = defaultVariant(p);
    if (!p || p.coming_soon || p.awaiting_coa || !v || v.price == null || pairedSoldOut(p, v)) return;
    cart.add({
      product_id: `${p.id}_${v.dose}`,
      product_name: `${p.name} ${v.dose}`,
      quantity: 1,
      price: v.price,
    });
    loadCart();
    setPairedAdded((s) => ({ ...s, [p.id]: true }));
    setTimeout(() => setPairedAdded((s) => ({ ...s, [p.id]: false })), 1800);
  };

  if (!product) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Compound not found.</p>
        <Button asChild variant="outline">
          <Link to="/catalog">Return to Catalog</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-24 pb-28 md:py-20 lg:pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Back */}
        <Link to="/catalog" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-5 lg:mb-8">
          <ArrowLeft className="h-4 w-4" />
          Back to Catalog
        </Link>

        {/* Deals cover peptides only — not lab supplies, not awaiting-COA items. */}
        {product.category !== 'Lab Supplies' && !product.awaiting_coa && <BlackFridayBanner compact />}

        {/* Mobile title (shows above the image; desktop title lives in right column) */}
        <div className="lg:hidden mb-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            {product.category}
          </span>
          <div className="mt-1.5 flex items-start justify-between gap-3">
            <h1 className="text-3xl font-bold tracking-tight">{product.name}</h1>
            <PurityBadge purity={product.purity} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-20">
          {/* Left - Sticky Image + Cart */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="aspect-square rounded-2xl overflow-hidden relative" style={{background:'radial-gradient(circle at 50% 42%, #ffffff, #e9ecf2)'}}
            >
              <ProductVialImage
                image={variant.image || product.image}
                name={product.name}
                className="w-full h-full"
              />
              {/* Logo watermark */}
              <div className="absolute bottom-4 right-4 opacity-25 flex items-center gap-2">
                <OmenLogo size={22} className="text-foreground" />
                <span className="font-semibold text-foreground text-[11px] tracking-[0.18em] uppercase">OMEN LABS</span>
              </div>
            </motion.div>

            {/* Add to cart */}
            <div className="mt-5 lg:mt-8 p-4 sm:p-6 border border-border rounded-2xl">
              {/* Price */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  {product.coming_soon ? (
                    <span className="text-2xl font-bold text-muted-foreground">Coming Soon</span>
                  ) : (
                    <>
                      <span className="text-3xl font-bold">${discountedUnitPrice.toFixed(2)}</span>
                      {discountPct > 0 && (
                        <span className="text-lg text-muted-foreground line-through">${basePrice.toFixed(2)}</span>
                      )}
                    </>
                  )}
                </div>
                <span className="hidden lg:block"><PurityBadge purity={product.purity} /></span>
              </div>

              {/* Live stock status for the selected dose */}
              {!product.coming_soon && vStatus && (
                <div className={`mb-4 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${vStatus.key === 'out' ? 'bg-red-500/10 text-red-600' : vStatus.key === 'low' ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${vStatus.key === 'out' ? 'bg-red-500' : vStatus.key === 'low' ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                  {vStatus.key === 'out' ? 'Sold out' : vStatus.key === 'low' ? `${vStatus.label} — only ${vStatus.left} left` : 'In stock'}
                </div>
              )}

              {/* Rewards */}
              {!product.coming_soon && discountedUnitPrice > 0 && (
                <p className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Gift className="h-3.5 w-3.5 text-primary" />
                  Earn <span className="font-semibold text-foreground">{Math.floor(discountedUnitPrice * quantity)} points</span> on this order · <span className="text-foreground font-medium">2×</span> as an Omen VIP
                </p>
              )}

              {/* Dose selector */}
              {!product.coming_soon && variants.length > 1 && (
                <div className="mb-5">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground block mb-2">Size</span>
                  <div className="flex gap-2 flex-wrap">
                    {variants.map((v, i) => (
                      <button
                        key={v.dose}
                        onClick={() => setVariantIdx(i)}
                        className={`px-4 py-2 rounded-xl border text-sm font-medium transition-colors ${
                          i === variantIdx
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border text-muted-foreground hover:text-foreground hover:border-black/20'
                        }`}
                      >
                        {v.dose} — ${v.price.toFixed(2)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Active discount badge */}
              {discountPct > 0 && (
                <div className="mb-4 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 w-fit">
                  <Tag className="h-3 w-3 text-emerald-500" />
                  <span className="font-mono text-[11px] text-emerald-600 uppercase tracking-wider">
                    {discountPct}% multi-vial discount applied
                  </span>
                </div>
              )}

              {/* Discount tier chips */}
              <div className="flex gap-2 mb-5 flex-wrap">
                {[...DISCOUNT_TIERS].reverse().map((tier) => (
                  <div
                    key={tier.minQty}
                    className={`px-2.5 py-1 rounded-full border font-mono text-[10px] uppercase tracking-widest transition-colors ${
                      quantity >= tier.minQty
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    {tier.label}: {tier.pct}% off
                  </div>
                ))}
              </div>

              {/* Quantity */}
              <div className="flex items-center gap-4 mb-4">
                <span className="text-sm text-muted-foreground">Quantity</span>
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-sm w-8 text-center">{quantity}</span>
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Subtotal */}
              {quantity > 1 && (
                <div className="flex items-center justify-between mb-4 font-mono text-[11px] text-muted-foreground border-t border-border pt-4">
                  <span>Subtotal ({quantity} vials)</span>
                  <span className="text-foreground font-semibold">${(discountedUnitPrice * quantity).toFixed(2)}</span>
                </div>
              )}

              <Button
                onClick={handleAddToCart}
                className="w-full h-12 text-sm font-medium tracking-wide"
                disabled={added || product.coming_soon || soldOut || awaitingCoa}
              >
                {product.coming_soon ? (
                  'Coming Soon'
                ) : awaitingCoa ? (
                  'Currently Unavailable'
                ) : soldOut ? (
                  'Sold Out'
                ) : added ? (
                  <>
                    <Check className="mr-2 h-4 w-4" />
                    Added to Protocol
                  </>
                ) : (
                  'Add to Cart'
                )}
              </Button>

              {awaitingCoa && (
                <p className="mt-3 text-xs text-amber-600 text-center">
                  Awaiting its Certificate of Analysis — available to order as soon as third-party lab results are in.
                </p>
              )}

              {(soldOut || awaitingCoa) && !product.coming_soon && (
                <div className="mt-4 rounded-xl border border-border bg-secondary/30 p-4">
                  {notifyDone ? (
                    <p className="text-sm text-emerald-600 flex items-center gap-2"><Check className="h-4 w-4 shrink-0" /> You're on the list — we'll email you the moment it's available.</p>
                  ) : (
                    <form onSubmit={handleNotify}>
                      <p className="text-sm font-medium mb-2">{awaitingCoa ? 'Notify me when it’s available' : 'Notify me when it’s back in stock'}</p>
                      <div className="flex gap-2">
                        <input type="email" required value={notifyEmail} onChange={(e) => setNotifyEmail(e.target.value)} placeholder="you@email.com"
                          className="flex-1 h-11 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                        <Button type="submit" disabled={notifyBusy} variant="outline" className="h-11 px-5">{notifyBusy ? '…' : 'Notify me'}</Button>
                      </div>
                      {notifyErr && <p className="text-xs text-destructive mt-1.5">{notifyErr}</p>}
                    </form>
                  )}
                </div>
              )}

              {variant.coa ? (
                <a href={variant.coa} target="_blank" rel="noopener noreferrer"
                  className="mt-4 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-primary/30 bg-primary/[0.08] hover:bg-primary/[0.14] transition-colors">
                  <FileCheck className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-[11px] font-semibold text-foreground">View Certificate of Analysis (COA) — {variant.dose}</span>
                </a>
              ) : (
                <div className="mt-4 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-primary/20 bg-primary/[0.05]">
                  <FileCheck className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-[11px] text-foreground">Certificate of Analysis (COA) coming soon for every product</span>
                </div>
              )}
              <p className="mt-3 font-mono text-[10px] text-destructive text-center uppercase tracking-wider">
                For Research Use Only
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground text-center leading-relaxed">
                Intended for research and identification purposes only. Not for human dosing, injections,
                or ingestion. For laboratory, academic, or institutional research — not for human or animal consumption.
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-muted-foreground text-center uppercase tracking-wider">
                All sales are final — see Refund Policy for exceptions
              </p>
            </div>
          </div>

          {/* Right - Details */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <div className="hidden lg:block">
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">
                {product.category}
              </span>
              <h1 className="mt-4 text-4xl md:text-5xl font-bold tracking-tight">
                {product.name}
              </h1>
            </div>

            {product.sequence && (
              <p className="mt-4 hidden lg:block font-mono text-[11px] text-muted-foreground break-all leading-relaxed opacity-40">
                {product.sequence}
              </p>
            )}

            {/* Specs */}
            <div className="mt-2 lg:mt-10 space-y-0">
              {[
                { label: 'Molecular Weight', value: product.molecular_weight },
                { label: 'Purity', value: `≥${product.purity}%` },
                { label: 'Storage', value: product.storage },
                { label: 'Dosage', value: product.dosage },
              ].filter(s => s.value).map((spec) => (
                <div key={spec.label} className="flex items-center justify-between py-4 border-b border-border">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    {spec.label}
                  </span>
                  <span className="text-sm font-medium">{spec.value}</span>
                </div>
              ))}
            </div>

            {/* Description */}
            {product.description && (
              <div className="mt-10">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-4">
                  Research Summary
                </h3>
                <p className="text-sm text-muted-foreground leading-[1.8]">
                  {product.description}
                </p>
              </div>
            )}

            {/* COA */}
            <div className="mt-10 p-5 rounded-2xl border border-primary/20 bg-primary/[0.02]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                    <FileCheck className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Certificate of Analysis (COA)</p>
                    <p className="text-[12px] text-muted-foreground">
                      {variant.coa
                        ? `HPLC COA available for ${product.name} ${variant.dose}.`
                        : 'Coming soon — a full HPLC COA will be provided for every product.'}
                    </p>
                  </div>
                </div>
                {variant.coa && (
                  <a href={variant.coa} target="_blank" rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-semibold hover:bg-primary/90 transition-colors">
                    View COA
                  </a>
                )}
              </div>
            </div>

            {/* Paired Products */}
            {pairedProducts.length > 0 && (
              <div className="mt-12">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-6">
                  Frequently Paired Compounds
                </h3>
                <div className="space-y-3">
                  {pairedProducts.map((p) => {
                    const v = defaultVariant(p);
                    const canAdd = !p.coming_soon && !p.awaiting_coa && v && v.price != null && !pairedSoldOut(p, v);
                    const isAdded = pairedAdded[p.id];
                    return (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-border hover:border-primary/20 hover:bg-primary/[0.02] transition-all"
                      >
                        <Link to={`/product/${p.slug}`} className="flex items-center gap-3 min-w-0 flex-1 group/pair">
                          <div className="h-12 w-12 shrink-0 rounded-lg overflow-hidden bg-secondary">
                            <ProductVialImage image={p.image} name={p.name} style={{ objectFit: 'cover' }} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate group-hover/pair:text-primary transition-colors">{p.name}</p>
                            <p className="font-mono text-[10px] text-muted-foreground truncate">
                              {p.price != null ? `$${p.price.toFixed(2)}${p.has_multiple ? '+' : ''}` : 'TBA'}{v?.dose ? ` · ${v.dose}` : ''}
                            </p>
                          </div>
                        </Link>
                        {canAdd ? (
                          <button
                            type="button"
                            onClick={() => addPaired(p)}
                            aria-label={`Add ${p.name} to cart`}
                            className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold transition-colors ${isAdded ? 'bg-emerald-500 text-white' : 'bg-foreground text-background hover:bg-primary'}`}
                          >
                            {isAdded ? <><Check className="h-3.5 w-3.5" /> Added</> : <><Plus className="h-3.5 w-3.5" /> Add</>}
                          </button>
                        ) : (
                          <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground px-2">
                            {p.coming_soon ? 'Soon' : p.awaiting_coa ? 'Unavailable' : 'Sold out'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* Bundle & Save — bundles that include this compound (hidden if none) */}
        <div className="mt-14">
          <BundlesSection
            stock={stock}
            productId={product.id}
            heading="Bundle & Save"
            subtitle={`Get ${product.name} in a set with commonly-paired compounds and save 5–10%.`}
          />
        </div>

      </div>

      {/* Mobile sticky buy bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 frosted border-t border-black/[0.08] px-4 py-3"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground truncate">
              {product.name}{variant.dose ? ` · ${variant.dose}` : ''}{quantity > 1 ? ` × ${quantity}` : ''}
            </p>
            <p className="text-lg font-bold leading-tight">
              {product.coming_soon ? 'TBA' : `$${(discountedUnitPrice * quantity).toFixed(2)}`}
            </p>
          </div>
          <Button
            onClick={handleAddToCart}
            disabled={added || product.coming_soon || soldOut || awaitingCoa}
            className="flex-1 h-12 text-sm font-semibold tracking-wide"
          >
            {product.coming_soon ? 'Coming Soon' : awaitingCoa ? 'Unavailable' : soldOut ? 'Sold Out' : added ? (
              <><Check className="mr-2 h-4 w-4" /> Added</>
            ) : (
              'Add to Cart'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}