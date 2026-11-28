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

// All ten vials of a kit standing in an open box: a back row of five sits a
// little higher and dimmer behind the front row, so it reads as a 2 x 5 tray
// rather than a lineup. Uses the neutral-glass cutout of the selected dose.
export function KitTray({ image, width = 140 }) {
  const cut = neutralCutoutFor(image) || image;
  const vw = width / 4.3;            // one front-row vial's width
  const vh = vw * 1.6;               // cutouts are ~5:8
  const back = vh * 0.4;             // how far up the back row sits
  const row = (scale, dy, dim, z, shift) => {
    const w = vw * scale, step = (width - vw) / 4;
    return Array.from({ length: 5 }).map((_, i) => (
      <img
        key={`${z}-${i}`} src={cut} alt="" loading="lazy"
        className="absolute object-contain"
        style={{
          left: shift + i * step, bottom: dy, width: w, height: vh * scale, zIndex: z,
          filter: `brightness(${dim}) drop-shadow(0 6px 8px rgba(0,0,0,.5))`,
        }}
      />
    ));
  };
  return (
    <div className="relative shrink-0" style={{ width, height: vh + back + 8 }}>
      {/* the open box the vials stand in */}
      <div className="absolute -inset-x-2 bottom-0 rounded-2xl bg-gradient-to-b from-white/[0.12] to-white/[0.02] ring-1 ring-white/10" style={{ height: vh * 0.62 }} />
      {/* back row staggered half a vial so all ten show, like a real 2 x 5 tray */}
      {row(0.84, back, 0.7, 1, vw * 0.48)}
      {row(1, 6, 1, 2, 0)}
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
            <button onClick={() => add(kitQty)} className="group relative w-full overflow-hidden flex items-center gap-4 sm:gap-5 rounded-2xl bg-[#0a0e1a] text-white px-4 sm:px-5 py-4 mb-5 text-left transition hover:shadow-xl hover:shadow-primary/10 active:scale-[0.99]">
              {/* soft blue light behind the tray */}
              <div className="pointer-events-none absolute -left-10 top-1/2 -translate-y-1/2 h-40 w-56 rounded-full bg-primary/25 blur-3xl" />
              <div className="relative transition-transform duration-500 group-hover:-translate-y-0.5">
                <KitTray image={image} width={132} />
              </div>
              <div className="relative flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-lg font-bold leading-tight">Kit of 10</p>
                  <span className="whitespace-nowrap rounded-full bg-white text-[#0a0e1a] font-mono text-[10px] font-bold uppercase tracking-[0.15em] px-2 py-0.5">
                    {bf ? '60% off' : kitSave > 0 ? `Save ${kitSave}%` : 'Special offer'}
                  </span>
                </div>
                <p className="text-[12px] text-white/60 mt-1">${(kitTotal / kitQty).toFixed(2)} / vial{bf ? ', or mix 5 + 5' : ''}</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <p className="text-xl font-extrabold">${kitTotal.toFixed(2)}</p>
                  {kitSave > 0 && <p className="text-[12px] text-white/45 line-through">${(kitQty * unit).toFixed(2)}</p>}
                </div>
              </div>
              <span className="relative h-10 w-10 shrink-0 grid place-items-center rounded-full bg-white text-[#0a0e1a] text-xl font-semibold transition-colors group-hover:bg-primary group-hover:text-white">+</span>
            </button>
          )}
        </>
      )}

      {/* Rewards */}
      <div className="flex items-center justify-between text-[13px] mb-5">
        <span className="inline-flex items-center gap-2 text-muted-foreground"><Award className="h-4 w-4" /> Earn 1 point per $1. 100 points = $5 off.</span>
        <Link to="/account" className="font-semibold hover:text-primary">Rewards →</Link>
      </div>

      {/* Spec tiles */}
      {/* Lab supplies (bac water) don't carry a COA, so they get their own facts. */}
      <div className="grid grid-cols-3 rounded-2xl border border-border bg-card divide-x divide-border overflow-hidden mb-4">
        {(peptide ? [
          ['Purity', product.purity ? `≥${product.purity}% HPLC` : '—'],
          ['Form', 'Lyophilized'],
          ['COA', variant.coa ? 'On file' : 'Pending'],
        ] : [
          ['Size', variant.dose || '—'],
          ['Form', 'Liquid'],
          ['Contains', '0.9% benzyl alcohol'],
        ]).map(([k, v]) => (
          <div key={k} className="p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{k}</p>
            <p className="mt-1 text-[15px] font-semibold">{v}</p>
          </div>
        ))}
      </div>

      {/* Checks + stock */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] text-muted-foreground mb-3">
        {/* Only claim testing where a COA actually exists. */}
        {[...(!peptide ? [] : variant.coa ? ['Third-party tested', 'COA on file'] : ['COA in progress']), 'Free shipping over $150', 'Ships with UPS tracking'].map((t) => (
          <span key={t} className="inline-flex items-center gap-2"><Check className="h-3.5 w-3.5 text-foreground" /> {t}</span>
        ))}
      </div>
      {vStatus && !unavailable && (
        <p className="inline-flex items-center gap-2 text-[14px] font-medium">
          <span className={`h-2 w-2 rounded-full ${vStatus.key === 'low' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {vStatus.key === 'low' ? `Low stock — only ${vStatus.left} left` : 'In stock'}
        </p>
      )}
    </div>
  );
}
