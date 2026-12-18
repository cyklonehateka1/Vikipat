import { MigrationInterface, QueryRunner } from 'typeorm';

export class StaffMenuAccess1720000044000 implements MigrationInterface {
  name = 'StaffMenuAccess1720000044000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "access" text NOT NULL DEFAULT '{}'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "access"`);
  }
}
