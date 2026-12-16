import type { DimensionUnit, EstimateDisposition, PriceBookCode } from '@vikipat/domain';

/** Prices always round up to one decimal place of a cedi. */
export type RoundingMode = 'nearest_cedi' | 'up_to_cedi';
export type RoundingStage = 'line';

/** A roll sold as `feet` wide that actually measures `inches`; stock is drawn from the roll the job fits. */
export interface RollWidth {
  feet: number;
  inches: number;
  /** When set, a job as wide as the roll is charged at the roll's measured width. */
  billAtRoll?: boolean;
  /** With `billAtRoll`, a job entered in feet is charged at the roll's measured width, whatever its width. */
  billAnyWidth?: boolean;
}

export interface AreaRateBook {
  online: number;
  walk_in: number;
  marketer: number;
  affiliate: number;
  employee: number;
}

/** Free eyelets by banner size: the first band whose area is not exceeded, else the last band. */
export interface EyeletRule {
  extraPesewasEach: number;
  freeBands: { upToSqFt: number; free: number }[];
}

/** The finishing a material offers. An option that is missing is not offered for it. */
export interface FinishingRules {
  lamination?: { ratePesewasPerSqFt: number; ratesPesewasPerSqFt?: AreaRateBook };
  cutting?: { ratePesewasPerSqFt: number; ratesPesewasPerSqFt?: AreaRateBook };
  eyelets?: EyeletRule;
}

/** What the customer or staff ticked. `eyelets` is the number wanted on each piece. */
export interface FinishingSelection {
  lamination?: boolean;
  cutting?: boolean;
  eyelets?: number;
}

export interface FinishingBreakdown {
  lamination?: { pesewas: number };
  cutting?: { pesewas: number };
  eyelets?: { requested: number; free: number; extra: number; pesewas: number };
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
  finishing?: FinishingRules;
}

export interface LargeFormatInput {
  width: number;
  height: number;
  unit: DimensionUnit;
  quantity: number;
  priceBook: PriceBookCode;
  needsDesign: boolean;
  confirmedDesignFeePesewas?: number;
  finishing?: FinishingSelection;
  /** Cut from this nominal roll instead of the narrowest one that fits. */
  rollFeet?: number;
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
  finishingPesewas: number;
  finishing: FinishingBreakdown;
  totalPesewas: number;
  requiresReview: boolean;
  reviewReasons: string[];
  roundingMode: RoundingMode;
  roundingStage: RoundingStage;
  fingerprint: string;
}

const INCHES_PER_FOOT = 12;

export type EntryUnit = DimensionUnit | 'mm' | 'cm' | 'm';
const INCHES_PER_UNIT: Record<EntryUnit, number> = { in: 1, ft: 12, mm: 1 / 25.4, cm: 1 / 2.54, m: 100 / 2.54 };

/**
 * Metric sizes are converted to inches, or to feet when both sides are a foot or more,
 * so the rest of pricing only ever sees feet or inches.
 */
export const normalizeSize = (width: number, height: number, unit: EntryUnit): { width: number; height: number; unit: DimensionUnit } => {
  if (unit === 'ft' || unit === 'in') return { width, height, unit };
  const w = width * INCHES_PER_UNIT[unit];
  const h = height * INCHES_PER_UNIT[unit];
  // Keep the full conversion so a metric size is charged on its real area; only float noise is trimmed.
  const round = (v: number) => Number(v.toPrecision(12));
  return w >= 12 && h >= 12 ? { width: round(w / 12), height: round(h / 12), unit: 'ft' } : { width: round(w), height: round(h), unit: 'in' };
};
// Float noise from feet-to-inches conversion must not push a 3 ft job off a 3 ft roll.
const WIDTH_EPSILON = 1e-6;

/** The narrowest roll that fits, or null when the job is wider than every roll. */
export const pickRoll = (rolls: RollWidth[], widthFeet: number): RollWidth | null =>
  [...rolls].sort((a, b) => a.feet - b.feet).find((roll) => roll.feet >= widthFeet - WIDTH_EPSILON) ?? null;

const normalizeNumber = (value: number): number => Number(value.toFixed(6));

/** Amounts always round up to the next 10 pesewas (one decimal place); float noise must not tip an exact amount over. */
export const roundUpToTenth = (rawPesewas: number): number => Math.ceil(Number((rawPesewas / 10).toFixed(6))) * 10;

/** Every amount is a whole cedi, always rounded up. */
export const roundUpToCedi = (rawPesewas: number): number => Math.ceil(Number((rawPesewas / 100).toFixed(6))) * 100;

const roundMoney = (rawPesewas: number, _mode: RoundingMode): number => roundUpToCedi(rawPesewas);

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

const freeEyelets = (rule: EyeletRule, areaSqFt: number): number => {
  const bands = [...rule.freeBands].sort((a, b) => a.upToSqFt - b.upToSqFt);
  return (bands.find((band) => areaSqFt <= band.upToSqFt) ?? bands[bands.length - 1])?.free ?? 0;
};

const priceFinishing = (
  rule: LargeFormatRule,
  priceBook: PriceBookCode,
  selection: FinishingSelection | undefined,
  areaPerPieceSqFt: number,
  totalAreaSqFt: number,
  quantity: number,
): { breakdown: FinishingBreakdown; pesewas: number } => {
  const breakdown: FinishingBreakdown = {};
  const offered = rule.finishing ?? {};
  let pesewas = 0;
  if (selection?.lamination) {
    if (!offered.lamination) throw new RangeError('Lamination is not available for this material');
    const price = roundMoney(totalAreaSqFt * (offered.lamination.ratesPesewasPerSqFt?.[priceBook] ?? offered.lamination.ratePesewasPerSqFt), rule.roundingMode);
    breakdown.lamination = { pesewas: price };
    pesewas += price;
  }
  if (selection?.cutting) {
    if (!offered.cutting) throw new RangeError('Cutting is not available for this material');
    const price = roundMoney(totalAreaSqFt * (offered.cutting.ratesPesewasPerSqFt?.[priceBook] ?? offered.cutting.ratePesewasPerSqFt), rule.roundingMode);
    breakdown.cutting = { pesewas: price };
    pesewas += price;
  }
  if (selection?.eyelets) {
    if (!offered.eyelets) throw new RangeError('Eyelets are not available for this material');
    if (!Number.isSafeInteger(selection.eyelets) || selection.eyelets < 1 || selection.eyelets > 500) throw new RangeError('Eyelets must be a whole number from 1 to 500');
    const free = freeEyelets(offered.eyelets, areaPerPieceSqFt);
    const extra = Math.max(0, selection.eyelets - free);
    const price = roundMoney(extra * quantity * offered.eyelets.extraPesewasEach, rule.roundingMode);
    breakdown.eyelets = { requested: selection.eyelets, free, extra, pesewas: price };
    pesewas += price;
  }
  return { breakdown, pesewas };
};

/** The price without its fingerprint, so it runs in a browser; `normalized` is what the fingerprint is taken over. */
export const priceLargeFormat = (rule: LargeFormatRule, input: LargeFormatInput): { estimate: Omit<LargeFormatEstimate, 'fingerprint'>; normalized: object } => {
  validate(rule, input);
  const toInches = input.unit === 'in' ? 1 : INCHES_PER_FOOT;
  const enteredWidthInches = input.width * toInches;
  const rolls = rule.rolls ?? [];
  const widthFeet = enteredWidthInches / INCHES_PER_FOOT;
  let roll = rolls.length ? pickRoll(rolls, widthFeet) : null;
  if (rolls.length && input.rollFeet !== undefined) {
    const chosen = rolls.find((r) => r.feet === input.rollFeet);
    if (!chosen) throw new RangeError(`There is no ${input.rollFeet} ft roll for this material`);
    if (chosen.feet < widthFeet - WIDTH_EPSILON) throw new RangeError(`The ${chosen.feet} ft roll is narrower than the job`);
    roll = chosen;
  }
  if (rolls.length && !roll) throw new RangeError(`Width is more than the widest roll (${Math.max(...rolls.map((r) => r.feet))} ft)`);
  // Charged on the size entered, except on a roll marked to bill at its measured width: a job entered in
  // feet on a `billAnyWidth` roll pays for the whole roll (9 ft on the 10 ft roll = 126 in); a job entered
  // in inches only does when it is as wide as the roll (36 in on the 3 ft sticker roll = 40 in).
  const fullRollWidth = roll ? enteredWidthInches >= roll.feet * INCHES_PER_FOOT - WIDTH_EPSILON : false;
  const billedWidthInches = roll?.billAtRoll && ((roll.billAnyWidth && input.unit === 'ft') || fullRollWidth) ? Math.max(enteredWidthInches, roll.inches) : enteredWidthInches;
  const billedHeightInches = input.height * toInches;
  const areaPerPieceSqFt = (billedWidthInches * billedHeightInches) / 144;
  const totalAreaSqFt = areaPerPieceSqFt * input.quantity;
  const ratePesewasPerSqFt = rule.ratesPesewasPerSqFt[input.priceBook];
  const basePesewas = roundMoney(totalAreaSqFt * ratePesewasPerSqFt, rule.roundingMode);
  const { breakdown: finishing, pesewas: finishingPesewas } = priceFinishing(rule, input.priceBook, input.finishing, normalizeNumber(areaPerPieceSqFt), totalAreaSqFt, input.quantity);
  const requiresDesignReview = input.needsDesign && input.confirmedDesignFeePesewas === undefined;
  // A fee staff confirm is used as entered (pesewas, so 2 decimal places).
  // The starting fee a customer sees is rounded to whole cedis like the print.
  const designFeePesewas = input.needsDesign
    ? roundMoney(input.confirmedDesignFeePesewas ?? rule.designMinimumPesewas, rule.roundingMode)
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
    ...(Object.keys(finishing).length ? { finishing } : {}),
    ...(roll ? { rollFeet: roll.feet, rollWidthInches: roll.inches } : {}),
  };

  const estimate: Omit<LargeFormatEstimate, 'fingerprint'> = {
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
    finishingPesewas,
    finishing,
    totalPesewas: basePesewas + designFeePesewas + finishingPesewas,
    requiresReview: requiresDesignReview,
    reviewReasons,
    roundingMode: rule.roundingMode,
    roundingStage: rule.roundingStage,
  };
  return { estimate, normalized };
};

export type SecretarialPower = 'light' | 'generator';
export interface SecretarialDiscount { active: boolean; minQuantity: number; type: 'percent' | 'amount_per_unit'; value: number }
export interface SecretarialQuote { unitPricePesewas: number; discountPesewas: number; totalPesewas: number; discounted: boolean }

/** A fixed-price secretarial line: the price for the power source, less the quantity discount when it applies. */
export const priceSecretarial = (
  service: { lightPesewas: number; generatorPesewas: number | null },
  power: SecretarialPower,
  quantity: number,
  discount?: SecretarialDiscount | null,
): SecretarialQuote => {
  const unitPricePesewas = power === 'generator' && service.generatorPesewas != null ? service.generatorPesewas : service.lightPesewas;
  const gross = unitPricePesewas * quantity;
  let discountPesewas = 0;
  if (discount?.active && quantity >= discount.minQuantity && discount.value > 0) {
    discountPesewas = discount.type === 'percent'
      ? Math.round((gross * Math.min(discount.value, 100)) / 100)
      : Math.min(Math.round(discount.value) * quantity, gross);
  }
  return { unitPricePesewas, discountPesewas, totalPesewas: roundUpToCedi(gross - discountPesewas), discounted: discountPesewas > 0 };
};
