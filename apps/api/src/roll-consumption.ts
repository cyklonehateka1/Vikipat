import { EntityManager } from 'typeorm';
import { pickRoll } from '@vikipat/pricing-engine';
import { MaterialConsumption, MaterialItem, MaterialRoll, MaterialStockActivity, ProductionJob, ServicePriceRule } from './entities';
import { parseRolls } from './roll-sizes';

const INCHES_PER_METRE = 1 / 0.0254;
// Tolerance for a stock line's stored width against the roll's real width.
const WIDTH_TOLERANCE_INCHES = 0.5;
const LENGTH_EPSILON = 1e-6;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** A stock line holds one roll width: its real width, or the nominal feet it is sold as. */
export function stockLineWidthMatches(item: Pick<MaterialItem, 'rollWidthMetres'>, roll: { feet: number; inches: number }) {
  if (item.rollWidthMetres == null) return false;
  const inches = item.rollWidthMetres * INCHES_PER_METRE;
  return Math.abs(inches - roll.inches) <= WIDTH_TOLERANCE_INCHES || Math.abs(inches - roll.feet * 12) <= WIDTH_TOLERANCE_INCHES;
}

export interface RollConsumptionResult {
  consumption: MaterialConsumption | null;
  /** Set when nothing was drawn and a person needs to act; says what to do. */
  note: string;
}

/**
 * Draws a job's material from the roll it was priced on: the same width, from
 * the roll with the least left that still has enough length, so part-used
 * rolls are finished first. When none fits, nothing is deducted and the note
 * suggests another roll. The caller must own a transaction.
 */
export async function computeRollConsumption(manager: EntityManager, job: ProductionJob, actor: string): Promise<RollConsumptionResult> {
  let spec: { width?: number; unit?: 'ft' | 'in'; totalAreaSqFt?: number; billing?: string; billedWidthInches?: number; rollFeet?: number; rollWidthInches?: number };
  try { spec = JSON.parse(job.specification || '{}'); } catch { spec = {}; }
  const { width, unit, totalAreaSqFt } = spec;
  if (!width || !totalAreaSqFt || width <= 0 || totalAreaSqFt <= 0) return { consumption: null, note: '' };

  const materials = manager.getRepository(MaterialItem);
  const lines = await materials.find({ where: { kind: 'roll', serviceCode: job.serviceCode } });
  if (!lines.length) return { consumption: null, note: '' };

  // Jobs priced before roll widths existed carry no roll, so work it out the same way pricing does.
  let roll = spec.rollWidthInches && spec.rollFeet ? { feet: spec.rollFeet, inches: spec.rollWidthInches } : null;
  if (!roll) {
    const rule = await manager.getRepository(ServicePriceRule).findOneBy({ code: job.serviceCode });
    roll = pickRoll(parseRolls(rule?.rolls), unit === 'in' ? width / 12 : width);
  }
  if (!roll) return { consumption: null, note: 'No roll width is set for this material, so log material use manually.' };

  // Length along the roll is height x pieces. Newer jobs are priced on the entered width, older ones on the roll's.
  const widthFeet = spec.billedWidthInches ? spec.billedWidthInches / 12 : unit === 'in' ? width / 12 : width;
  const lengthMetres = spec.billing === 'entered'
    ? round2((totalAreaSqFt / widthFeet) * 0.3048)
    : round2(((totalAreaSqFt * 144) / roll.inches) * 0.0254);

  const rollRepo = manager.getRepository(MaterialRoll);
  const rolls = (await rollRepo.find({ where: { serviceCode: job.serviceCode } })).filter((r) => r.remainingMetres > 0);
  const lineOf = (r: MaterialRoll) => lines.find((l) => l.id === r.materialItemId);
  const sameWidth = rolls.filter((r) => {
    const line = lineOf(r);
    return line && stockLineWidthMatches(line, roll!);
  });
  const fitting = sameWidth.filter((r) => r.remainingMetres >= lengthMetres - LENGTH_EPSILON).sort((a, b) => a.remainingMetres - b.remainingMetres);
  const chosen = fitting[0];

  if (!chosen) {
    const longest = [...sameWidth].sort((a, b) => b.remainingMetres - a.remainingMetres)[0];
    const wider = rolls
      .filter((r) => r.widthInches > roll!.inches + WIDTH_TOLERANCE_INCHES && r.remainingMetres >= lengthMetres - LENGTH_EPSILON)
      .sort((a, b) => a.widthInches - b.widthInches || a.remainingMetres - b.remainingMetres)[0];
    const parts = [`This job needs ${lengthMetres} m of the ${roll.feet} ft roll.`];
    parts.push(longest ? `The longest left is ${longest.label} with ${longest.remainingMetres} m.` : `No ${roll.feet} ft roll is in stock.`);
    parts.push(wider ? `${wider.label} (${wider.widthInches} in wide, ${wider.remainingMetres} m left) is the nearest roll that fits.` : 'No wider roll has enough either.');
    parts.push('Log material use manually.');
    return { consumption: null, note: parts.join(' ') };
  }

  const line = lineOf(chosen)!;
  const previous = line.stockQuantity;
  chosen.remainingMetres = round2(chosen.remainingMetres - lengthMetres);
  chosen.version += 1;
  await rollRepo.save(chosen);
  line.stockQuantity = round2(line.stockQuantity - lengthMetres);
  await materials.save(line);

  const stocks = manager.getRepository(MaterialStockActivity);
  await stocks.save(stocks.create({ materialItemId: line.id, materialName: line.name, previousQuantity: previous, newQuantity: line.stockQuantity, reason: `Job ${job.jobNumber} (${chosen.label})`, actorEmail: actor }));

  const consumption = manager.getRepository(MaterialConsumption);
  const saved = await consumption.save(consumption.create({ jobId: job.id, materialItemId: line.id, rollId: chosen.id, materialName: line.name, quantity: lengthMetres, unit: 'm', recordedBy: actor }));
  return { consumption: saved, note: '' };
}
