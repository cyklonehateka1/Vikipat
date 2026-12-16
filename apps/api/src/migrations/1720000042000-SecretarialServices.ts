import { MigrationInterface, QueryRunner } from 'typeorm';

export interface SecretarialSeed { code: string; category: string; name: string; unit: string; light: number; generator: number | null; active?: boolean; note?: string }

const row = (code: string, category: string, name: string, unit: string, light: number, generator: number | null, extra: Pick<SecretarialSeed, 'active' | 'note'> = {}): SecretarialSeed => ({ code, category, name, unit, light, generator, ...extra });

const BINDING_A4: [number, number][] = [[6, 800], [8, 1000], [10, 1200], [12, 1400], [14, 1500], [16, 1600], [18, 1700], [20, 1800], [22, 2000], [24, 2200], [26, 2400], [30, 2500], [36, 2800], [51, 3800]];
const BINDING_A3: [number, number][] = [[6, 1200], [8, 1400], [10, 1600], [12, 1700], [14, 1800], [16, 2000], [18, 2200], [20, 2400], [22, 2600], [24, 2700], [26, 2800], [28, 3000], [30, 3200], [36, 3800], [51, 4000]];
const CHECK = 'Printed price list looks like a typo. Confirm with the owner.';

/** The annex price list, in pesewas. Light and generator are the two columns of the printed list. */
export const SECRETARIAL_SEED: SecretarialSeed[] = [
  row('bw-copy-a4-front', 'Black and white photocopy', 'Photocopy A4 (front)', 'copy', 100, 150),
  row('bw-copy-a4-both', 'Black and white photocopy', 'Photocopy A4 (front and back)', 'copy', 150, 200),
  row('bw-copy-a3-front', 'Black and white photocopy', 'Photocopy A3 (front)', 'copy', 300, 400),
  row('bw-copy-a3-both', 'Black and white photocopy', 'Photocopy A3 (front and back)', 'copy', 500, 600),
  row('bw-copy-envelope', 'Black and white photocopy', 'Photocopy envelope', 'envelope', 100, 120),
  row('bw-print-a4-front', 'Black and white printing', 'Printing A4 (front)', 'page', 150, 200),
  row('bw-print-a4-both', 'Black and white printing', 'Printing A4 (front and back)', 'page', 300, 250, { note: CHECK }),
  row('bw-print-a3-front', 'Black and white printing', 'Printing A3 (front)', 'page', 400, 500),
  row('bw-print-a3-both', 'Black and white printing', 'Printing A3 (front and back)', 'page', 700, 800),
  row('bw-print-envelope-50', 'Black and white printing', 'Printing envelope (50 and above)', 'envelope', 120, 150),
  row('typing-print-a4', 'Typing and printing', 'Typing and printing A4', 'page', 1000, 1500),
  row('typing-print-a4-no-draft', 'Typing and printing', 'Typing and printing A4 (without draft)', 'page', 1500, 2000),
  row('typing-a4', 'Typing and printing', 'Typing A4 (per page)', 'page', 800, 1000),
  row('typing-print-a3', 'Typing and printing', 'Typing and printing A3', 'page', 2000, 2500),
  row('typing-a3', 'Typing and printing', 'Typing A3 (per page)', 'page', 1500, 2000),
  row('typing-for-sale', 'Typing and printing', 'For sale (two copies)', 'set', 600, 800),
  row('scan-page', 'On internet service', 'Scanning (per page)', 'page', 200, 250),
  row('scan-email-1', 'On internet service', 'Scanning and emailing (price 1)', 'job', 400, 400, { active: false, note: 'The list gives 4.00/5.00/6.00 without saying what decides it. Switch on once known.' }),
  row('scan-email-2', 'On internet service', 'Scanning and emailing (price 2)', 'job', 500, 500, { active: false, note: 'See price 1.' }),
  row('scan-email-3', 'On internet service', 'Scanning and emailing (price 3)', 'job', 600, 600, { active: false, note: 'See price 1.' }),
  row('internet-print-bw', 'On internet service', 'Internet printing (black and white, 1 or 2)', 'page', 500, 600),
  row('result-check', 'On internet service', 'Result checking and printing (without card)', 'job', 1000, 1500),
  row('result-check-card', 'On internet service', 'Result checking and printing (with card)', 'job', 2500, 3000),
  row('bece-placement', 'On internet service', 'B.E.C.E placement checking and printing', 'job', 3000, 3500),
  row('colour-print-a4-text', 'Colour printing', 'Printing A4 (text document)', 'page', 300, 400),
  row('colour-print-a4-both', 'Colour printing', 'Printing A4 (front and back)', 'page', 600, 800),
  row('colour-print-a4-picdoc', 'Colour printing', 'Full colour A4 (picture with document)', 'page', 800, 1000),
  row('colour-print-a4-pic', 'Colour printing', 'Full colour A4 (picture only)', 'page', 400, 500),
  row('colour-print-a3-text', 'Colour printing', 'Printing A3 (text document)', 'page', 600, 800),
  row('colour-print-a3-picdoc', 'Colour printing', 'Full colour A3 (picture with document)', 'page', 700, 800, { note: CHECK }),
  row('colour-print-a3-both', 'Colour printing', 'Printing A3 (front and back)', 'page', 1000, 1400),
  row('colour-print-for-sale', 'Colour printing', 'Printing for sale (two copies)', 'set', 600, 700),
  row('colour-print-envelope-50', 'Colour printing', 'Printing envelope (50 and above, without envelope)', 'envelope', 150, 180),
  row('colour-print-envelope-under-50', 'Colour printing', 'Printing envelope (less than 50, without envelope)', 'envelope', 150, 180),
  row('colour-print-envelope-full', 'Colour printing', 'Printing envelope (full colour, without envelope)', 'envelope', 150, 180),
  row('colour-copy-a4-front', 'Colour photocopy', 'Photocopy A4 (front)', 'copy', 200, 250),
  row('colour-copy-a4-both', 'Colour photocopy', 'Photocopy A4 (front and back)', 'copy', 400, 450),
  row('colour-copy-a3-front', 'Colour photocopy', 'Photocopy A3 (front)', 'copy', 400, 500),
  row('colour-copy-a3-both', 'Colour photocopy', 'Photocopy A3 (front and back)', 'copy', 800, 1000),
  row('colour-copy-envelope', 'Colour photocopy', 'Photocopy envelope', 'envelope', 150, 150),
  row('colour-copy-id-front', 'Colour photocopy', 'Photocopy I.D (front only)', 'copy', 200, 300),
  row('colour-copy-id-both', 'Colour photocopy', 'Photocopy I.D card (front and back)', 'copy', 300, 400),
  row('lamination-id', 'Lamination', 'Lamination I.D card', 'piece', 200, null),
  row('lamination-a5', 'Lamination', 'Lamination A5', 'piece', 250, null),
  row('lamination-a4', 'Lamination', 'Lamination A4', 'piece', 300, null),
  row('lamination-a3', 'Lamination', 'Lamination A3', 'piece', 500, null),
  ...BINDING_A4.map(([mm, price]) => row(`binding-a4-${mm}`, 'Binding A4', `Binding A4 ${mm} mm`, 'book', price, null)),
  ...BINDING_A3.map(([mm, price]) => row(`binding-a3-${mm}`, 'Binding A3', `Binding A3 ${mm} mm`, 'book', price, null)),
];

/** The fixed catalogue of secretarial services. Staff pick from it; they never type a price. */
export class SecretarialServices1720000042000 implements MigrationInterface {
  name = 'SecretarialServices1720000042000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "secretarial_services" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "code" varchar NOT NULL UNIQUE,
      "category" varchar NOT NULL,
      "name" varchar NOT NULL,
      "unit" varchar NOT NULL,
      "lightPesewas" integer NOT NULL,
      "generatorPesewas" integer,
      "active" boolean NOT NULL DEFAULT true,
      "sortOrder" integer NOT NULL DEFAULT 0,
      "note" varchar NOT NULL DEFAULT '',
      "version" integer NOT NULL DEFAULT 1,
      "createdAt" timestamp NOT NULL DEFAULT now(),
      "updatedAt" timestamp NOT NULL DEFAULT now())`);
    for (const [index, s] of SECRETARIAL_SEED.entries()) {
      await queryRunner.query(
        `INSERT INTO "secretarial_services" ("code", "category", "name", "unit", "lightPesewas", "generatorPesewas", "active", "sortOrder", "note") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT ("code") DO NOTHING`,
        [s.code, s.category, s.name, s.unit, s.light, s.generator, s.active ?? true, index, s.note ?? '']);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "secretarial_services"`);
  }
}
