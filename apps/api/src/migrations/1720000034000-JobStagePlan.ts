import { MigrationInterface, QueryRunner } from 'typeorm';

export class JobStagePlan1720000034000 implements MigrationInterface {
  name = 'JobStagePlan1720000034000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "stagePlan" text NOT NULL DEFAULT ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "stagePlan"`);
  }
}
