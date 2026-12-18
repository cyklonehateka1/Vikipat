import { MigrationInterface, QueryRunner } from 'typeorm';

export class ConsumptionEnteredUnit1720000045000 implements MigrationInterface {
  name = 'ConsumptionEnteredUnit1720000045000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "enteredUnit" varchar`);
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "enteredQuantity" decimal(12,2)`);
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "enteredWastedQuantity" decimal(12,2)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "enteredWastedQuantity"`);
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "enteredQuantity"`);
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "enteredUnit"`);
  }
}
