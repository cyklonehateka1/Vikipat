import { CalculatedEstimate, DimensionUnit, FinishingSelection, PrintMaterial } from "../types/pricing";
import { cleanSelection, priceFinishing } from "./finishing";
import { API_BASE } from "./api";
import { chargedWidth } from "./rolls";

export function computeLocalEstimate(
  material: PrintMaterial,
  width: number,
  height: number,
  unit: DimensionUnit,
  quantity: number,
  needsDesign: boolean,
  finishing?: FinishingSelection,
): CalculatedEstimate {
  const ratePesewas = material.ratePesewasPerSqFt;

  const billedWidth = chargedWidth(material, width, unit);
  const areaPerPieceSqFt =
    unit === "in" ? (billedWidth * height) / 144 : billedWidth * height;
  const totalAreaSqFt = areaPerPieceSqFt * quantity;

  // Raw base in pesewas
  const rawBasePesewas = totalAreaSqFt * ratePesewas;
  // Nearest-cedi policy (rounds to nearest 100 pesewas)
  const basePesewas = Math.round(rawBasePesewas / 100) * 100;

  // Same as the API: the starting design fee is shown in whole cedis.
  const designFeePesewas = needsDesign ? Math.round(material.designMinimumPesewas / 100) * 100 : 0;
  const selection = cleanSelection(finishing);
  const priced = priceFinishing(material, selection, areaPerPieceSqFt, totalAreaSqFt, quantity);
  const totalPesewas = basePesewas + designFeePesewas + priced.pesewas;

  return {
    serviceCode: material.code,
    serviceName: material.name,
    width,
    height,
    unit,
    quantity,
    areaPerPieceSqFt: Number(areaPerPieceSqFt.toFixed(3)),
    totalAreaSqFt: Number(totalAreaSqFt.toFixed(3)),
    ratePesewasPerSqFt: ratePesewas,
    basePesewas,
    designFeePesewas,
    finishingPesewas: priced.pesewas,
    finishing: priced.breakdown,
    finishingSelection: selection,
    totalPesewas,
    requiresReview: needsDesign,
    reviewReasons: needsDesign ? ["design_fee_requires_review"] : [],
    designMessage: needsDesign
      ? `Design work starts from GH₵${Math.round(material.designMinimumPesewas / 100)}. Final fee is confirmed upon artwork brief review.`
      : null,
  };
}

export async function fetchServerEstimate(
  material: PrintMaterial,
  width: number,
  height: number,
  unit: DimensionUnit,
  quantity: number,
  needsDesign: boolean,
  finishing?: FinishingSelection,
): Promise<CalculatedEstimate> {
  try {
    const response = await fetch(`${API_BASE}/estimates/large-format`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serviceCode: material.code,
        width,
        height,
        unit,
        quantity,
        needsDesign,
        ...(cleanSelection(finishing) ? { finishing: cleanSelection(finishing) } : {}),
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return {
        serviceCode: data.serviceCode,
        serviceName: data.name || data.serviceName,
        width: data.width,
        height: data.height,
        unit: data.unit,
        quantity: data.quantity,
        areaPerPieceSqFt: data.areaSqFt ?? data.areaPerPieceSqFt,
        totalAreaSqFt: data.totalAreaSqFt,
        ratePesewasPerSqFt: data.ratePesewas ?? data.ratePesewasPerSqFt,
        basePesewas: data.basePesewas,
        designFeePesewas: data.designFeePesewas,
        finishingPesewas: data.finishingPesewas ?? 0,
        finishing: data.finishing,
        finishingSelection: cleanSelection(finishing),
        totalPesewas: data.totalPesewas,
        requiresReview: data.requiresReview,
        reviewReasons: data.reviewReasons || [],
        designMessage: data.designMessage,
        estimateId: data.estimateId,
        fingerprint: data.fingerprint,
      };
    }
  } catch (err) {
    console.warn("Using client-side pricing engine fallback", err);
  }

  return computeLocalEstimate(material, width, height, unit, quantity, needsDesign, finishing);
}
