import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Once staff manually correct a customer's name, company or phone, the next
 * guest order must not silently revert it. lockedFields records which
 * fields a human has touched.
 */
export class CustomerLockedFields1720000022000 implements MigrationInterface {
  name = 'CustomerLockedFields1720000022000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "lockedFields" text NOT NULL DEFAULT '[]'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "customers" DROP COLUMN IF EXISTS "lockedFields"`);
  }
}
