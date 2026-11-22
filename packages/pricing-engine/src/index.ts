import { createHash } from 'node:crypto';
import type { DimensionUnit, EstimateDisposition, PriceBookCode } from '@vikipat/domain';

/** A print job's price is a whole number of cedis, so it always rounds to one. */
export type RoundingMode = 'nearest_cedi' | 'up_to_cedi';
export type RoundingStage = 'line';

/** A roll sold as `feet` wide that actually measures `inches`; the job is charged at the measured width. */
export interface RollWidth {
  feet: number;
  inches: number;
}

export interface AreaRateBook {
  online: number;
  walk_in: number;
  marketer: number;
  employee: number;
}

export interface LargeFormatRule {
  serviceCode: string;
  serviceName: string;
  version: number;
  ratesPesewasPerSqFt: AreaRateBook;
  designMinimumPesewas: number;
  roundingMode: RoundingMode;
  roundingStage: RoundingStage;
  /** Rolls the material comes in. A job is cut from the narrowest roll whose nominal width fits it. */
  rolls?: RollWidth[];
}

export interface LargeFormatInput {
  width: number;
  height: number;
  unit: DimensionUnit;
  quantity: number;
  priceBook: PriceBookCode;
  needsDesign: boolean;
  confirmedDesignFeePesewas?: number;
}

export interface LargeFormatEstimate {
  calculator: 'large_format_area';
  disposition: EstimateDisposition;
  serviceCode: string;
  serviceName: string;
  ruleVersion: number;
  width: number;
  height: number;
  unit: DimensionUnit;
  quantity: number;
  /** The roll the job is cut from, or null for a material without rolls. */
  rollFeet: number | null;
  rollWidthInches: number | null;
  billedWidthInches: number;
  billedHeightInches: number;
  areaPerPieceSqFt: number;
  totalAreaSqFt: number;
  priceBook: PriceBookCode;
  ratePesewasPerSqFt: number;
  basePesewas: number;
  designFeePesewas: number;
  totalPesewas: number;
  requiresReview: boolean;
  reviewReasons: string[];
  roundingMode: RoundingMode;
  roundingStage: RoundingStage;
  fingerprint: string;
}

const INCHES_PER_FOOT = 12;
// Float noise from feet-to-inches conversion must not push a 3 ft job off a 3 ft roll.
const WIDTH_EPSILON = 1e-6;

/** The narrowest roll that fits, or null when the job is wider than every roll. */
export const pickRoll = (rolls: RollWidth[], widthFeet: number): RollWidth | null =>
  [...rolls].sort((a, b) => a.feet - b.feet).find((roll) => roll.feet >= widthFeet - WIDTH_EPSILON) ?? null;

const normalizeNumber = (value: number): number => Number(value.toFixed(6));

const roundMoney = (rawPesewas: number, mode: RoundingMode): number =>
  mode === 'up_to_cedi' ? Math.ceil(rawPesewas / 100) * 100 : Math.round(rawPesewas / 100) * 100;

const validate = (rule: LargeFormatRule, input: LargeFormatInput): void => {
  if (!rule.serviceCode || !rule.serviceName) throw new RangeError('A service code and name are required');
  if (!Number.isInteger(rule.version) || rule.version < 1) throw new RangeError('Rule version must be a positive integer');
  if (!Number.isFinite(input.width) || input.width <= 0) throw new RangeError('Width must be greater than zero');
  if (!Number.isFinite(input.height) || input.height <= 0) throw new RangeError('Height must be greater than zero');
  if (rule.rolls?.some((roll) => !(roll.feet > 0) || !(roll.inches > 0))) throw new RangeError('Roll widths must be positive numbers');
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1) throw new RangeError('Quantity must be a positive integer');
  const rate = rule.ratesPesewasPerSqFt[input.priceBook];
  if (!Number.isSafeInteger(rate) || rate < 0) throw new RangeError('Rate must be a non-negative integer number of pesewas');
  if (!Number.isSafeInteger(rule.designMinimumPesewas) || rule.designMinimumPesewas < 0) throw new RangeError('Design minimum must be non-negative pesewas');
  if (rule.roundingMode !== 'nearest_cedi' && rule.roundingMode !== 'up_to_cedi') throw new RangeError('Rounding must be to a whole cedi');
  if (input.confirmedDesignFeePesewas !== undefined && !Number.isSafeInteger(input.confirmedDesignFeePesewas)) {
    throw new RangeError('Design fee must be whole pesewas');
  }
  if (input.confirmedDesignFeePesewas !== undefined && input.confirmedDesignFeePesewas < rule.designMinimumPesewas) {
    throw new RangeError('Confirmed design fee cannot be below the configured minimum');
  }
};

export const calculateLargeFormat = (rule: LargeFormatRule, input: LargeFormatInput): LargeFormatEstimate => {
  validate(rule, input);
  const toInches = input.unit === 'in' ? 1 : INCHES_PER_FOOT;
  const enteredWidthInches = input.width * toInches;
  const rolls = rule.rolls ?? [];
  const roll = rolls.length ? pickRoll(rolls, enteredWidthInches / INCHES_PER_FOOT) : null;
  if (rolls.length && !roll) throw new RangeError(`Width is more than the widest roll (${Math.max(...rolls.map((r) => r.feet))} ft)`);
  const billedWidthInches = roll?.inches ?? enteredWidthInches;
  const billedHeightInches = input.height * toInches;
  const areaPerPieceSqFt = (billedWidthInches * billedHeightInches) / 144;
  const totalAreaSqFt = areaPerPieceSqFt * input.quantity;
  const ratePesewasPerSqFt = rule.ratesPesewasPerSqFt[input.priceBook];
  const basePesewas = roundMoney(totalAreaSqFt * ratePesewasPerSqFt, rule.roundingMode);
  const requiresDesignReview = input.needsDesign && input.confirmedDesignFeePesewas === undefined;
  // A fee staff confirm is used as entered (pesewas, so 2 decimal places).
  // The starting fee a customer sees is rounded to whole cedis like the print.
  const designFeePesewas = input.needsDesign
    ? input.confirmedDesignFeePesewas ?? roundMoney(rule.designMinimumPesewas, rule.roundingMode)
    : 0;
  const reviewReasons = requiresDesignReview ? ['design_fee_requires_review'] : [];
  const normalized = {
    calculator: 'large_format_area',
    serviceCode: rule.serviceCode,
    ruleVersion: rule.version,
    width: normalizeNumber(input.width),
    height: normalizeNumber(input.height),
    unit: input.unit,
    quantity: input.quantity,
    priceBook: input.priceBook,
    ratePesewasPerSqFt,
    needsDesign: input.needsDesign,
    confirmedDesignFeePesewas: input.confirmedDesignFeePesewas ?? null,
    roundingMode: rule.roundingMode,
    roundingStage: rule.roundingStage,
    ...(roll ? { rollFeet: roll.feet, rollWidthInches: roll.inches } : {}),
  };

  return {
    calculator: 'large_format_area',
    disposition: requiresDesignReview ? 'provisional' : 'final',
    serviceCode: rule.serviceCode,
    serviceName: rule.serviceName,
    ruleVersion: rule.version,
    width: input.width,
    height: input.height,
    unit: input.unit,
    quantity: input.quantity,
    rollFeet: roll?.feet ?? null,
    rollWidthInches: roll?.inches ?? null,
    billedWidthInches: normalizeNumber(billedWidthInches),
    billedHeightInches: normalizeNumber(billedHeightInches),
    areaPerPieceSqFt: normalizeNumber(areaPerPieceSqFt),
    totalAreaSqFt: normalizeNumber(totalAreaSqFt),
    priceBook: input.priceBook,
    ratePesewasPerSqFt,
    basePesewas,
    designFeePesewas,
    totalPesewas: basePesewas + designFeePesewas,
    requiresReview: requiresDesignReview,
    reviewReasons,
    roundingMode: rule.roundingMode,
    roundingStage: rule.roundingStage,
    fingerprint: createHash('sha256').update(JSON.stringify(normalized)).digest('hex'),
  };
};
