import { MigrationInterface, QueryRunner } from 'typeorm';

/** Every material is charged at the roll it is cut from for jobs entered in feet, not just flexy. */
export class AllRollsBillAtRoll1720000039000 implements MigrationInterface {
  name = 'AllRollsBillAtRoll1720000039000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['service_price_rules', 'pricing_rule_drafts']) {
      const rows: { id: string; rolls: string }[] = await queryRunner.query(`SELECT "id", "rolls" FROM "${table}"`);
      for (const row of rows) {
        let rolls: { feet: number; inches: number }[];
        try { rolls = JSON.parse(row.rolls); } catch { continue; }
        if (!Array.isArray(rolls) || !rolls.length) continue;
        const flagged = JSON.stringify(rolls.map(({ feet, inches }) => ({ feet, inches, billAtRoll: true, billAnyWidth: true })));
        await queryRunner.manager.createQueryBuilder().update(table).set({ rolls: flagged }).where('id = :id', { id: row.id }).execute();
      }
    }
  }

  async down(): Promise<void> {
    // Rolls keep the flags; turning them off per roll is done in the Pricing studio.
  }
}
