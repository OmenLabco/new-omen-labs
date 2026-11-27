import { isBlackFriday } from '@/data/blackFriday';

// Black Friday backdrop: soft, colorful "%" glyphs drifting behind content.
// Fixed positions (no layout shift, same on every load). "bold" for the hero,
// "subtle" behind the catalog grid. Renders nothing outside the sale window.
const GLYPHS = [
  // x%, y%, size(px), rotate(deg), hue, mobile?
  [6, 14, 120, -14, 'blue', true],
  [88, 10, 90, 12, 'violet', true],
  [72, 30, 160, -8, 'rose', false],
  [52, 6, 64, 18, 'teal', false],
  [93, 52, 110, -18, 'amber', true],
  [40, 74, 80, 10, 'violet', false],
  [12, 62, 70, 16, 'teal', true],
  [62, 86, 130, -6, 'blue', true],
  [28, 36, 54, -22, 'amber', false],
  [82, 76, 70, 20, 'rose', false],
  [2, 88, 96, 8, 'violet', false],
  [48, 48, 46, -12, 'rose', false],
];

const HUES = {
  blue: ['#5b8bf7', '#7aa2ff'],
  violet: ['#8b7bf7', '#b19bff'],
  rose: ['#f27aa8', '#ffa3c2'],
  teal: ['#3cc4b4', '#7fe0d4'],
  amber: ['#f5b54a', '#ffd27a'],
};

export default function PercentField({ variant = 'bold' }) {
  if (!isBlackFriday()) return null;
  const subtle = variant === 'subtle';
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      <style>{`
        @keyframes pct-float { 0%,100% { transform: translateY(0) rotate(var(--r)); } 50% { transform: translateY(-14px) rotate(calc(var(--r) + 4deg)); } }
        @media (prefers-reduced-motion: reduce) { .pct-glyph { animation: none !important; } }
      `}</style>
      {GLYPHS.map(([x, y, size, r, hue, mobile], i) => {
        const [a, b] = HUES[hue];
        return (
          <span
            key={i}
            className={`pct-glyph absolute font-black leading-none ${mobile ? '' : 'hidden md:block'}`}
            style={{
              left: `${x}%`, top: `${y}%`,
              fontSize: subtle ? size * 0.8 : size,
              '--r': `${r}deg`,
              transform: `rotate(${r}deg)`,
              backgroundImage: `linear-gradient(135deg, ${a}, ${b})`,
              WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
              opacity: subtle ? 0.09 : 0.26,
              animation: `pct-float ${7 + (i % 5)}s ease-in-out ${-(i * 0.9)}s infinite`,
            }}
          >
            %
          </span>
        );
      })}
    </div>
  );
}
