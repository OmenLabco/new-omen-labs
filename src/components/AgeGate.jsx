import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import OmenLogo from './OmenLogo';

const STORAGE_KEY = 'omenlabs_age_verified';
const EXEMPT_PATHS = ['/terms', '/restricted'];

// Full-screen age check. Built phone-first for in-app browsers (TikTok,
// Instagram): it sits above every other layer (nav, promo bar, popups), fills
// the *dynamic* viewport so the app's own toolbar can't crop it, scrolls if a
// short screen needs it, and keeps both answers at the bottom where the thumb
// already is.
export default function AgeGate() {
  const [verified, setVerified] = useState(true); // assume true until we check (avoids flash)
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    try { setVerified(localStorage.getItem(STORAGE_KEY) === 'true'); } catch { setVerified(false); }
  }, []);

  const gated = !verified && !EXEMPT_PATHS.includes(location.pathname);

  // Stop the page behind from scrolling while the check is up.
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
      className="fixed inset-0 z-[1000] overflow-y-auto overscroll-contain bg-background"
    >
      <div
        className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6"
        style={{ paddingTop: 'max(28px, env(safe-area-inset-top))', paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <OmenLogo size={26} className="text-primary" />
          <span className="font-extrabold tracking-[0.18em] uppercase text-[15px]">Omen Labs</span>
        </div>

        {/* Question */}
        <div className="flex flex-1 flex-col justify-center py-10">
          <h1 id="agegate-title" className="text-[2.5rem] leading-[1.05] font-bold tracking-[-0.035em]">
            Are you 21 or older?
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
            Omen Labs sells laboratory research materials. You need to be 21 or older to enter.
          </p>
          <p className="mt-5 text-sm font-semibold text-foreground">
            For research use only. Not for human or animal consumption.
          </p>
        </div>

        {/* Answers, in thumb reach */}
        <div className="space-y-3">
          <button
            onClick={accept} autoFocus
            className="w-full h-14 rounded-full bg-primary text-primary-foreground text-[17px] font-semibold transition-colors hover:bg-foreground active:scale-[0.99]"
          >
            Yes, I’m 21 or older
          </button>
          <button
            onClick={decline}
            className="w-full h-14 rounded-full border border-border bg-card text-[17px] font-medium text-foreground transition-colors hover:bg-secondary active:scale-[0.99]"
          >
            No, I’m under 21
          </button>
          <p className="pt-3 text-[13px] leading-relaxed text-muted-foreground">
            By entering, you confirm you’re of legal age where you live and agree to our{' '}
            <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">terms of service</Link>.
            These products aren’t drugs, supplements or cosmetics, and no therapeutic claims are made.
          </p>
        </div>
      </div>
    </div>
  );
}
