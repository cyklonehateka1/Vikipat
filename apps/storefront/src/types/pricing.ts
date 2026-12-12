export type DimensionUnit = "ft" | "in";

export type MaterialCategory = "banner" | "sticker" | "board" | "fabric" | "finish";

/** A print substrate, as served by the API — the storefront holds no rates or copy of its own. */
export interface PrintMaterial {
  code: string;
  name: string;
  category: MaterialCategory;
  description: string;
  typicalUses: string;
  badge?: string;
  /** Outcome slugs this material is recommended for — see outcomes.ts */
  outcomes: string[];
  imageUrl?: string;
  ratePesewasPerSqFt: number;
  designMinimumPesewas: number;
  /** Roll widths the material comes in. Priced at the roll's real width; not shown to customers. */
  rolls?: { feet: number; inches: number; billAtRoll?: boolean; billAnyWidth?: boolean }[];
  /** False for stock sold in set sizes only; then `fixedSizes` lists them. */
  allowCustomSize?: boolean;
  fixedSizes?: MaterialSize[];
  /** Lamination, cutting and eyelets this material offers. */
  finishing?: FinishingRules;
}

/** The finishing a material offers, as served by the API. Prices follow the same rules as the server. */
export interface FinishingRules {
  lamination?: { ratePesewasPerSqFt: number };
  cutting?: { ratePesewasPerSqFt: number };
  eyelets?: { extraPesewasEach: number; freeBands: { upToSqFt: number; free: number }[] };
}

/** What the customer ticked; `eyelets` is how many they want on each piece. */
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

export interface MaterialSize {
  label: string;
  width: number;
  height: number;
  unit: 'ft' | 'in';
}

export interface PrintJobSpec {
  serviceCode: string;
  serviceName: string;
  width: number;
  height: number;
  unit: DimensionUnit;
  quantity: number;
  needsDesign: boolean;
  notes?: string;
}

export interface CalculatedEstimate {
  serviceCode: string;
  serviceName: string;
  width: number;
  height: number;
  unit: DimensionUnit;
  quantity: number;
  areaPerPieceSqFt: number;
  totalAreaSqFt: number;
  ratePesewasPerSqFt: number;
  basePesewas: number;
  designFeePesewas: number;
  finishingPesewas?: number;
  finishing?: FinishingBreakdown;
  /** What was ticked, kept so the order can be re-priced and placed. */
  finishingSelection?: FinishingSelection;
  totalPesewas: number;
  requiresReview: boolean;
  reviewReasons: string[];
  designMessage: string | null;
  estimateId?: string;
  fingerprint?: string;
}
