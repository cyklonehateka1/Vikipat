import { MigrationInterface, QueryRunner } from 'typeorm';

export class MaterialPurchases1720000033000 implements MigrationInterface {
  name = 'MaterialPurchases1720000033000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "material_purchases" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "materialItemId" varchar NOT NULL, "materialName" varchar NOT NULL,
      "quantity" decimal(12,2) NOT NULL, "unit" varchar NOT NULL, "costPesewas" integer NOT NULL, "purchasedOn" varchar NOT NULL,
      "supplier" varchar NOT NULL DEFAULT '', "recordedBy" varchar NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_material_purchases_date" ON "material_purchases" ("purchasedOn")`);
    await queryRunner.query(`ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "feePesewas" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "proofUrl" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "takenBy" varchar NOT NULL DEFAULT ''`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "order_revisions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "orderId" varchar NOT NULL, "version" integer NOT NULL, "changes" text NOT NULL,
      "reason" text NOT NULL, "changedBy" varchar NOT NULL, "place" varchar NOT NULL DEFAULT '', "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_order_revisions_order" ON "order_revisions" ("orderId")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payment_transactions" DROP COLUMN IF EXISTS "proofUrl"`);
    await queryRunner.query(`ALTER TABLE "payment_transactions" DROP COLUMN IF EXISTS "feePesewas"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "order_revisions"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "takenBy"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "material_purchases"`);
  }
}
