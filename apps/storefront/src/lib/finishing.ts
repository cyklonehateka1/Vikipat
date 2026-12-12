import type { FinishingBreakdown, FinishingRules, FinishingSelection, PrintMaterial } from "../types/pricing.ts";

/** Free eyelets for a banner: the first size band it fits in, else the last band's. */
export function freeEyelets(rules: FinishingRules, areaPerPieceSqFt: number): number {
  const bands = [...(rules.eyelets?.freeBands ?? [])].sort((a, b) => a.upToSqFt - b.upToSqFt);
  return (bands.find((band) => areaPerPieceSqFt <= band.upToSqFt) ?? bands[bands.length - 1])?.free ?? 0;
}

/** Always rounds up to one decimal place of a cedi; float noise must not tip an exact amount over. */
export const roundUpToTenth = (pesewas: number) => Math.ceil(Number((pesewas / 10).toFixed(6))) * 10;

/** Same arithmetic as the server's pricing engine; the server's figure is the one charged. */
export function priceFinishing(
  material: PrintMaterial,
  selection: FinishingSelection | undefined,
  areaPerPieceSqFt: number,
  totalAreaSqFt: number,
  quantity: number,
): { breakdown: FinishingBreakdown; pesewas: number } {
  const rules = material.finishing ?? {};
  const breakdown: FinishingBreakdown = {};
  let pesewas = 0;
  if (selection?.lamination && rules.lamination) {
    const price = roundUpToTenth(totalAreaSqFt * rules.lamination.ratePesewasPerSqFt);
    breakdown.lamination = { pesewas: price };
    pesewas += price;
  }
  if (selection?.cutting && rules.cutting) {
    const price = roundUpToTenth(totalAreaSqFt * rules.cutting.ratePesewasPerSqFt);
    breakdown.cutting = { pesewas: price };
    pesewas += price;
  }
  if (selection?.eyelets && rules.eyelets) {
    const free = freeEyelets(rules, areaPerPieceSqFt);
    const extra = Math.max(0, selection.eyelets - free);
    const price = roundUpToTenth(extra * quantity * rules.eyelets.extraPesewasEach);
    breakdown.eyelets = { requested: selection.eyelets, free, extra, pesewas: price };
    pesewas += price;
  }
  return { breakdown, pesewas };
}

/** The ticked finishing in words, for the cart and the order note. */
export function describeFinishing(selection: FinishingSelection | undefined, breakdown?: FinishingBreakdown): string {
  if (!selection) return "";
  const parts: string[] = [];
  if (selection.lamination) parts.push("Lamination");
  if (selection.cutting) parts.push("Cutting");
  if (selection.eyelets) {
    const extra = breakdown?.eyelets?.extra;
    parts.push(`${selection.eyelets} eyelets${extra ? ` (${extra} extra)` : ""}`);
  }
  return parts.join(", ");
}

/** The selection as the API expects it, or undefined when nothing is ticked. */
export function cleanSelection(selection: FinishingSelection | undefined): FinishingSelection | undefined {
  if (!selection) return undefined;
  const clean: FinishingSelection = {};
  if (selection.lamination) clean.lamination = true;
  if (selection.cutting) clean.cutting = true;
  if (selection.eyelets && selection.eyelets >= 1) clean.eyelets = Math.floor(selection.eyelets);
  return Object.keys(clean).length ? clean : undefined;
}
