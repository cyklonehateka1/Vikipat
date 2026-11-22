// A roll of material lying on its side, drawn in SVG with light and shade so it
// reads as a solid object. Its thickness shrinks as material is used.
const FULL_RADIUS = 44;
const CORE_RADIUS = 11;
const REFERENCE_METRES = 50;
const HUES = [212, 168, 28, 340, 262, 96];

const hueFor = (key: string) => HUES[[...key].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HUES.length];

export type RollVisualProps = { id: string; seed: string; widthInches: number; remaining: number; initial: number; label: string };

export function RollVisual({ id, seed, widthInches, remaining, initial, label }: RollVisualProps) {
  // Thickness follows the length left in absolute terms, so a 30 m roll looks thinner than a 50 m one.
  const fraction = initial > 0 ? Math.max(0, Math.min(1, remaining / initial)) : 0;
  const bulk = Math.min(remaining, REFERENCE_METRES * 1.2) / REFERENCE_METRES;
  const radius = remaining <= 0 ? CORE_RADIUS : Math.sqrt(CORE_RADIUS ** 2 + (FULL_RADIUS ** 2 - CORE_RADIUS ** 2) * bulk);
  const length = 46 + (Math.min(widthInches, 130) / 130) * 66;
  const hue = hueFor(seed);
  const low = fraction > 0 && fraction <= 0.1;
  const body = low ? 6 : hue;
  const cx = 28;
  const cy = 62;
  const squash = 0.34;
  const layers = Math.max(0, Math.floor((radius - CORE_RADIUS) / 5));
  const coreLength = length + 12;
  const gid = `g${id}`;
  return (
    <svg className="roll-svg" viewBox="0 0 170 128" role="img" aria-label={`${label}, ${remaining} of ${initial} metres left`}>
      <defs>
        <linearGradient id={`${gid}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`hsl(${body} 55% 78%)`} />
          <stop offset="0.45" stopColor={`hsl(${body} 50% 58%)`} />
          <stop offset="1" stopColor={`hsl(${body} 55% 30%)`} />
        </linearGradient>
        <linearGradient id={`${gid}-core`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E9DFC9" />
          <stop offset="0.5" stopColor="#CDBE9C" />
          <stop offset="1" stopColor="#8E7F5F" />
        </linearGradient>
        <radialGradient id={`${gid}-face`} cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stopColor={`hsl(${body} 60% 84%)`} />
          <stop offset="1" stopColor={`hsl(${body} 50% 46%)`} />
        </radialGradient>
      </defs>
      <ellipse cx={cx + length / 2 + 6} cy={cy + FULL_RADIUS + 4} rx={length / 2 + 26} ry="7" fill="rgba(0,0,0,.14)" />
      <rect x={cx} y={cy - CORE_RADIUS + 2} width={coreLength} height={(CORE_RADIUS - 2) * 2} fill={`url(#${gid}-core)`} />
      {remaining > 0 && <>
        <ellipse cx={cx + length} cy={cy} rx={radius * squash} ry={radius} fill={`hsl(${body} 50% 34%)`} />
        <rect x={cx} y={cy - radius} width={length} height={radius * 2} fill={`url(#${gid}-body)`} />
        <ellipse cx={cx} cy={cy} rx={radius * squash} ry={radius} fill={`url(#${gid}-face)`} />
        {Array.from({ length: layers }, (_, i) => {
          const r = CORE_RADIUS + 5 * (i + 1) - 2;
          return r < radius - 1 ? <ellipse key={i} cx={cx} cy={cy} rx={r * squash} ry={r} fill="none" stroke={`hsl(${body} 45% 36% / .35)`} strokeWidth="0.8" /> : null;
        })}
      </>}
      <ellipse cx={cx} cy={cy} rx={CORE_RADIUS * squash} ry={CORE_RADIUS} fill="#E9DFC9" stroke="#8E7F5F" strokeWidth="1" />
      <ellipse cx={cx} cy={cy} rx={(CORE_RADIUS - 4) * squash} ry={CORE_RADIUS - 4} fill="#3b3426" />
    </svg>
  );
}
