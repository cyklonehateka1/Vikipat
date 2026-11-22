import { MigrationInterface, QueryRunner } from 'typeorm';

/** Roll widths and default roll length per material, replacing the per-foot extra length setting. */
export class MaterialRolls1720000026000 implements MigrationInterface {
  name = 'MaterialRolls1720000026000';
  private tables = ['service_price_rules', 'service_price_rule_versions', 'pricing_rule_drafts'];

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of this.tables) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "rolls" text NOT NULL DEFAULT '[]'`);
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "rollLengthMetres" double precision NOT NULL DEFAULT 50`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "billedInchesPerFoot"`);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of this.tables) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "billedInchesPerFoot" double precision NOT NULL DEFAULT 12`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "rollLengthMetres"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "rolls"`);
    }
  }
}
