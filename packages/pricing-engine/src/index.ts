import { createHash } from 'node:crypto';
import type { DimensionUnit, EstimateDisposition, PriceBookCode } from '@vikipat/domain';

/** A print job's price is a whole number of cedis, so it always rounds to one. */
export type RoundingMode = 'nearest_cedi' | 'up_to_cedi';
export type RoundingStage = 'line';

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
  /** Inches charged for each foot of width. 12 unless the material is thick enough to need extra. */
  billedInchesPerFoot?: number;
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

export const STANDARD_INCHES_PER_FOOT = 12;

const normalizeNumber = (value: number): number => Number(value.toFixed(6));

const roundMoney = (rawPesewas: number, mode: RoundingMode): number =>
  mode === 'up_to_cedi' ? Math.ceil(rawPesewas / 100) * 100 : Math.round(rawPesewas / 100) * 100;

const validate = (rule: LargeFormatRule, input: LargeFormatInput): void => {
  if (!rule.serviceCode || !rule.serviceName) throw new RangeError('A service code and name are required');
  if (!Number.isInteger(rule.version) || rule.version < 1) throw new RangeError('Rule version must be a positive integer');
  if (!Number.isFinite(input.width) || input.width <= 0) throw new RangeError('Width must be greater than zero');
  if (!Number.isFinite(input.height) || input.height <= 0) throw new RangeError('Height must be greater than zero');
  if (rule.billedInchesPerFoot !== undefined && (!Number.isFinite(rule.billedInchesPerFoot) || rule.billedInchesPerFoot < 1 || rule.billedInchesPerFoot > 24)) {
    throw new RangeError('Billed inches per foot must be between 1 and 24');
  }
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
  const billedInchesPerFoot = rule.billedInchesPerFoot ?? STANDARD_INCHES_PER_FOOT;
  const toInches = input.unit === 'in' ? 1 : STANDARD_INCHES_PER_FOOT;
  // Only the width carries the extra length; it grows and shrinks with the width.
  const stretch = billedInchesPerFoot / STANDARD_INCHES_PER_FOOT;
  const billedWidthInches = input.width * toInches * stretch;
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
    ...(billedInchesPerFoot !== STANDARD_INCHES_PER_FOOT ? { billedInchesPerFoot: normalizeNumber(billedInchesPerFoot) } : {}),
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
