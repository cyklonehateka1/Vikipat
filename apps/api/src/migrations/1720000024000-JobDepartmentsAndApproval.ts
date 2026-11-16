import { MigrationInterface, QueryRunner } from 'typeorm';

export class JobDepartmentsAndApproval1720000024000 implements MigrationInterface {
  name = 'JobDepartmentsAndApproval1720000024000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "departmentId" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "internalApprovalStatus" varchar NOT NULL DEFAULT 'pending'`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "clientApprovalStatus" varchar NOT NULL DEFAULT 'pending'`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "technique" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`UPDATE "production_jobs" SET "departmentId" = (SELECT "id" FROM "departments" WHERE "code" = 'large_format') WHERE "departmentId" = ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "departmentId"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "internalApprovalStatus"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "clientApprovalStatus"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "technique"`);
  }
}
