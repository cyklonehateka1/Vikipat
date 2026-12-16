import { MigrationInterface, QueryRunner } from 'typeorm';

/** Groups materials so inks, hardware and machines sit apart from the print media. */
export class MaterialCategory1720000041000 implements MigrationInterface {
  name = 'MaterialCategory1720000041000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_items" ADD COLUMN IF NOT EXISTS "category" varchar NOT NULL DEFAULT 'media'`);
    await queryRunner.query(`UPDATE "material_items" SET "category" = 'ink' WHERE "kind" = 'count' AND "name" ILIKE '%ink%'`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_items" DROP COLUMN IF EXISTS "category"`);
  }
}
