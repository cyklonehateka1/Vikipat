import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SaveDtfPricesDto } from './dto';
import { AuditLog, BusinessPolicy } from './entities';

export type DtfSize = { size: string; label: string; pricePesewas: number; active: boolean };

// Rolls are 30 cm (A3) or 60 cm (A2) wide and 100 m long; prices are per printed piece.
const DEFAULTS: DtfSize[] = [
  { size: 'A1', label: 'A1', pricePesewas: 2800, active: true },
  { size: 'A2', label: 'A2 (60 cm wide)', pricePesewas: 1400, active: true },
  { size: 'A3', label: 'A3 (30 cm wide)', pricePesewas: 700, active: true },
  { size: 'A4', label: 'A4', pricePesewas: 350, active: true },
];
const KEY = 'dtf_prices';

@Injectable()
export class DtfService {
  constructor(
    @InjectRepository(BusinessPolicy) private readonly policies: Repository<BusinessPolicy>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
  ) {}

  async list(): Promise<DtfSize[]> {
    const row = await this.policies.findOneBy({ id: KEY });
    if (!row) return DEFAULTS;
    try {
      const saved = JSON.parse(row.value) as Pick<DtfSize, 'size' | 'pricePesewas' | 'active'>[];
      return DEFAULTS.map((d) => ({ ...d, ...(saved.find((s) => s.size === d.size) ?? {}) }));
    } catch { return DEFAULTS; }
  }

  async save(dto: SaveDtfPricesDto, actor: string) {
    const value = JSON.stringify(dto.prices.map(({ size, pricePesewas, active }) => ({ size, pricePesewas, active })));
    await this.policies.save({ id: KEY, value });
    await this.auditLog.save(this.auditLog.create({ actorEmail: actor, action: 'update', entity: 'dtf_prices', entityId: KEY, details: value }));
    return this.list();
  }

  async quote(size: string) {
    const row = (await this.list()).find((s) => s.size === size && s.active);
    if (!row) throw new BadRequestException(`DTF ${size} is not priced yet.`);
    return { unitPricePesewas: row.pricePesewas, name: `DTF print ${row.label}` };
  }
}
