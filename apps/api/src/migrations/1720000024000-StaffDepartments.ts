import { MigrationInterface, QueryRunner } from 'typeorm';

export class StaffDepartments1720000024000 implements MigrationInterface {
  name = 'StaffDepartments1720000024000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "departmentId" varchar`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "strict" boolean NOT NULL DEFAULT true`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "financeWindowDays" integer`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "departmentId"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "strict"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "financeWindowDays"`);
  }
}
