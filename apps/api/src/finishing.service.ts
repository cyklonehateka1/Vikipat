import { BadRequestException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { FinishingRules } from '@vikipat/pricing-engine';
import { UpdateFinishingDto } from './dto';
import { AuditLog, FinishingOption } from './entities';

type Code = FinishingOption['code'];

const BANNERS = ['flexy-banner', 'flexy-banner-black-back', 'white-back'];
const STICKERS = ['sav-sticker', 'transparent-sav', 'reflective-sav', 'oneway-vision', 'photopaper', 'ash-back-pvc'];

// Starting prices; the admin changes them in Pricing studio.
const DEFAULTS: { code: Code; name: string; serviceCodes: string[]; config: Record<string, unknown> }[] = [
  { code: 'lamination', name: 'Lamination', serviceCodes: ['sav-sticker', 'photopaper', 'ash-back-pvc', 'cutting-sav'], config: { ratePesewasPerSqFt: 180 } },
  { code: 'cutting', name: 'Cutting', serviceCodes: STICKERS, config: { ratePesewasPerSqFt: 150 } },
  { code: 'eyelets', name: 'Eyelets', serviceCodes: BANNERS, config: { extraPesewasEach: 100, freeBands: [{ upToSqFt: 6, free: 4 }, { upToSqFt: 18, free: 6 }, { upToSqFt: 40, free: 8 }, { upToSqFt: 80, free: 12 }, { upToSqFt: 150, free: 16 }] } },
];

const parse = <T>(raw: string, fallback: T): T => { try { return JSON.parse(raw) as T; } catch { return fallback; } };

@Injectable()
export class FinishingService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(FinishingOption) private readonly options: Repository<FinishingOption>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
  ) {}

  async onApplicationBootstrap() {
    for (const preset of DEFAULTS) {
      if (await this.options.existsBy({ code: preset.code })) continue;
      await this.options.save(this.options.create({ code: preset.code, name: preset.name, serviceCodes: JSON.stringify(preset.serviceCodes), config: JSON.stringify(preset.config) }));
    }
  }

  private view(option: FinishingOption) {
    return { code: option.code, name: option.name, active: option.active, version: option.version, updatedAt: option.updatedAt, updatedBy: option.updatedBy, serviceCodes: parse<string[]>(option.serviceCodes, []), ...parse<Record<string, unknown>>(option.config, {}) };
  }

  async list() {
    const rows = await this.options.find();
    return DEFAULTS.map((d) => rows.find((r) => r.code === d.code)).filter((r): r is FinishingOption => Boolean(r)).map((r) => this.view(r));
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
      if (dto.ratePesewasPerSqFt === undefined) throw new BadRequestException('Set the price per square foot.');
      config = { ratePesewasPerSqFt: dto.ratePesewasPerSqFt };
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

  private build(options: FinishingOption[], serviceCode: string): FinishingRules {
    const rules: FinishingRules = {};
    for (const option of options) {
      if (!option.active) continue;
      const codes = parse<string[]>(option.serviceCodes, []);
      if (codes.length && !codes.includes(serviceCode)) continue;
      const config = parse<Record<string, unknown>>(option.config, {});
      if (option.code === 'eyelets') rules.eyelets = { extraPesewasEach: Number(config.extraPesewasEach) || 0, freeBands: (config.freeBands as { upToSqFt: number; free: number }[]) ?? [] };
      else rules[option.code] = { ratePesewasPerSqFt: Number(config.ratePesewasPerSqFt) || 0 };
    }
    return rules;
  }

  /** The finishing a material offers, in the shape the pricing engine reads. */
  async rulesFor(serviceCode: string): Promise<FinishingRules> {
    return this.build(await this.options.find(), serviceCode);
  }

  async rulesByService(serviceCodes: string[]): Promise<Record<string, FinishingRules>> {
    const options = await this.options.find();
    return Object.fromEntries(serviceCodes.map((code) => [code, this.build(options, code)]));
  }
}
