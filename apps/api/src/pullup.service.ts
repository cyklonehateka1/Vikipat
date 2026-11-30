import { BadRequestException, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SavePullUpPriceDto } from './dto';
import { AuditLog, PullUpPrice } from './entities';

export const PULLUP_LEVELS = {
  complete: 'Complete (we design, machine and fix)',
  print_fix: 'Printing and fixing (your own design)',
  machine_only: 'Machine only',
} as const;
export const PULLUP_MATERIALS = { flexy: 'Flexy', pvc: 'PVC / Ashback' } as const;

// The shop's price list. Materials or sizes not listed here are added by the admin.
const SEED: [PullUpPrice['material'], PullUpPrice['level'], number, number][] = [
  ['flexy', 'complete', 80, 71600], ['flexy', 'complete', 85, 72600],
  ['flexy', 'print_fix', 80, 65300], ['flexy', 'print_fix', 85, 66300],
  ['flexy', 'machine_only', 80, 52000], ['flexy', 'machine_only', 85, 53000],
  ['pvc', 'complete', 80, 86200], ['pvc', 'complete', 85, 87200],
  ['pvc', 'print_fix', 80, 79100], ['pvc', 'print_fix', 85, 80100],
];

@Injectable()
export class PullUpService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(PullUpPrice) private readonly prices: Repository<PullUpPrice>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
  ) {}

  async onApplicationBootstrap() {
    if (await this.prices.count()) return;
    await this.prices.save(SEED.map(([material, level, sizeCm, pricePesewas]) => this.prices.create({ material, level, sizeCm, pricePesewas })));
  }

  list() {
    return this.prices.find({ order: { material: 'ASC', level: 'ASC', sizeCm: 'ASC' } });
  }

  /** What the storefront and the counter offer: only active prices. */
  async available() {
    return (await this.list()).filter((p) => p.active).map(({ material, level, sizeCm, pricePesewas }) => ({ material, level, sizeCm, pricePesewas }));
  }

  async save(dto: SavePullUpPriceDto, actor: string) {
    const existing = await this.prices.findOneBy({ material: dto.material, level: dto.level, sizeCm: dto.sizeCm });
    const row = existing ?? this.prices.create({ material: dto.material, level: dto.level, sizeCm: dto.sizeCm });
    row.pricePesewas = dto.pricePesewas;
    row.active = dto.active;
    row.updatedBy = actor;
    const saved = await this.prices.save(row);
    await this.auditLog.save(this.auditLog.create({ actorEmail: actor, action: existing ? 'update' : 'create', entity: 'pullup_price', entityId: saved.id, details: JSON.stringify(dto) }));
    return saved;
  }

  /** The line for an order: its name and price, or an error when that option is not priced. */
  async quote(material: PullUpPrice['material'], level: PullUpPrice['level'], sizeCm: number) {
    const row = await this.prices.findOneBy({ material, level, sizeCm, active: true });
    if (!row) throw new BadRequestException(`A ${sizeCm} cm pull-up in ${PULLUP_MATERIALS[material]} (${PULLUP_LEVELS[level].toLowerCase()}) is not priced yet. Ask us for a quote.`);
    return { unitPricePesewas: row.pricePesewas, name: `Pull-up banner ${sizeCm} cm, ${PULLUP_MATERIALS[material]}, ${PULLUP_LEVELS[level].toLowerCase()}` };
  }
}
