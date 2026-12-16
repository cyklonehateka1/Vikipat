import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { priceSecretarial, type SecretarialDiscount, type SecretarialPower } from '@vikipat/pricing-engine';
import { SaveSecretarialDiscountDto, SaveSecretarialPricesDto } from './dto';
import { AuditLog, BusinessPolicy, SecretarialService } from './entities';

const KEY = 'secretarial_settings';
const HISTORY_LIMIT = 30;
const DEFAULT_DISCOUNT: SecretarialDiscount = { active: true, minQuantity: 20, type: 'percent', value: 10 };

export interface PowerChange { power: SecretarialPower; changedBy: string; changedAt: string }
export interface SecretarialSettings { power: SecretarialPower; discount: SecretarialDiscount; history: PowerChange[] }

@Injectable()
export class SecretarialPricingService {
  constructor(
    @InjectRepository(SecretarialService) private readonly services: Repository<SecretarialService>,
    @InjectRepository(BusinessPolicy) private readonly policies: Repository<BusinessPolicy>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
  ) {}

  list() { return this.services.find({ order: { sortOrder: 'ASC' } }); }

  async settings(): Promise<SecretarialSettings> {
    const row = await this.policies.findOneBy({ id: KEY });
    const fallback: SecretarialSettings = { power: 'light', discount: DEFAULT_DISCOUNT, history: [] };
    if (!row) return fallback;
    try {
      const saved = JSON.parse(row.value) as Partial<SecretarialSettings>;
      return { power: saved.power === 'generator' ? 'generator' : 'light', discount: { ...DEFAULT_DISCOUNT, ...saved.discount }, history: saved.history ?? [] };
    } catch { return fallback; }
  }

  private async write(settings: SecretarialSettings, actor: string, action: string, details: unknown) {
    await this.policies.save({ id: KEY, value: JSON.stringify(settings) });
    await this.auditLog.save(this.auditLog.create({ actorEmail: actor, action, entity: 'secretarial_settings', entityId: KEY, details: JSON.stringify(details) }));
  }

  /** Switches between the light and generator price columns, and keeps who did it and when. */
  async setPower(power: SecretarialPower, actor: string) {
    const settings = await this.settings();
    if (settings.power === power) return settings;
    const change: PowerChange = { power, changedBy: actor, changedAt: new Date().toISOString() };
    const next = { ...settings, power, history: [change, ...settings.history].slice(0, HISTORY_LIMIT) };
    await this.write(next, actor, 'power_change', change);
    return next;
  }

  async saveDiscount(dto: SaveSecretarialDiscountDto, actor: string) {
    if (dto.type === 'percent' && dto.value > 100) throw new BadRequestException('A percentage cannot be more than 100');
    const settings = await this.settings();
    const next = { ...settings, discount: { active: dto.active, minQuantity: dto.minQuantity, type: dto.type, value: dto.value } };
    await this.write(next, actor, 'update', next.discount);
    return next;
  }

  async savePrices(dto: SaveSecretarialPricesDto, actor: string) {
    for (const row of dto.prices) {
      const found = await this.services.findOneBy({ code: row.code });
      if (!found) throw new NotFoundException(`Unknown service ${row.code}`);
      Object.assign(found, { lightPesewas: row.lightPesewas, generatorPesewas: row.generatorPesewas ?? null, active: row.active, version: found.version + 1 });
      await this.services.save(found);
    }
    await this.auditLog.save(this.auditLog.create({ actorEmail: actor, action: 'update', entity: 'secretarial_prices', entityId: KEY, details: JSON.stringify(dto.prices) }));
    return this.list();
  }

  /** The price of a service for the current power source, with the quantity discount applied. */
  async quote(code: string, quantity: number) {
    const service = await this.services.findOneBy({ code, active: true });
    if (!service) throw new BadRequestException('That secretarial service is not available.');
    const { power, discount } = await this.settings();
    const price = priceSecretarial(service, power, quantity, discount);
    return { ...price, name: service.name, unit: service.unit, code: service.code, power };
  }
}
