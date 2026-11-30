import { MigrationInterface, QueryRunner } from 'typeorm';

export class SmsSetting1720000031000 implements MigrationInterface {
  name = 'SmsSetting1720000031000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "store_settings" ADD COLUMN IF NOT EXISTS "smsNotificationsEnabled" boolean NOT NULL DEFAULT true`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "store_settings" DROP COLUMN IF EXISTS "smsNotificationsEnabled"`);
  }
}
