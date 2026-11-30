import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The tables added in the last few releases were created without an automatic id,
 * so the first insert failed. Give them the same default as every older table.
 */
export class UuidDefaults1720000032000 implements MigrationInterface {
  name = 'UuidDefaults1720000032000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['material_rolls', 'finishing_options', 'pullup_prices', 'expenses', 'expense_revisions']) {
      await queryRunner.query(`ALTER TABLE "${table}" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`);
    }
  }

  async down(): Promise<void> {
    // The default is harmless to keep.
  }
}
