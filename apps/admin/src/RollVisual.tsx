// A roll resting on a rack, drawn to scale: its length is the roll width and its
// diameter follows the metres left, so rolls compare directly across materials.
const PX_PER_INCH = 2;
const TILT = 0.36;
const CORE = 8;
const TUBE = 7;
const PLY = 1.35;
const FULL_METRES = 50;
const MAX_METRES = 60;
const FULL_RADIUS = 36;
const K = (FULL_RADIUS ** 2 - CORE ** 2) / FULL_METRES;

export const rollRadius = (metres: number) => Math.sqrt(CORE ** 2 + K * Math.min(Math.max(metres, 0), MAX_METRES));

const R_MAX = rollRadius(MAX_METRES);
const FX = Math.ceil(R_MAX * TILT) + 10;
const BASE = Math.ceil(2 * R_MAX) + 6;

type Look = {
  body: [string, string, string, string];
  faces: [string, string];
  pattern?: 'weave' | 'dots' | 'prism';
  gloss: number;
  clear?: boolean;
  tape?: boolean;
};

const LOOKS: Record<string, Look> = {
  flexy: { body: ['#FBFAF6', '#ECEAE2', '#CFCBBF', '#9C9788'], faces: ['#F3F1EA', '#D9D5C7'], pattern: 'weave', gloss: 0.12, tape: true },
  flexyBlack: { body: ['#F4F3EE', '#E2E0D8', '#C2BFB3', '#8F8B7D'], faces: ['#F1EFE8', '#2C2C2F'], pattern: 'weave', gloss: 0.1, tape: true },
  vinyl: { body: ['#FFFFFF', '#F1F3F6', '#CDD3DC', '#97A0AE'], faces: ['#F8F9FB', '#E3D6B5'], gloss: 0.7, tape: true },
  oneway: { body: ['#F8FAFB', '#E4E9EC', '#C3CBD1', '#8E989F'], faces: ['#EFF2F4', '#C5CDD3'], pattern: 'dots', gloss: 0.35, tape: true },
  clear: { body: ['#EAF6FB', '#CDE7F2', '#A6CDDD', '#76A2B7'], faces: ['#DDF0F7', '#B4D6E5'], gloss: 0.75, clear: true },
  reflective: { body: ['#F4F6F7', '#CDD2D5', '#9CA3A8', '#6E767B'], faces: ['#E6E9EB', '#8E969B'], pattern: 'prism', gloss: 0.85, tape: true },
  whiteBack: { body: ['#FDFCF8', '#F2F0E8', '#D9D5C8', '#A9A496'], faces: ['#F7F5EE', '#E1DDCE'], gloss: 0.2, tape: true },
  blueBack: { body: ['#7FB0E6', '#4380C4', '#29599B', '#173A6A'], faces: ['#3170B6', '#EEF0F4'], gloss: 0.28, tape: true },
  pvc: { body: ['#CDCFD2', '#A1A4A9', '#76797F', '#4D5055'], faces: ['#EFF1F3', '#7E8187'], gloss: 0.32, tape: true },
  photo: { body: ['#FFFEFB', '#F5F1E7', '#DDD6C4', '#AEA58F'], faces: ['#FAF8F2', '#E7E0CC'], gloss: 0.92, tape: true },
  fabric: { body: ['#F5F7F9', '#DEE3E8', '#BAC2CA', '#88929C'], faces: ['#EEF1F4', '#CBD2D9'], pattern: 'weave', gloss: 0.08, tape: true },
  plain: { body: ['#EFEFEF', '#D6D6D6', '#ABABAB', '#787878'], faces: ['#EEEEEE', '#C9C9C9'], gloss: 0.3, tape: true },
};

const BY_CODE: Record<string, keyof typeof LOOKS> = {
  'flexy-banner': 'flexy',
  'flexy-banner-black-back': 'flexyBlack',
  'sav-sticker': 'vinyl',
  'cutting-sav': 'vinyl',
  'oneway-vision': 'oneway',
  'transparent-sav': 'clear',
  'cutting-tsav': 'clear',
  'reflective-sav': 'reflective',
  'white-back': 'whiteBack',
  blueback: 'blueBack',
  'ash-back-pvc': 'pvc',
  photopaper: 'photo',
  flag: 'fabric',
};

export function lookFor(code: string | null | undefined, name: string): Look {
  const byCode = code ? BY_CODE[code] : undefined;
  if (byCode) return LOOKS[byCode];
  const n = name.toLowerCase();
  if (/flexy|banner/.test(n)) return /black/.test(n) ? LOOKS.flexyBlack : LOOKS.flexy;
  if (/one.?way|vision/.test(n)) return LOOKS.oneway;
  if (/transparent|tsav|clear/.test(n)) return LOOKS.clear;
  if (/reflective/.test(n)) return LOOKS.reflective;
  if (/blue/.test(n)) return LOOKS.blueBack;
  if (/white.?back/.test(n)) return LOOKS.whiteBack;
  if (/photo/.test(n)) return LOOKS.photo;
  if (/pvc|ash/.test(n)) return LOOKS.pvc;
  if (/flag|fabric|cloth/.test(n)) return LOOKS.fabric;
  if (/sticker|sav|vinyl/.test(n)) return LOOKS.vinyl;
  return LOOKS.plain;
}

export type RollVisualProps = {
  id: string;
  code: string | null;
  name: string;
  widthInches: number;
  feet?: number | null;
  remaining: number;
  initial: number;
  label: string;
  mini?: boolean;
};

export function RollVisual({ id, code, name, widthInches, feet, remaining, initial, label, mini }: RollVisualProps) {
  const look = lookFor(code, name);
  const u = `${mini ? 't' : 'r'}${id}`;
  const len = Math.round(Math.max(36, Math.min(widthInches, 140) * PX_PER_INCH));
  const R = rollRadius(remaining);
  const rx = R * TILT;
  const cy = BASE - R;
  const W = FX + len + Math.ceil(R_MAX * TILT) + 12;
  const H = mini ? BASE + 6 : BASE + 36;
  const zoom = mini ? 0.42 : 1.3;
  const rings = Math.floor((R - CORE) / PLY);
  const used = initial - remaining > 0.5;
  const Rg = rollRadius(initial);
  const body = `M${FX} ${cy - R}H${FX + len}A${rx} ${R} 0 0 1 ${FX + len} ${cy + R}H${FX}Z`;
  const band = (x: number, w: number) => `M${x} ${cy - R}A${rx} ${R} 0 0 0 ${x} ${cy + R}H${x + w}A${rx} ${R} 0 0 1 ${x + w} ${cy - R}Z`;
  const tube = `M${FX - TUBE} ${cy - CORE}H${FX}A${CORE * TILT} ${CORE} 0 0 0 ${FX} ${cy + CORE}H${FX - TUBE}Z`;
  const showTape = !mini && look.tape && len > 70 && R > 14;
  const showLabel = !mini && len >= 84 && R >= 18;
  const text = `${feet ? `${feet} ft · ` : ''}${widthInches} in`;
  const labelH = Math.min(R * 0.7, 15);

  return (
    <svg className={mini ? 'roll-svg mini' : 'roll-svg'} width={Math.round(W * zoom)} height={Math.round(H * zoom)} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}, ${text} wide, ${remaining} of ${initial} metres left`}>
      <defs>
        <linearGradient id={`${u}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.body[0]} />
          <stop offset="0.28" stopColor={look.body[1]} />
          <stop offset="0.68" stopColor={look.body[2]} />
          <stop offset="1" stopColor={look.body[3]} />
        </linearGradient>
        <linearGradient id={`${u}-end`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.72" stopColor="#000" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000" stopOpacity="0.26" />
        </linearGradient>
        <linearGradient id={`${u}-gloss`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.1" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.9" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}-tube`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E4CC9F" />
          <stop offset="0.35" stopColor="#CBAA77" />
          <stop offset="1" stopColor="#6F5535" />
        </linearGradient>
        <linearGradient id={`${u}-hole`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#17110b" />
          <stop offset="1" stopColor="#4a3a2a" />
        </linearGradient>
        <linearGradient id={`${u}-face`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.3" />
        </linearGradient>
        <radialGradient id={`${u}-well`} cx="0.5" cy="0.5" r="0.5">
          <stop offset={Math.min(0.9, CORE / R)} stopColor="#000" stopOpacity="0.5" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${u}-label`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.55" stopColor="#EEEEEE" />
          <stop offset="1" stopColor="#B9B9B9" />
        </linearGradient>
        <linearGradient id={`${u}-rack`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D9C29B" />
          <stop offset="1" stopColor="#A5865A" />
        </linearGradient>
        <filter id={`${u}-soft`} x="-10%" y="-100%" width="120%" height="300%"><feGaussianBlur stdDeviation="1.2" /></filter>
        <pattern id={`${u}-weave`} width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3L3 0M-1 1L1 -1M2 4L4 2M0 0L3 3M-1 2L1 4M2 -1L4 1" stroke="#000" strokeOpacity=".08" strokeWidth=".5" /></pattern>
        <pattern id={`${u}-dots`} width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".75" fill="#222d37" fillOpacity=".45" /><circle cx="3" cy="3" r=".75" fill="#222d37" fillOpacity=".45" /></pattern>
        <pattern id={`${u}-prism`} width="7" height="6" patternUnits="userSpaceOnUse"><path d="M0 3L3.5 0L7 3L3.5 6Z" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth=".5" /><path d="M3.5 0V6" stroke="#000" strokeOpacity=".12" strokeWidth=".4" /></pattern>
      </defs>

      {!mini && <>
        <rect x="0" y={BASE} width={W} height="6" fill={`url(#${u}-rack)`} />
        <rect x="0" y={BASE} width={W} height="1.2" fill="#fff" fillOpacity=".45" />
      </>}
      <ellipse cx={FX + len / 2 + 4} cy={BASE + 1} rx={len / 2 + rx + 8} ry="3.2" fill="#000" fillOpacity=".34" filter={`url(#${u}-soft)`} />

      {!mini && used && remaining > 0 && (
        <g fill="none" stroke="#5b6170" strokeOpacity=".55" strokeWidth=".9" strokeDasharray="3 3">
          <path d={`M${FX} ${BASE - 2 * Rg}H${FX + len}A${Rg * TILT} ${Rg} 0 0 1 ${FX + len} ${BASE}H${FX}`} />
          <ellipse cx={FX} cy={BASE - Rg} rx={Rg * TILT} ry={Rg} />
        </g>
      )}

      {look.clear && <rect x={FX} y={cy - CORE} width={len} height={CORE * 2} fill={`url(#${u}-tube)`} fillOpacity=".3" />}

      {remaining > 0 && <>
        <path d={body} fill={`url(#${u}-body)`} fillOpacity={look.clear ? 0.72 : 1} stroke={look.clear ? '#6E9AAE' : 'none'} strokeOpacity=".5" strokeWidth=".6" />
        {look.pattern && <path d={body} fill={`url(#${u}-${look.pattern})`} fillOpacity={look.clear ? 0.5 : 1} />}
        {showTape && [FX + rx + 5, FX + len - 13].map((x) => (
          <path key={x} d={band(x, 5)} fill="#D2E1EE" fillOpacity=".66" stroke="#000" strokeOpacity=".1" strokeWidth=".4" />
        ))}
        {showLabel && (
          <g>
            <rect x={FX + len * 0.5 - 22} y={cy - labelH / 2} width="44" height={labelH} rx="1.6" fill={`url(#${u}-label)`} stroke="#000" strokeOpacity=".18" strokeWidth=".4" />
            <text x={FX + len * 0.5} y={cy + labelH * 0.2} textAnchor="middle" fontSize={Math.min(7, labelH * 0.5)} fontWeight="700" fill="#2a2a33" fontFamily="system-ui, sans-serif">{text}</text>
          </g>
        )}
        <path d={body} fill={`url(#${u}-end)`} />
        <rect x={FX + rx + 3} y={cy - R * 0.6} width={Math.max(0, len - rx - 8)} height={Math.max(1.6, R * 0.2)} rx={R * 0.1} fill={`url(#${u}-gloss)`} fillOpacity={look.gloss * 0.8} filter={`url(#${u}-soft)`} />
        <rect x={FX + rx + 3} y={cy + R * 0.58} width={Math.max(0, len - rx - 8)} height={Math.max(1, R * 0.07)} fill={`url(#${u}-gloss)`} fillOpacity={look.gloss * 0.3} filter={`url(#${u}-soft)`} />

        <ellipse cx={FX} cy={cy} rx={rx} ry={R} fill={look.faces[0]} />
        {Array.from({ length: rings }, (_, i) => {
          const r = R - (i + 1) * PLY;
          return <ellipse key={i} cx={FX} cy={cy} rx={r * TILT} ry={r} fill={look.faces[(i + 1) % 2]} fillOpacity={look.clear ? 0.9 : 1} />;
        })}
        <ellipse cx={FX} cy={cy} rx={rx} ry={R} fill={`url(#${u}-well)`} />
        <ellipse cx={FX} cy={cy} rx={rx} ry={R} fill={`url(#${u}-face)`} stroke="#000" strokeOpacity=".3" strokeWidth=".6" />
      </>}

      <path d={tube} fill={`url(#${u}-tube)`} />
      <ellipse cx={FX - TUBE} cy={cy} rx={CORE * TILT} ry={CORE} fill="#D9BE8C" stroke="#7E613B" strokeWidth=".6" />
      <ellipse cx={FX - TUBE} cy={cy} rx={(CORE - 2.4) * TILT} ry={CORE - 2.4} fill={`url(#${u}-hole)`} />

      {!mini && <g stroke="#6a6a78" strokeWidth=".9" fill="none">
        <path d={`M${FX} ${BASE + 17}H${FX + len}M${FX} ${BASE + 13}V${BASE + 21}M${FX + len} ${BASE + 13}V${BASE + 21}`} />
        <text x={FX + len / 2} y={BASE + 31} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#4a4a58" stroke="none" fontFamily="system-ui, sans-serif">{text}</text>
      </g>}
    </svg>
  );
}
