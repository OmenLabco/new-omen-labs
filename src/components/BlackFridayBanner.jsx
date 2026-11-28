import { Tag } from 'lucide-react';
import { isBlackFriday } from '@/data/blackFriday';

// Shown only during the Black Friday weekend window; disappears on its own after.
export default function BlackFridayBanner({ compact = false }) {
  if (!isBlackFriday()) return null;
  return (
    <div className={`rounded-2xl border border-primary/25 bg-gradient-to-r from-[#0a0e1a] via-[#101a3a] to-[#0a0e1a] text-white ${compact ? 'p-4' : 'p-5 sm:p-6'} mb-6 sm:mb-8`}>
      <div className="flex items-center gap-2 mb-1.5">
        <Tag className="h-4 w-4 text-[#5b8bf7]" />
        <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.3em] text-[#5b8bf7]">Black Friday Weekend</span>
      </div>
      <p className={`font-bold tracking-tight ${compact ? 'text-base' : 'text-lg sm:text-2xl'}`}>
        Buy one, get one free — or 50% off any second vial.
      </p>
      <p className="mt-1 text-sm text-white/70">
        Plus <span className="font-semibold text-white">60% off 10-vial kits</span> (10 of one vial, or mix 5 + 5). Applied automatically at checkout. Ends Sunday 11:59pm PT and can’t be combined with codes.
      </p>
    </div>
  );
}
