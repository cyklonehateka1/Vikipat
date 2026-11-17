import { MigrationInterface, QueryRunner } from 'typeorm';

export class JobDepartmentsAndApproval1720000025000 implements MigrationInterface {
  name = 'JobDepartmentsAndApproval1720000025000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "departmentId" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "internalApprovalStatus" varchar NOT NULL DEFAULT 'pending'`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "clientApprovalStatus" varchar NOT NULL DEFAULT 'pending'`);
    await queryRunner.query(`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "technique" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`UPDATE "production_jobs" SET "departmentId" = (SELECT "id" FROM "departments" WHERE "code" = 'large_format') WHERE "departmentId" = ''`);
    // Every existing job is a large-format job (no other kind existed before this
    // release), so map its old stage name onto the new Large Format stage list.
    const STAGE_RENAME: Record<string, string> = {
      artwork_review: 'design', proofing: 'internal_review', production_ready: 'client_review',
      in_production: 'convert', quality_check: 'print', ready: 'finishing', fulfilled: 'deliver',
    };
    for (const [from, to] of Object.entries(STAGE_RENAME)) {
      await queryRunner.query(`UPDATE "production_jobs" SET "stage" = $1 WHERE "stage" = $2`, [to, from]);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "departmentId"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "internalApprovalStatus"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "clientApprovalStatus"`);
    await queryRunner.query(`ALTER TABLE "production_jobs" DROP COLUMN IF EXISTS "technique"`);
  }
}
