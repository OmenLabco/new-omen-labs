import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Check, Award } from 'lucide-react';
import { getDiscountedPrice } from '@/lib/discountTiers';
import { computeBlackFriday, isBlackFriday, isBlackFridayEligible } from '@/data/blackFriday';
import { neutralCutoutFor } from '@/data/cutouts';
import { salePrice } from '@/data/salePrices';

// Total for q vials of one SKU, exactly as checkout will price it: Black Friday
// deal when it applies, otherwise the multi-vial tier.
function totalFor(sku, unit, q) {
  const sale = salePrice(sku);
  if (sale != null) return q * sale;
  const bf = computeBlackFriday([{ product_id: sku, quantity: q, price: unit }]);
  return bf.discount > 0 ? q * unit - bf.discount : q * getDiscountedPrice(unit, q);
}

// 1–n vials drawn side by side (transparent cutouts overlap like a lineup;
// plain renders fall back to small rounded tiles).
export function VialStack({ image, count = 1, size = 64 }) {
  const cut = neutralCutoutFor(image);
  const n = Math.min(count, 5);
  const w = size * 0.62;
  return (
    <div className="relative mx-auto" style={{ height: size, width: w + (n - 1) * w * 0.55 }}>
      {Array.from({ length: n }).map((_, i) => (
        <img
          key={i} src={cut || image} alt="" loading="lazy"
          className={cut ? 'absolute top-0 h-full w-auto object-contain drop-shadow-md' : 'absolute top-0 h-full rounded-lg object-cover border border-white shadow-sm'}
          style={{ left: i * w * 0.55, zIndex: n - Math.abs(i - (n - 1) / 2), width: cut ? undefined : w }}
        />
      ))}
    </div>
  );
}

export default function ProductBuyPanel({ product, variants, variantIdx, onVariant, vStatus, unavailable, onAdd }) {
  const [qty, setQty] = useState(1);
  const variant = variants[Math.min(variantIdx, variants.length - 1)] || {};
  const unit = Number(variant.price) || 0;
  const sku = `${product.id}_${variant.dose}`;
  const image = variant.image || product.image;
  const bf = isBlackFriday() && isBlackFridayEligible(sku);
  const peptide = product.category !== 'Lab Supplies';

  const cards = bf ? [1, 2, 3] : [1, 3, 5];
  const kitQty = 10;
  const kitTotal = totalFor(sku, unit, kitQty);
  const kitSave = Math.round((1 - kitTotal / (kitQty * unit)) * 100);
  const add = (q) => { if (!unavailable) onAdd(q, unit); };

  return (
    <div>
      {/* Dose */}
      <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-muted-foreground mb-2.5">Select size</p>
      <div className="flex flex-wrap gap-2 mb-4">
        {variants.map((v, i) => (
          <button
            key={v.dose}
            onClick={() => onVariant(i)}
            className={`min-w-[76px] h-11 px-5 rounded-full border text-[15px] font-semibold transition-colors ${i === variantIdx ? 'bg-foreground text-background border-foreground' : 'bg-card border-border hover:border-foreground/40'}`}
          >
            {v.dose}
          </button>
        ))}
      </div>

      {/* Quantity + add */}
      <div className="flex gap-3 mb-6">
        <div className="flex items-stretch rounded-full border border-border bg-card h-14 shrink-0 overflow-hidden">
          <button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity" className="w-11 grid place-items-center hover:bg-accent"><Minus className="h-4 w-4" /></button>
          <span className="w-8 grid place-items-center font-semibold tabular-nums">{qty}</span>
          <button onClick={() => setQty(qty + 1)} aria-label="Increase quantity" className="w-11 grid place-items-center hover:bg-accent"><Plus className="h-4 w-4" /></button>
        </div>
        <button
          onClick={() => add(qty)}
          disabled={!!unavailable}
          className="flex-1 h-14 rounded-full bg-foreground text-background font-bold text-[15px] hover:bg-primary transition-colors disabled:bg-secondary disabled:text-muted-foreground disabled:cursor-not-allowed"
        >
          {unavailable || <>Add to cart <span className="font-normal opacity-60 ml-1">${totalFor(sku, unit, qty).toFixed(2)}</span></>}
        </button>
      </div>

      {!unavailable && (
        <>
          {/* Stock up & save */}
          <p className="text-sm font-semibold mb-2.5">
            {bf ? 'BLACK FRIDAY' : 'STOCK UP & SAVE'} <span className="font-normal text-muted-foreground">— tap to add</span>
          </p>
          <div className="grid grid-cols-3 gap-2.5 mb-3">
            {cards.map((q) => {
              const t = totalFor(sku, unit, q);
              const list = q * unit;
              const save = Math.round((1 - t / list) * 100);
              return (
                <button key={q} onClick={() => add(q)} className="group rounded-2xl border border-transparent bg-secondary/50 hover:bg-card hover:border-primary/30 hover:shadow-md transition-all p-3 pt-4 text-center flex flex-col items-center active:scale-[0.98]">
                  <VialStack image={image} count={q} size={62} />
                  <p className="mt-2.5 text-sm font-semibold">{q} {q === 1 ? 'vial' : 'vials'}</p>
                  <p className="text-[17px] font-extrabold leading-tight">${t.toFixed(2)}</p>
                  {save > 0 && <p className="text-[12px] text-muted-foreground line-through">${list.toFixed(2)}</p>}
                  <p className="text-[11px] text-muted-foreground mt-0.5">${(t / q).toFixed(2)} / vial</p>
                  {save > 0 && (
                    <span className="mt-2 font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600">
                      {bf && q === 2 ? '2nd free' : `Save ${save}%`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Kit of 10 */}
          {peptide && (
            <button onClick={() => add(kitQty)} className="w-full flex items-center gap-4 rounded-2xl bg-[#0a0e1a] text-white p-4 mb-5 text-left hover:brightness-125 transition active:scale-[0.99]">
              <div className="h-16 w-16 shrink-0 rounded-xl bg-white/[0.06] grid place-items-center overflow-hidden">
                <VialStack image={image} count={5} size={44} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-lg font-bold leading-tight">Kit of 10</p>
                <span className="inline-block whitespace-nowrap mt-1 rounded-full bg-white text-[#0a0e1a] font-mono text-[10px] font-bold uppercase tracking-[0.15em] px-2.5 py-0.5">
                  {bf ? '60% off' : 'Special offer'}
                </span>
                <p className="text-[12px] text-white/60 mt-1">10 vials · ${(kitTotal / kitQty).toFixed(2)} / vial{bf ? ' · or mix 5 + 5' : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xl font-extrabold">${kitTotal.toFixed(2)}</p>
                {kitSave > 0 && <p className="text-[12px] text-white/50 line-through">${(kitQty * unit).toFixed(2)}</p>}
              </div>
              <span className="h-10 w-10 shrink-0 grid place-items-center rounded-full bg-white text-[#0a0e1a] text-xl font-semibold">+</span>
            </button>
          )}
        </>
      )}

      {/* Rewards */}
      <div className="flex items-center justify-between text-[13px] mb-5">
        <span className="inline-flex items-center gap-2 text-muted-foreground"><Award className="h-4 w-4" /> Earn 1 pt per $1 · 100 pts = $5 off</span>
        <Link to="/account" className="font-semibold hover:text-primary">Rewards →</Link>
      </div>

      {/* Spec tiles */}
      <div className="grid grid-cols-3 rounded-2xl border border-border bg-card divide-x divide-border overflow-hidden mb-4">
        {[
          ['Purity', product.purity ? `≥${product.purity}% HPLC` : '—'],
          ['Form', peptide ? 'Lyophilized' : 'Liquid'],
          ['COA', variant.coa ? 'On file' : 'Pending'],
        ].map(([k, v]) => (
          <div key={k} className="p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{k}</p>
            <p className="mt-1 text-[15px] font-semibold">{v}</p>
          </div>
        ))}
      </div>

      {/* Checks + stock */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] text-muted-foreground mb-3">
        {/* Only claim testing where a COA actually exists. */}
        {[...(variant.coa ? ['Third-party tested', 'COA on file'] : ['COA in progress']), 'Free shipping over $150', 'Ships with UPS tracking'].map((t) => (
          <span key={t} className="inline-flex items-center gap-2"><Check className="h-3.5 w-3.5 text-foreground" /> {t}</span>
        ))}
      </div>
      {vStatus && !unavailable && (
        <p className="inline-flex items-center gap-2 text-[14px] font-medium">
          <span className={`h-2 w-2 rounded-full ${vStatus.key === 'low' ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
          {vStatus.key === 'low' ? `Low stock — only ${vStatus.left} left` : 'In stock'}
        </p>
      )}
    </div>
  );
}
