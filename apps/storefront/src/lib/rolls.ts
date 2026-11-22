import type { DimensionUnit, PrintMaterial } from '../types/pricing';

/** Mirrors the API: a job is cut from the narrowest roll whose nominal width fits it. */
export function rollFor(material: PrintMaterial | undefined, width: number, unit: DimensionUnit) {
  const rolls = material?.rolls ?? [];
  if (!rolls.length) return null;
  const feet = unit === 'in' ? width / 12 : width;
  return [...rolls].sort((a, b) => a.feet - b.feet).find((roll) => roll.feet >= feet - 1e-6) ?? null;
}

/** The widest nominal width in feet, or null when the material has no rolls. */
export function widestFeet(material: PrintMaterial | undefined) {
  const rolls = material?.rolls ?? [];
  return rolls.length ? Math.max(...rolls.map((roll) => roll.feet)) : null;
}

export function isTooWide(material: PrintMaterial | undefined, width: number | null, unit: DimensionUnit) {
  return width !== null && Boolean(material?.rolls?.length) && rollFor(material, width, unit) === null;
}

/** Width the job is charged at, in the entered unit. */
export function chargedWidth(material: PrintMaterial | undefined, width: number, unit: DimensionUnit) {
  const roll = rollFor(material, width, unit);
  if (!roll) return width;
  return unit === 'in' ? roll.inches : roll.inches / 12;
}
