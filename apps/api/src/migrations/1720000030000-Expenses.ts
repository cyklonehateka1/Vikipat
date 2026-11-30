import { MigrationInterface, QueryRunner } from 'typeorm';

export class Expenses1720000030000 implements MigrationInterface {
  name = 'Expenses1720000030000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "expenses" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "expenseDate" varchar NOT NULL, "category" varchar NOT NULL, "description" varchar NOT NULL DEFAULT '',
      "amountPesewas" integer NOT NULL, "paidTo" varchar NOT NULL DEFAULT '', "method" varchar NOT NULL DEFAULT 'cash',
      "reference" varchar NOT NULL DEFAULT '', "receiptUrl" varchar NOT NULL DEFAULT '', "recordedBy" varchar NOT NULL,
      "status" varchar NOT NULL DEFAULT 'recorded', "voidReason" varchar NOT NULL DEFAULT '', "voidedBy" varchar NOT NULL DEFAULT '',
      "voidedAt" timestamp, "version" integer NOT NULL DEFAULT 1,
      "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_expenses_date" ON "expenses" ("expenseDate")`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "expense_revisions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "expenseId" varchar NOT NULL, "version" integer NOT NULL, "snapshot" text NOT NULL,
      "changedBy" varchar NOT NULL, "reason" varchar NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_expense_revisions_expense" ON "expense_revisions" ("expenseId")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "expense_revisions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "expenses"`);
  }
}
