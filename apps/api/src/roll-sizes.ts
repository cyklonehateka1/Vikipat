import { BadRequestException } from '@nestjs/common';
import type { RollWidth } from '@vikipat/pricing-engine';

/**
 * The widths a print material comes in. A roll is sold as `feet` wide but
 * measures `inches`, and jobs are charged at the measured width. Stored on
 * the pricing rule as a JSON string, like fixed sizes.
 */
export type { RollWidth };

const keepFlags = ({ feet, inches, billAtRoll, billAnyWidth }: RollWidth): RollWidth => ({ feet, inches, ...(billAtRoll ? { billAtRoll: true, ...(billAnyWidth ? { billAnyWidth: true } : {}) } : {}) });

export function parseRolls(raw: string | null | undefined): RollWidth[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((roll): roll is RollWidth => Number.isFinite(roll?.feet) && roll.feet > 0 && Number.isFinite(roll?.inches) && roll.inches > 0)
      .map(keepFlags)
      .sort((a, b) => a.feet - b.feet);
  } catch { return []; }
}

/** Orders rolls narrowest first and refuses two rolls of the same nominal width. */
export function sortedRolls(input: RollWidth[]): RollWidth[] {
  const sorted = input.map(keepFlags).sort((a, b) => a.feet - b.feet);
  if (sorted.some((roll, i) => i > 0 && roll.feet === sorted[i - 1].feet)) throw new BadRequestException('Each roll width can only be listed once.');
  return sorted;
}

const rolls = (pairs: [number, number][]): RollWidth[] => pairs.map(([feet, inches]) => ({ feet, inches }));

// Every material is charged at the roll it is cut from when the job is entered in feet: a 9 ft job on the 10 ft roll pays for 120 in.
const billed = (list: RollWidth[]): RollWidth[] => list.map((roll) => ({ ...roll, billAtRoll: true, billAnyWidth: true }));

// Flexy and PVC rolls are exactly their feet in inches (10 ft = 120 in).
const exactFeet = (feet: number[]): [number, number][] => feet.map((f) => [f, f * 12]);
export const FLEXY_ROLLS: RollWidth[] = billed(rolls(exactFeet([3, 4, 5, 6, 7, 8, 10])));
// The 3 ft sticker roll is charged as 40 in wide.
export const STICKER_ROLLS: RollWidth[] = billed([{ feet: 3, inches: 40 }, ...rolls([[4, 50], [5, 60]])]);
export const PVC_ROLLS = billed(rolls(exactFeet([3, 4, 5])));

/** Starting roll widths and lengths for the shop's materials; only applied where none are set yet. */
export const DEFAULT_ROLLS: Record<string, { rolls: RollWidth[]; lengthMetres: number }> = {
  'flexy-banner': { rolls: FLEXY_ROLLS, lengthMetres: 50 },
  'flexy-banner-black-back': { rolls: FLEXY_ROLLS, lengthMetres: 50 },
  'sav-sticker': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'oneway-vision': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'transparent-sav': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'reflective-sav': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'white-back': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'blueback': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'cutting-sav': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'cutting-tsav': { rolls: STICKER_ROLLS, lengthMetres: 50 },
  'ash-back-pvc': { rolls: PVC_ROLLS, lengthMetres: 30 },
  'photopaper': { rolls: STICKER_ROLLS, lengthMetres: 30 },
};
