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

/** Width charged for a job: the size entered, except on a roll set to charge at its width: a job entered in feet, or a full-width job in inches (3 ft sticker = 40 in). */
export function billedWidth(material: PrintMaterial | undefined, width: number, unit: DimensionUnit) {
  const roll = rollFor(material, width, unit);
  if (!roll?.billAtRoll) return width;
  const widthInches = unit === 'in' ? width : width * 12;
  if (!(roll.billAnyWidth && unit === 'ft') && widthInches < roll.feet * 12 - 1e-6) return width;
  return unit === 'in' ? Math.max(width, roll.inches) : Math.max(width, roll.inches / 12);
}
