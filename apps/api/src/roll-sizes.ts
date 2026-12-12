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

// Flexy is charged at the roll it is cut from: a 9 ft job on the 10 ft roll pays for 126 in.
export const FLEXY_ROLLS: RollWidth[] = rolls([[3, 39], [4, 51], [5, 63], [6, 73], [7, 90], [8, 102], [10, 126]]).map((roll) => ({ ...roll, billAtRoll: true, billAnyWidth: true }));
// Only a full 3 ft job on the 3 ft roll is charged as 40 in wide, on everything except flexy and PVC.
export const STICKER_ROLLS: RollWidth[] = [{ feet: 3, inches: 40, billAtRoll: true }, ...rolls([[4, 50], [5, 60]])];
export const PVC_ROLLS = rolls([[3, 42], [4, 50], [5, 60]]);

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
