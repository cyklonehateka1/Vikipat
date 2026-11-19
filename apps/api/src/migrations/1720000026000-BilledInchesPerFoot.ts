import { MigrationInterface, QueryRunner } from 'typeorm';

/** Per-material inches charged per foot, for thick materials billed longer than they measure. */
export class BilledInchesPerFoot1720000026000 implements MigrationInterface {
  name = 'BilledInchesPerFoot1720000026000';
  private tables = ['service_price_rules', 'service_price_rule_versions', 'pricing_rule_drafts'];

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of this.tables) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "billedInchesPerFoot" double precision NOT NULL DEFAULT 12`);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of this.tables) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "billedInchesPerFoot"`);
    }
  }
}
