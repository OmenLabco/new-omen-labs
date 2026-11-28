// Invisible bait field for public forms (see worker/honeypot.js). People never
// see or reach it: it's off-screen, skipped by Tab, hidden from screen readers
// and has an odd name so password managers don't autofill it. Bots that fill
// every input fill this one too, and the server quietly drops their submission.
export const HP_FIELD = 'omn_hpt';

export const hpValue = (e) => e?.currentTarget?.elements?.namedItem?.(HP_FIELD)?.value || '';

export default function HoneypotField() {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
      <label>
        Leave this field empty
        <input type="text" name={HP_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}
