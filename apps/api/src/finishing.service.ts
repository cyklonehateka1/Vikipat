import { BadRequestException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { FinishingRules } from '@vikipat/pricing-engine';
import { UpdateFinishingDto } from './dto';
import { AuditLog, FinishingOption, ServicePriceRule } from './entities';

type Code = FinishingOption['code'];

// Lamination and cutting finishing use the rates of these services, so each price book has its own.
export const LAMINATION_SERVICE = 'lamination';
export const CUTTING_SERVICE = 'cutting-only';

const BANNERS = ['flexy-banner', 'flexy-banner-black-back', 'white-back'];
const STICKERS = ['sav-sticker', 'transparent-sav', 'reflective-sav', 'oneway-vision', 'photopaper', 'ash-back-pvc'];

// Starting prices; the admin changes them in Pricing studio.
const DEFAULTS: { code: Code; name: string; serviceCodes: string[]; config: Record<string, unknown> }[] = [
  { code: 'lamination', name: 'Lamination', serviceCodes: ['sav-sticker', 'photopaper', 'ash-back-pvc'], config: { ratePesewasPerSqFt: 180 } },
  { code: 'cutting', name: 'Cutting', serviceCodes: ['sav-sticker', 'transparent-sav'], config: { ratePesewasPerSqFt: 150 } },
  { code: 'eyelets', name: 'Eyelets', serviceCodes: BANNERS, config: { extraPesewasEach: 100, freeBands: [{ upToSqFt: 6, free: 4 }, { upToSqFt: 18, free: 6 }, { upToSqFt: 40, free: 8 }, { upToSqFt: 80, free: 12 }, { upToSqFt: 150, free: 16 }] } },
];

const parse = <T>(raw: string, fallback: T): T => { try { return JSON.parse(raw) as T; } catch { return fallback; } };

@Injectable()
export class FinishingService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(FinishingOption) private readonly options: Repository<FinishingOption>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
    @InjectRepository(ServicePriceRule) private readonly rules: Repository<ServicePriceRule>,
  ) {}

  async onApplicationBootstrap() {
    if (!(await this.rules.existsBy({ code: LAMINATION_SERVICE }))) {
      await this.rules.save(this.rules.create({
        code: LAMINATION_SERVICE, name: 'Lamination only', material: 'client-supplied', category: 'finish', calculator: 'large_format_area',
        employeeRatePesewas: 170, marketerRatePesewas: 180, affiliateRatePesewas: 180, walkInRatePesewas: 200, onlineRatePesewas: 200,
        description: 'Lamination on a print the customer brings in.', sortOrder: 90,
      }));
    }
    for (const preset of DEFAULTS) {
      if (await this.options.existsBy({ code: preset.code })) continue;
      await this.options.save(this.options.create({ code: preset.code, name: preset.name, serviceCodes: JSON.stringify(preset.serviceCodes), config: JSON.stringify(preset.config) }));
    }
  }

  private view(option: FinishingOption) {
    return { code: option.code, name: option.name, active: option.active, version: option.version, updatedAt: option.updatedAt, updatedBy: option.updatedBy, serviceCodes: parse<string[]>(option.serviceCodes, []), ...parse<Record<string, unknown>>(option.config, {}) };
  }

  async list() {
    const [rows, services] = [await this.options.find(), await this.services()];
    return DEFAULTS.map((d) => rows.find((r) => r.code === d.code)).filter((r): r is FinishingOption => Boolean(r)).map((r) => {
      const view = this.view(r);
      const service = services[r.code === 'lamination' ? LAMINATION_SERVICE : r.code === 'cutting' ? CUTTING_SERVICE : ''];
      // The counter shows the walk-in rate; each customer type has its own in the service.
      return service ? { ...view, ratePesewasPerSqFt: service.walkInRatePesewas } : view;
    });
  }

  async update(code: string, dto: UpdateFinishingDto, actor: string) {
    const option = await this.options.findOneBy({ code: code as Code });
    if (!option) throw new NotFoundException('Finishing option not found');
    let config: Record<string, unknown>;
    if (option.code === 'eyelets') {
      if (dto.extraPesewasEach === undefined || !dto.freeBands?.length) throw new BadRequestException('Set the price of an extra eyelet and the free eyelets by size.');
      const bands = [...dto.freeBands].sort((a, b) => a.upToSqFt - b.upToSqFt);
      if (bands.some((band, i) => i > 0 && band.upToSqFt === bands[i - 1].upToSqFt)) throw new BadRequestException('Each size band can only be listed once.');
      config = { extraPesewasEach: dto.extraPesewasEach, freeBands: bands.map(({ upToSqFt, free }) => ({ upToSqFt, free })) };
    } else {
      // Lamination and cutting are priced in their own services (Pricing studio); this keeps a fallback rate.
      config = { ratePesewasPerSqFt: dto.ratePesewasPerSqFt ?? Number(parse<Record<string, unknown>>(option.config, {}).ratePesewasPerSqFt) ?? 0 };
    }
    option.active = dto.active;
    option.serviceCodes = JSON.stringify([...new Set(dto.serviceCodes)]);
    option.config = JSON.stringify(config);
    option.updatedBy = actor;
    option.version += 1;
    const saved = await this.options.save(option);
    await this.auditLog.save(this.auditLog.create({ actorEmail: actor, action: 'update', entity: 'finishing_option', entityId: saved.id, details: JSON.stringify({ code: saved.code, active: saved.active, serviceCodes: dto.serviceCodes, ...config }) }));
    return this.view(saved);
  }

  private build(options: FinishingOption[], serviceCode: string, services: Record<string, ServicePriceRule | undefined> = {}): FinishingRules {
    const rules: FinishingRules = {};
    for (const option of options) {
      if (!option.active) continue;
      const codes = parse<string[]>(option.serviceCodes, []);
      if (codes.length && !codes.includes(serviceCode)) continue;
      const config = parse<Record<string, unknown>>(option.config, {});
      if (option.code === 'eyelets') rules.eyelets = { extraPesewasEach: Number(config.extraPesewasEach) || 0, freeBands: (config.freeBands as { upToSqFt: number; free: number }[]) ?? [] };
      else {
        const service = services[option.code === 'lamination' ? LAMINATION_SERVICE : CUTTING_SERVICE];
        rules[option.code] = service
          ? { ratePesewasPerSqFt: service.onlineRatePesewas, ratesPesewasPerSqFt: { online: service.onlineRatePesewas, walk_in: service.walkInRatePesewas, marketer: service.marketerRatePesewas, affiliate: service.affiliateRatePesewas || service.marketerRatePesewas, employee: service.employeeRatePesewas } }
          : { ratePesewasPerSqFt: Number(config.ratePesewasPerSqFt) || 0 };
      }
    }
    return rules;
  }

  /** The finishing a material offers, in the shape the pricing engine reads. */
  private async services() {
    const rows = await this.rules.find({ where: [{ code: LAMINATION_SERVICE }, { code: CUTTING_SERVICE }] });
    return Object.fromEntries(rows.map((row) => [row.code, row]));
  }

  async rulesFor(serviceCode: string): Promise<FinishingRules> {
    return this.build(await this.options.find(), serviceCode, await this.services());
  }

  async rulesByService(serviceCodes: string[]): Promise<Record<string, FinishingRules>> {
    const [options, services] = [await this.options.find(), await this.services()];
    return Object.fromEntries(serviceCodes.map((code) => [code, this.build(options, code, services)]));
  }
}
