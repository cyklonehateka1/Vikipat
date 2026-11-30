import { randomUUID } from 'crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

/** Tracks each physical roll, and breaks existing roll stock into rolls so nothing is lost. */
export class RollStock1720000027000 implements MigrationInterface {
  name = 'RollStock1720000027000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "material_rolls" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "materialItemId" varchar NOT NULL, "serviceCode" varchar NOT NULL,
      "widthInches" decimal(12,4) NOT NULL, "label" varchar NOT NULL,
      "initialMetres" decimal(12,2) NOT NULL, "remainingMetres" decimal(12,2) NOT NULL,
      "receivedBy" varchar NOT NULL DEFAULT 'system', "version" integer NOT NULL DEFAULT 1,
      "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_material_rolls_item" ON "material_rolls" ("materialItemId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_material_rolls_service" ON "material_rolls" ("serviceCode")`);
    await queryRunner.query(`ALTER TABLE "material_consumption" ADD COLUMN IF NOT EXISTS "rollId" varchar`);

    const items: { id: string; serviceCode: string; rollWidthMetres: string; stockQuantity: string }[] = await queryRunner.query(
      `SELECT "id", "serviceCode", "rollWidthMetres", "stockQuantity" FROM "material_items" WHERE "kind" = 'roll' AND "serviceCode" IS NOT NULL AND "rollWidthMetres" IS NOT NULL AND "stockQuantity" > 0`);
    for (const item of items) {
      const lengthRows: { rollLengthMetres: number }[] = await queryRunner.query(`SELECT "rollLengthMetres" FROM "service_price_rules" WHERE "code" = $1`, [item.serviceCode]);
      const rollLength = Number(lengthRows[0]?.rollLengthMetres) || 50;
      const widthInches = Math.round((Number(item.rollWidthMetres) / 0.0254) * 100) / 100;
      let left = Number(item.stockQuantity);
      let n = 1;
      while (left > 0.004) {
        const initial = Math.min(rollLength, left);
        await queryRunner.query(
          `INSERT INTO "material_rolls" ("id", "materialItemId", "serviceCode", "widthInches", "label", "initialMetres", "remainingMetres", "receivedBy") VALUES ($1, $2, $3, $4, $5, $6, $6, 'system:import')`,
          [randomUUID(), item.id, item.serviceCode, widthInches, `Roll ${n}`, Math.round(initial * 100) / 100]);
        left -= initial;
        n += 1;
      }
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "material_consumption" DROP COLUMN IF EXISTS "rollId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "material_rolls"`);
  }
}
