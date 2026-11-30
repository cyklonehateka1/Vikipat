import { MigrationInterface, QueryRunner } from 'typeorm';

/** Remembers when the low-stock email went out so it is sent once per dip below the level. */
export class LowStockNotice1720000028000 implements MigrationInterface {
  name = 'LowStockNotice1720000028000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_items" ADD COLUMN IF NOT EXISTS "lowStockNotifiedAt" timestamp`);
    // Items already low when this ships are marked as told, so the first sweep does not email about old news.
    await queryRunner.query(`UPDATE "material_items" SET "lowStockNotifiedAt" = now() WHERE "stockQuantity" <= "lowStockThreshold"`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_items" DROP COLUMN IF EXISTS "lowStockNotifiedAt"`);
  }
}
