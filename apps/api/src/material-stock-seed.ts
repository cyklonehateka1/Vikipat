import { FLEXY_ROLLS, PVC_ROLLS } from './roll-sizes';

export interface StockLineSeed { serviceCode: string; name: string; feet: number; widthInches: number; lengthMetres: number }

const FLEXY = new Set(['flexy-banner', 'flexy-banner-black-back']);
const PVC = new Set(['ash-back-pvc']);
const STICKER = new Set(['sav-sticker', 'oneway-vision', 'transparent-sav', 'reflective-sav', 'white-back', 'blueback', 'photopaper']);
const STICKER_WIDTHS: [number, number][] = [[3, 42], [4, 50], [5, 60]];
const PVC_WIDTHS: [number, number][] = PVC_ROLLS.map((r) => [r.feet, r.inches]);
const SHORT_ROLLS = new Set(['ash-back-pvc', 'photopaper']);

/** The roll stock lines the shop starts with: one per material and roll width, with no stock yet. */
export function stockLineSeeds(rules: { code: string; name: string }[]): StockLineSeed[] {
  return rules.flatMap((rule) => {
    const widths: [number, number][] | null = FLEXY.has(rule.code) ? FLEXY_ROLLS.map((r) => [r.feet, r.inches] as [number, number]) : PVC.has(rule.code) ? PVC_WIDTHS : STICKER.has(rule.code) ? STICKER_WIDTHS : null;
    if (!widths) return [];
    return widths.map(([feet, widthInches]) => ({ serviceCode: rule.code, name: `${rule.name} ${feet} ft`, feet, widthInches, lengthMetres: SHORT_ROLLS.has(rule.code) ? 30 : 50 }));
  });
}
