import { MigrationInterface, QueryRunner } from 'typeorm';

export class RollFitChoice1720000036000 implements MigrationInterface {
  name = 'RollFitChoice1720000036000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "fitWarning" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "fitBypassed" boolean NOT NULL DEFAULT false`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "fitBypassed"`);
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "fitWarning"`);
  }
}
