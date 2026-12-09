import { MigrationInterface, QueryRunner } from 'typeorm';

export class MomoIncluded1720000037000 implements MigrationInterface {
  name = 'MomoIncluded1720000037000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "momoUpliftPesewas" integer NOT NULL DEFAULT 0`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "momoUpliftPesewas"`);
  }
}
