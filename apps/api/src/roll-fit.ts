export type RollFit = '' | 'too_small' | 'too_big';

const SHARED_STOCK: Record<string, string> = { 'cutting-sav': 'sav-sticker', 'cutting-tsav': 'transparent-sav' };

/** Die-cut services are printed on the same rolls as their base material. */
export const stockServiceCode = (serviceCode: string) => SHARED_STOCK[serviceCode] ?? serviceCode;

const TOLERANCE_INCHES = 0.5;

function widthInches(width: number, unit: string) {
  if (unit === 'in') return width;
  if (unit === 'cm') return width / 2.54;
  if (unit === 'mm') return width / 25.4;
  if (unit === 'm') return width / 0.0254;
  return width * 12;
}

/**
 * Whether a roll suits a job. Jobs are never rotated, so the job's width has to fit across the roll.
 * A roll is too big when a narrower roll of the same material would also have fitted.
 */
export function rollFit(spec: { width?: number; unit?: string }, rollInches: number, availableInches: number[]): RollFit {
  if (!spec.width || spec.width <= 0) return '';
  const needed = widthInches(spec.width, spec.unit ?? 'ft');
  if (rollInches + TOLERANCE_INCHES < needed) return 'too_small';
  const narrowerFits = availableInches.some((w) => w >= needed - TOLERANCE_INCHES && w < rollInches - TOLERANCE_INCHES);
  return narrowerFits ? 'too_big' : '';
}
