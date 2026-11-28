import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import OmenLogo from './OmenLogo';

const STORAGE_KEY = 'omenlabs_age_verified';
const EXEMPT_PATHS = ['/terms', '/restricted'];

// The age check is the first screen most TikTok/Instagram visitors see, so it
// is set in the brand's own world rather than a generic form: real Omen vials
// drift around the edges, the hex mark sits on a solid badge, and the card ends
// in the same black label strip printed on every vial.
//
// Phone-first for in-app browsers: above every other layer, fills the dynamic
// viewport (toolbars come and go), scrolls on very short screens, answers in
// thumb reach. Vials are ~20 KB webp copies (public/agegate) so it loads fast.
// Corner vials float IN FRONT of the card's corners (empty space on a phone);
// the blurred ones sit behind for depth. Positions are relative to the card.
const FRONT = [
  { src: 'bpc-157', style: { left: '-26px', top: '-46px' }, r: -18, h: 128, d: 7, dl: 0 },
  { src: 'glp-rt-10mg', style: { right: '-22px', top: '-40px' }, r: 16, h: 120, d: 8, dl: 1.2 },
  { src: 'tirzepatide', style: { left: '-34px', bottom: '-92px' }, r: 16, h: 104, d: 7.5, dl: 0.6 },
  { src: 'ghk-cu', style: { right: '-30px', bottom: '-96px' }, r: -18, h: 108, d: 8.5, dl: 1.8 },
];
const vialStyle = (v) => ({
  ...v.style,
  height: v.h,
  '--r': `${v.r}deg`,
  filter: `${v.b ? `blur(${v.b}px) ` : ''}drop-shadow(0 16px 20px rgba(20,40,110,.22))`,
  animationDuration: `${v.d}s`,
  animationDelay: `-${v.dl}s`,
});

export default function AgeGate() {
  const [verified, setVerified] = useState(true); // assume true until we check (avoids flash)
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    try { setVerified(localStorage.getItem(STORAGE_KEY) === 'true'); } catch { setVerified(false); }
  }, []);

  const gated = !verified && !EXEMPT_PATHS.includes(location.pathname);

  useEffect(() => {
    if (!gated) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [gated]);

  const accept = () => {
    try { localStorage.setItem(STORAGE_KEY, 'true'); } catch {}
    setVerified(true);
  };
  const decline = () => navigate('/restricted');

  if (!gated) return null;

  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="agegate-title"
      className="fixed inset-0 z-[1000] overflow-y-auto overscroll-contain"
      style={{ background: 'radial-gradient(120% 80% at 50% 45%, #fdfdff 0%, #f0f4fd 55%, #dde7fa 100%)' }}
    >
      {/* Floating vials (decorative) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 hex-grid opacity-60" />
      </div>

      <div
        className="relative mx-auto flex min-h-[100dvh] w-full max-w-[400px] flex-col items-center justify-center px-7"
        style={{ paddingTop: 'max(50px, env(safe-area-inset-top))', paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
      >
       <div className="relative w-full">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
          {FRONT.map((v) => (
            <img key={v.src} src={`/agegate/${v.src}.webp`} alt="" className="gate-vial absolute" style={vialStyle(v)} />
          ))}
        </div>
        <div className="relative z-[1] w-full overflow-hidden rounded-[28px] bg-white shadow-[0_1px_2px_rgba(15,23,60,.06),0_12px_28px_-10px_rgba(15,23,60,.18),0_40px_80px_-30px_rgba(30,50,140,.35)]">
          <div className="px-6 pt-7 pb-6 text-center">
            {/* Hex mark on a solid badge, like an app icon */}
            <div className="mx-auto grid h-[68px] w-[68px] place-items-center rounded-[20px] bg-gradient-to-b from-[#1b2a5c] to-[#0a0f24] shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_10px_22px_-8px_rgba(10,15,36,.55)]">
              <OmenLogo size={40} className="text-white" />
            </div>

            <h1 id="agegate-title" className="mt-5 text-[28px] leading-[1.1] font-bold tracking-[-0.03em]">
              Are you 21 or older?
            </h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground">
              Omen Labs sells laboratory research materials to adults 21 and over.
            </p>

            <div className="mt-6 space-y-2.5">
              <button
                onClick={accept}
                className="w-full h-[54px] rounded-full bg-primary text-primary-foreground text-[16px] font-semibold transition-colors hover:bg-[#0a0f24] active:scale-[0.99]"
              >
                Yes, I’m 21 or older
              </button>
              <button
                onClick={decline}
                className="w-full h-[54px] rounded-full border border-border bg-white text-[16px] font-medium transition-colors hover:bg-secondary active:scale-[0.99]"
              >
                No, I’m under 21
              </button>
            </div>
          </div>

          {/* Same black label strip as the vials */}
          <div className="bg-[#0b0d12] px-6 py-3.5 text-white">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/90">Research use only</span>
              <OmenLogo size={14} className="text-white/50 shrink-0" />
            </div>
            <div className="mt-2 h-px bg-white/25" />
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/60">Not for human or animal consumption</p>
          </div>
        </div>
       </div>

        <p className="relative z-[3] mt-[78px] px-7 text-center text-[11.5px] leading-relaxed text-muted-foreground">
          By entering, you confirm you’re of legal age where you live and agree to our{' '}
          <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">terms of service</Link>.
          These products aren’t drugs, supplements or cosmetics, and no therapeutic claims are made.
        </p>
      </div>
    </div>
  );
}
