import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets staff manually correct a customer's name, company or phone numbers
 * without losing the prior value: every change is a new row here, never an
 * overwrite, and lockedFields on customers stops the next order's guest
 * details from silently reverting a manual correction.
 */
export class CustomerEdits1720000021000 implements MigrationInterface {
  name = 'CustomerEdits1720000021000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "lockedFields" text NOT NULL DEFAULT '[]'`);

    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "customer_edits" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "customerId" varchar NOT NULL,
      "field" varchar NOT NULL,
      "oldValue" text NOT NULL DEFAULT '',
      "newValue" text NOT NULL DEFAULT '',
      "editedBy" varchar NOT NULL,
      "editedAt" timestamptz NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_edits_customer_id" ON "customer_edits" ("customerId")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "customer_edits"`);
    await queryRunner.query(`ALTER TABLE "customers" DROP COLUMN IF EXISTS "lockedFields"`);
  }
}
