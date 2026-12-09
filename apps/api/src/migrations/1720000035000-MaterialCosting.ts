import { MigrationInterface, QueryRunner } from 'typeorm';

export class MaterialCosting1720000035000 implements MigrationInterface {
  name = 'MaterialCosting1720000035000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_rolls" ADD COLUMN IF NOT EXISTS "unitCostPesewas" decimal(14,4) NOT NULL DEFAULT 0`);
    for (const column of [`"wastedQuantity" decimal(12,2) NOT NULL DEFAULT 0`, `"wasteReason" varchar NOT NULL DEFAULT ''`, `"wasteNote" varchar NOT NULL DEFAULT ''`, `"unitCostPesewas" decimal(14,4) NOT NULL DEFAULT 0`, `"costPesewas" integer NOT NULL DEFAULT 0`]) {
      await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS ${column}`);
    }
    await queryRunner.query(`ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "materialPurchaseId" varchar NOT NULL DEFAULT ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const name of ['wastedQuantity', 'wasteReason', 'wasteNote', 'unitCostPesewas', 'costPesewas']) {
      await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "${name}"`);
    }
    await queryRunner.query(`ALTER TABLE "expenses" DROP COLUMN IF EXISTS "materialPurchaseId"`);
    await queryRunner.query(`ALTER TABLE "material_rolls" DROP COLUMN IF EXISTS "unitCostPesewas"`);
  }
}
