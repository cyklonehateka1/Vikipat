type Family = 'length' | 'area' | 'volume' | 'mass';
type Known = { family: Family; label: string; perBase: number };

// perBase is how many of the family's base unit (m, sq ft, l, kg) one of this unit is.
const UNITS: Record<string, Known> = {
  m: { family: 'length', label: 'm', perBase: 1 },
  cm: { family: 'length', label: 'cm', perBase: 0.01 },
  mm: { family: 'length', label: 'mm', perBase: 0.001 },
  ft: { family: 'length', label: 'ft', perBase: 0.3048 },
  in: { family: 'length', label: 'in', perBase: 0.0254 },
  yd: { family: 'length', label: 'yd', perBase: 0.9144 },
  sqft: { family: 'area', label: 'sq ft', perBase: 1 },
  sqm: { family: 'area', label: 'sq m', perBase: 10.763910416709722 },
  sqin: { family: 'area', label: 'sq in', perBase: 1 / 144 },
  l: { family: 'volume', label: 'l', perBase: 1 },
  ml: { family: 'volume', label: 'ml', perBase: 0.001 },
  kg: { family: 'mass', label: 'kg', perBase: 1 },
  g: { family: 'mass', label: 'g', perBase: 0.001 },
};

const ALIASES: Record<string, string> = {
  metre: 'm', metres: 'm', meter: 'm', meters: 'm', mtr: 'm', mtrs: 'm',
  centimetre: 'cm', centimetres: 'cm', centimeter: 'cm', centimeters: 'cm',
  millimetre: 'mm', millimetres: 'mm', millimeter: 'mm', millimeters: 'mm',
  feet: 'ft', foot: 'ft', inch: 'in', inches: 'in', yard: 'yd', yards: 'yd',
  sqfeet: 'sqft', sqfoot: 'sqft', squarefeet: 'sqft', squarefoot: 'sqft', ft2: 'sqft',
  sqmetre: 'sqm', sqmetres: 'sqm', sqmeter: 'sqm', sqmeters: 'sqm', squaremetre: 'sqm', squaremetres: 'sqm', squaremeter: 'sqm', squaremeters: 'sqm', m2: 'sqm',
  sqinch: 'sqin', sqinches: 'sqin', squareinch: 'sqin', squareinches: 'sqin', in2: 'sqin',
  litre: 'l', litres: 'l', liter: 'l', liters: 'l', ltr: 'l', ltrs: 'l',
  millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  kilogram: 'kg', kilograms: 'kg', kgs: 'kg', gram: 'g', grams: 'g', gm: 'g',
};

const known = (unit: string): Known | null => {
  const key = unit.toLowerCase().replace(/[\s.\-_]/g, '');
  return UNITS[ALIASES[key] ?? key] ?? null;
};

/** Units a quantity can be entered in for a stock line counted in `stockUnit`: its own, then the ones it converts to. */
export const unitChoices = (stockUnit: string): string[] => {
  const own = known(stockUnit);
  if (!own) return [stockUnit];
  const rest = Object.values(UNITS).filter((u) => u.family === own.family && u.label !== own.label).map((u) => u.label);
  return [stockUnit, ...rest];
};

export const sameUnit = (a: string, b: string): boolean => {
  const x = known(a);
  const y = known(b);
  return x && y ? x.label === y.label : a.trim().toLowerCase() === b.trim().toLowerCase();
};

/** `quantity` entered in `from`, expressed in `to`; null when the two cannot be converted. */
export const convertQuantity = (quantity: number, from: string, to: string): number | null => {
  if (sameUnit(from, to)) return quantity;
  const a = known(from);
  const b = known(to);
  if (!a || !b || a.family !== b.family) return null;
  return (quantity * a.perBase) / b.perBase;
};
