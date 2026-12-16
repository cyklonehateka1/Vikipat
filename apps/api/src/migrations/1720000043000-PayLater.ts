import { MigrationInterface, QueryRunner } from 'typeorm';

export class PayLater1720000043000 implements MigrationInterface {
  name = 'PayLater1720000043000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "payLater" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "voucherEmail" character varying NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "voucherName" character varying NOT NULL DEFAULT ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "voucherName"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "voucherEmail"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "payLater"`);
  }
}
