import { MigrationInterface, QueryRunner } from 'typeorm';

export class Departments1720000022000 implements MigrationInterface {
  name = 'Departments1720000022000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "departments" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "code" varchar NOT NULL UNIQUE, "name" varchar NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now())`,
    );
    await queryRunner.query(`INSERT INTO "departments" ("code","name") VALUES ('large_format','Large Format Jobs') ON CONFLICT ("code") DO NOTHING`);
    await queryRunner.query(`INSERT INTO "departments" ("code","name") VALUES ('customization_branding','Customization & Branding') ON CONFLICT ("code") DO NOTHING`);
    await queryRunner.query(`INSERT INTO "departments" ("code","name") VALUES ('secretarial','Secretarial Service') ON CONFLICT ("code") DO NOTHING`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "departments"`);
  }
}
