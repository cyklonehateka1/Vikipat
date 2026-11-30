import { MigrationInterface, QueryRunner } from 'typeorm';

/** Affiliate price book, finishing options and pull-up prices. */
export class FinishingAffiliatePullUp1720000029000 implements MigrationInterface {
  name = 'FinishingAffiliatePullUp1720000029000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['service_price_rules', 'pricing_rule_drafts', 'service_price_rule_versions']) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "affiliateRatePesewas" integer NOT NULL DEFAULT 0`);
      // Trade price: halfway between the employee and marketer rates until the admin sets it.
      await queryRunner.query(`UPDATE "${table}" SET "affiliateRatePesewas" = ROUND(("employeeRatePesewas" + "marketerRatePesewas") / 2.0) WHERE "affiliateRatePesewas" = 0`);
    }
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "finishing_options" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "code" varchar NOT NULL UNIQUE, "name" varchar NOT NULL, "active" boolean NOT NULL DEFAULT true,
      "serviceCodes" text NOT NULL DEFAULT '[]', "config" text NOT NULL DEFAULT '{}', "updatedBy" varchar NOT NULL DEFAULT 'system',
      "version" integer NOT NULL DEFAULT 1, "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "pullup_prices" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "material" varchar NOT NULL, "level" varchar NOT NULL, "sizeCm" integer NOT NULL,
      "pricePesewas" integer NOT NULL, "active" boolean NOT NULL DEFAULT true, "updatedBy" varchar NOT NULL DEFAULT 'system',
      "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_pullup_prices_option" ON "pullup_prices" ("material", "level", "sizeCm")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pullup_prices"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "finishing_options"`);
    for (const table of ['service_price_rules', 'pricing_rule_drafts', 'service_price_rule_versions']) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "affiliateRatePesewas"`);
    }
  }
}
