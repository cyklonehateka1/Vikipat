import { MigrationInterface, QueryRunner } from 'typeorm';

// Old measured widths by nominal feet, per material family.
const OLD: Record<string, Record<number, number>> = {
  flexy: { 3: 39, 4: 51, 5: 63, 6: 73, 7: 90, 8: 102, 10: 126 },
  pvc: { 3: 42, 4: 50, 5: 60 },
};
const FAMILY: Record<string, 'flexy' | 'pvc'> = { 'flexy-banner': 'flexy', 'flexy-banner-black-back': 'flexy', 'ash-back-pvc': 'pvc' };

/** The feet an old measured width belonged to, or null when it is not one of the standard widths. */
const feetFor = (family: 'flexy' | 'pvc', inches: number): number | null => {
  const hit = Object.entries(OLD[family]).find(([, old]) => Math.abs(old - inches) < 1);
  return hit ? Number(hit[0]) : null;
};

/** Flexy and PVC rolls are exactly their feet in inches: 10 ft is 120 in, not 126. */
export class ExactFlexyPvcWidths1720000040000 implements MigrationInterface {
  name = 'ExactFlexyPvcWidths1720000040000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const codes = Object.keys(FAMILY).map((c) => `'${c}'`).join(',');
    const update = (table: string, set: Record<string, unknown>, id: string) =>
      queryRunner.manager.createQueryBuilder().update(table).set(set).where('id = :id', { id }).execute();

    for (const table of ['service_price_rules', 'pricing_rule_drafts']) {
      const rows: { id: string; rolls: string }[] = await queryRunner.query(`SELECT "id", "rolls" FROM "${table}" WHERE "code" IN (${codes})`);
      for (const row of rows) {
        let rolls: { feet: number; inches: number }[];
        try { rolls = JSON.parse(row.rolls); } catch { continue; }
        if (!Array.isArray(rolls) || !rolls.length) continue;
        await update(table, { rolls: JSON.stringify(rolls.map((roll) => ({ ...roll, inches: roll.feet * 12 }))) }, row.id);
      }
    }

    const items: { id: string; serviceCode: string; rollWidthMetres: string | number }[] = await queryRunner.query(`SELECT "id", "serviceCode", "rollWidthMetres" FROM "material_items" WHERE "kind" = 'roll' AND "serviceCode" IN (${codes}) AND "rollWidthMetres" IS NOT NULL`);
    for (const item of items) {
      const feet = feetFor(FAMILY[item.serviceCode], Number(item.rollWidthMetres) / 0.0254);
      if (feet !== null) await update('material_items', { rollWidthMetres: feet * 12 * 0.0254 }, item.id);
    }

    const physical: { id: string; serviceCode: string; widthInches: string | number }[] = await queryRunner.query(`SELECT "id", "serviceCode", "widthInches" FROM "material_rolls" WHERE "serviceCode" IN (${codes})`);
    for (const roll of physical) {
      const feet = feetFor(FAMILY[roll.serviceCode], Number(roll.widthInches));
      if (feet !== null) await update('material_rolls', { widthInches: feet * 12 }, roll.id);
    }
  }

  async down(): Promise<void> {
    // The old measured widths are not restored; set them per roll in the Pricing studio if needed.
  }
}
