import { Component, useEffect, useState } from 'react';
import { ArrowUp, Eye, EyeOff } from 'lucide-react';

// "Skip to content": invisible until focused with Tab, so keyboard and
// screen-reader users can jump past the navbar.
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[300] focus:rounded-full focus:bg-foreground focus:text-background focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold"
    >
      Skip to content
    </a>
  );
}

// Floating back-to-top arrow, shown once the visitor is well down the page.
// Bottom-left so it never collides with the support button (bottom-right);
// hidden on phones on product pages, where the sticky Add to Cart bar lives.
export function BackToTop({ hideOnMobile = false }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 900);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Back to top"
      className={`fixed bottom-6 left-5 z-[90] h-11 w-11 rounded-full bg-card/90 backdrop-blur border border-border shadow-lg grid place-items-center transition-all duration-300 hover:bg-foreground hover:text-background ${hideOnMobile ? 'hidden md:grid' : ''} ${show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'}`}
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}

// Password field with a show/hide eye.
export function PasswordInput({ className = '', ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={shown ? 'text' : 'password'} className={`${className} pr-11`} />
      <button
        type="button" onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 grid place-items-center rounded-md text-muted-foreground hover:text-foreground"
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

// Catches a crash in any page so the visitor gets a way out instead of a blank
// screen. Keyed on the route by the caller, so navigating away clears it.
export class PageErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { try { console.error('Page crashed:', error); } catch {} }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6 pt-24">
        <div className="max-w-md text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary">Something went wrong</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">This page didn’t load properly.</h1>
          <p className="mt-3 text-muted-foreground">Your cart is safe. Try reloading. If it keeps happening, message us from the help button and we’ll sort it out.</p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button onClick={() => window.location.reload()} className="h-11 px-6 rounded-full bg-foreground text-background font-semibold hover:bg-primary transition-colors">Reload page</button>
            <a href="/catalog" className="h-11 px-6 rounded-full border border-border font-semibold grid place-items-center hover:bg-secondary transition-colors">Go to catalog</a>
          </div>
        </div>
      </div>
    );
  }
}
