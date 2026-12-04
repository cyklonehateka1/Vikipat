import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, EntityManager, Repository } from 'typeorm';
import { assertVersion, dedupeCommand, lockedFindOne } from './db';
import { dateOnly } from './finance';
import { AddMaterialRollsDto, RecordMaterialPurchaseDto, AdjustMaterialStockDto, CountRollDto, CreateMaterialItemDto, LogMaterialConsumptionDto, UpdateMaterialItemDto } from './dto';
import { MaterialConsumption, MaterialPurchase, MaterialItem, MaterialRoll, MaterialPhysicalCount, MaterialStockActivity, Product, ProductionJob, StockActivity } from './entities';
import { AuthService } from './auth.service';
import { canActOnJob } from '@vikipat/domain';

// Same try/catch-to-BadRequestException shape already used by AnalyticsService/PeopleService for dateOnly().
function validDate(value: string): string {
  try { return dateOnly(value); } catch { throw new BadRequestException('Enter a valid calendar date'); }
}

@Injectable()
export class MaterialService {
  constructor(
    @InjectRepository(MaterialItem) private materials: Repository<MaterialItem>,
    @InjectRepository(MaterialStockActivity) private stocks: Repository<MaterialStockActivity>,
    private auth: AuthService,
    @InjectRepository(ProductionJob) private jobs: Repository<ProductionJob>,
    @InjectRepository(MaterialConsumption) private consumption: Repository<MaterialConsumption>,
    @InjectRepository(Product) private products: Repository<Product>,
    @InjectRepository(MaterialPhysicalCount) private counts: Repository<MaterialPhysicalCount>,
    @InjectRepository(MaterialRoll) private rolls: Repository<MaterialRoll>,
    @InjectRepository(MaterialPurchase) private purchases: Repository<MaterialPurchase>,
  ) {}

  async list() {
    const all = await this.materials.find({ order: { name: 'ASC' } });
    const rolls = await this.rolls.find({ order: { createdAt: 'ASC' } });
    return all.map((item) => this.view(item, rolls.filter((r) => r.materialItemId === item.id)));
  }

  /** A roll stock line with its rolls still in use, narrowest history last. */
  private view(item: MaterialItem, rolls: MaterialRoll[]) {
    const inUse = rolls.filter((r) => r.remainingMetres > 0);
    return {
      ...item,
      lowStock: item.stockQuantity <= item.lowStockThreshold,
      rollWidthInches: item.rollWidthMetres == null ? null : Math.round((item.rollWidthMetres / 0.0254) * 100) / 100,
      rolls: item.kind === 'roll' ? inUse : [],
      usedUpRolls: rolls.length - inUse.length,
    };
  }

  private assertCountedPerRoll(item: MaterialItem) {
    if (item.kind === 'roll') throw new BadRequestException('Roll stock is counted roll by roll. Add rolls, or count a roll.');
  }

  private async nextRollLabel(manager: EntityManager, itemId: string) {
    return (await manager.getRepository(MaterialRoll).countBy({ materialItemId: itemId })) + 1;
  }

  /** Receives `count` new rolls of `lengthMetres` onto a roll stock line. */
  private async receiveRolls(manager: EntityManager, item: MaterialItem, count: number, lengthMetres: number, actor: string) {
    if (item.kind !== 'roll' || item.rollWidthMetres == null || !item.serviceCode) throw new BadRequestException('Rolls can only be added to a roll material with a width and print service.');
    const repo = manager.getRepository(MaterialRoll);
    const first = await this.nextRollLabel(manager, item.id);
    const widthInches = Math.round((item.rollWidthMetres / 0.0254) * 100) / 100;
    for (let i = 0; i < count; i++) {
      await repo.save(repo.create({ materialItemId: item.id, serviceCode: item.serviceCode, widthInches, label: `Roll ${first + i}`, initialMetres: lengthMetres, remainingMetres: lengthMetres, receivedBy: actor }));
    }
    const previous = item.stockQuantity;
    item.stockQuantity = Math.round((item.stockQuantity + count * lengthMetres) * 100) / 100;
    item.version += 1;
    await manager.getRepository(MaterialItem).save(item);
    const stocks = manager.getRepository(MaterialStockActivity);
    await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Received ${count} roll${count === 1 ? '' : 's'} of ${lengthMetres} m`, actorEmail: actor }));
  }

  async addRolls(id: string, dto: AddMaterialRollsDto, email: string) {
    const item = await this.materials.manager.transaction(async (manager) => {
      const found = await lockedFindOne(manager, MaterialItem, { id });
      if (!found) throw new NotFoundException('Material item not found');
      await this.receiveRolls(manager, found, dto.count, dto.lengthMetres, email);
      if (dto.costPesewas) {
        await manager.getRepository(MaterialPurchase).save(this.purchases.create({ materialItemId: found.id, materialName: found.name, quantity: dto.count * dto.lengthMetres, unit: 'm', costPesewas: dto.costPesewas, purchasedOn: dto.purchasedOn || new Date().toISOString().slice(0, 10), supplier: dto.supplier || '', recordedBy: email }));
      }
      return found;
    });
    await this.auth.audit(email, 'add_rolls', 'material_item', id, dto);
    return this.view(item, await this.rolls.find({ where: { materialItemId: id }, order: { createdAt: 'ASC' } }));
  }

  /** Logs what was paid for stock bought; stock itself is changed by receiving rolls or adjusting. */
  async recordPurchase(id: string, dto: RecordMaterialPurchaseDto, email: string) {
    const item = await this.materials.findOneBy({ id });
    if (!item) throw new NotFoundException('Material item not found');
    const saved = await this.purchases.save(this.purchases.create({ materialItemId: id, materialName: item.name, quantity: dto.quantity, unit: item.unit, costPesewas: dto.costPesewas, purchasedOn: dto.purchasedOn, supplier: dto.supplier || '', recordedBy: email }));
    await this.auth.audit(email, 'record_purchase', 'material_item', id, dto);
    return saved;
  }

  /** Purchases in a date range with the total spent, and the total per month. */
  async purchaseReport(from?: string, to?: string) {
    const rows = (await this.purchases.find({ order: { purchasedOn: 'DESC', createdAt: 'DESC' } })).filter((p) => (!from || p.purchasedOn >= from) && (!to || p.purchasedOn <= to));
    const byMonth: Record<string, number> = {};
    for (const row of rows) byMonth[row.purchasedOn.slice(0, 7)] = (byMonth[row.purchasedOn.slice(0, 7)] || 0) + row.costPesewas;
    return { totalPesewas: rows.reduce((sum, row) => sum + row.costPesewas, 0), byMonth, purchases: rows };
  }

  /** Sets what is physically left on one roll and records the difference as a count. */
  async countRoll(rollId: string, dto: CountRollDto, email: string) {
    const item = await this.materials.manager.transaction(async (manager) => {
      const roll = await lockedFindOne(manager, MaterialRoll, { id: rollId });
      if (!roll) throw new NotFoundException('Roll not found');
      const item = await lockedFindOne(manager, MaterialItem, { id: roll.materialItemId });
      if (!item) throw new NotFoundException('Material item not found');
      if (dto.remainingMetres > roll.initialMetres) throw new BadRequestException(`${roll.label} started at ${roll.initialMetres} m, so it cannot have more left than that.`);
      const previousTotal = item.stockQuantity;
      const measured = Math.round((previousTotal - roll.remainingMetres + dto.remainingMetres) * 100) / 100;
      const counts = manager.getRepository(MaterialPhysicalCount);
      await counts.save(counts.create({
        targetKind: 'material_item', targetId: item.id, targetName: `${item.name} (${roll.label})`, measuredQuantity: measured, expectedQuantity: previousTotal,
        accountedForPercent: previousTotal > 0 ? Math.round((measured / previousTotal) * 10000) / 100 : null,
        toleranceAtRecordPercent: item.tolerancePercent, recordedBy: email, note: dto.note ?? null,
      }));
      roll.remainingMetres = dto.remainingMetres;
      roll.version += 1;
      await manager.getRepository(MaterialRoll).save(roll);
      item.stockQuantity = measured;
      item.version += 1;
      await manager.getRepository(MaterialItem).save(item);
      const stocks = manager.getRepository(MaterialStockActivity);
      await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previousTotal, newQuantity: measured, reason: `Physical count (${roll.label})`, actorEmail: email }));
      return item;
    });
    return this.view(item, await this.rolls.find({ where: { materialItemId: item.id }, order: { createdAt: 'ASC' } }));
  }

  async one(id: string) {
    const item = await this.materials.findOneBy({ id });
    if (!item) throw new NotFoundException('Material item not found');
    return item;
  }

  private rollWidthMetresFrom(value: number, unit: 'ft'|'in'|'cm'): number {
    if (unit === 'ft') return value * 0.3048;
    if (unit === 'in') return value * 0.0254;
    return value * 0.01;
  }

  async create(dto: CreateMaterialItemDto, email: string) {
    const { rollWidthValue, rollWidthUnit, rollCount, rollLengthMetres, ...rest } = dto;
    const entity = this.materials.create({ kind: 'count', rollWidthMetres: null, serviceCode: null, tolerancePercent: 90, ...rest });
    if (dto.kind === 'roll' && rollWidthValue !== undefined && rollWidthUnit) {
      entity.rollWidthMetres = this.rollWidthMetresFrom(rollWidthValue, rollWidthUnit);
    }
    if (dto.kind === 'roll') entity.stockQuantity = 0;
    const item = await this.materials.save(entity);
    if (dto.kind === 'roll' && rollCount) {
      await this.materials.manager.transaction((manager) => this.receiveRolls(manager, item, rollCount, rollLengthMetres ?? 50, email));
    }
    await this.auth.audit(email, 'create', 'material_item', item.id, { name: item.name });
    return item;
  }

  async update(id: string, dto: UpdateMaterialItemDto, email: string) {
    const item = await this.one(id);
    if (dto.stockQuantity !== undefined) this.assertCountedPerRoll(item);
    const previousStock = item.stockQuantity;
    const { rollWidthValue, rollWidthUnit, ...rest } = dto;
    Object.assign(item, rest);
    if (item.kind === 'roll' && rollWidthValue !== undefined && rollWidthUnit) {
      item.rollWidthMetres = this.rollWidthMetresFrom(rollWidthValue, rollWidthUnit);
    }
    const saved = await this.materials.save(item);
    if (dto.stockQuantity !== undefined && dto.stockQuantity !== previousStock) {
      await this.recordStock(saved, previousStock, dto.stockQuantity, 'Material item update', email);
    }
    await this.auth.audit(email, 'update', 'material_item', id, dto);
    return saved;
  }

  async adjust(id: string, dto: AdjustMaterialStockDto, email: string) {
    return this.materials.manager.transaction(async (manager) => {
      const run = async () => {
        const item = await lockedFindOne(manager, MaterialItem, { id });
        if (!item) throw new NotFoundException('Material item not found');
        this.assertCountedPerRoll(item);
        if (!dto.delta) assertVersion(item.version, dto.expectedVersion);
        const previous = item.stockQuantity;
        const newQuantity = dto.delta ? previous + dto.stockQuantity : dto.stockQuantity;
        if (newQuantity < 0) throw new BadRequestException('Adjustment would take stock below zero');
        item.stockQuantity = newQuantity;
        item.version += 1;
        const saved = await manager.getRepository(MaterialItem).save(item);
        const stocks = manager.getRepository(MaterialStockActivity);
        await stocks.save(stocks.create({ materialItemId: saved.id, materialName: saved.name, previousQuantity: previous, newQuantity, reason: dto.reason, actorEmail: email }));
        await this.auth.audit(email, 'adjust_stock', 'material_item', id, dto);
        return saved;
      };
      return dto.commandId ? dedupeCommand(manager, dto.commandId, dto.deviceId || '', email, run) : run();
    });
  }

  private recordStock(item: MaterialItem, previousQuantity: number, newQuantity: number, reason: string, actorEmail: string) {
    return this.stocks.save(this.stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity, newQuantity, reason, actorEmail }));
  }

  /**
   * Logged against a specific job, not a daily total, so a quantity mismatch
   * on one job shows up on that job's own record rather than being buried in
   * a period aggregate (see docs/superpowers/specs/2026-10-31-internal-controls-system.md).
   */
  async logConsumption(jobId: string, dto: LogMaterialConsumptionDto, actor: {email: string; role: string; departmentId: string | null; strict: boolean}): Promise<MaterialConsumption> {
    return this.materials.manager.transaction(async (manager) => {
      const item = await lockedFindOne(manager, MaterialItem, { id: dto.materialItemId });
      if (!item) throw new NotFoundException('Material item not found');
      const job = await lockedFindOne(manager, ProductionJob, { id: jobId });
      if (!job) throw new NotFoundException('Production job not found');
      if (actor.role !== 'admin' && !canActOnJob(actor, job)) throw new ForbiddenException('This job belongs to another department');
      if (dto.quantity > item.stockQuantity) throw new BadRequestException(`Only ${item.stockQuantity} ${item.unit} of "${item.name}" left in stock`);
      let rollId: string | null = null;
      if (item.kind === 'roll') {
        const candidates = (await manager.getRepository(MaterialRoll).find({ where: { materialItemId: item.id } })).filter((r) => r.remainingMetres > 0);
        const roll = dto.rollId
          ? candidates.find((r) => r.id === dto.rollId)
          : candidates.filter((r) => r.remainingMetres >= dto.quantity).sort((a, b) => a.remainingMetres - b.remainingMetres)[0];
        if (!roll) {
          const longest = Math.max(0, ...candidates.map((r) => r.remainingMetres));
          throw new BadRequestException(`No single roll of "${item.name}" has ${dto.quantity} m left. The longest has ${longest} m.`);
        }
        if (roll.remainingMetres < dto.quantity) throw new BadRequestException(`${roll.label} only has ${roll.remainingMetres} m left.`);
        roll.remainingMetres = Math.round((roll.remainingMetres - dto.quantity) * 100) / 100;
        roll.version += 1;
        await manager.getRepository(MaterialRoll).save(roll);
        rollId = roll.id;
      }
      const previous = item.stockQuantity;
      item.stockQuantity -= dto.quantity;
      await manager.getRepository(MaterialItem).save(item);
      const stocks = manager.getRepository(MaterialStockActivity);
      await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Job ${job.jobNumber}`, actorEmail: actor.email }));
      const consumption = manager.getRepository(MaterialConsumption);
      return consumption.save(consumption.create({ jobId, materialItemId: item.id, rollId, materialName: item.name, quantity: dto.quantity, unit: dto.unit, recordedBy: actor.email }));
    });
  }

  /**
   * expectedQuantity is the target's *current* running total, not a replay
   * of consumption/restocks since the previous count — stockQuantity/stock
   * are already continuously maintained, so replaying history would risk
   * drifting from the one number the rest of the system already trusts
   * (see docs/superpowers/specs/2026-11-07-material-reconciliation-and-analytics-design.md).
   */
  async recordPhysicalCount(targetKind: 'material_item' | 'product', targetId: string, measuredQuantity: number, actor: string, note?: string, sync?: { commandId: string; deviceId: string; expectedVersion?: number }): Promise<MaterialPhysicalCount> {
    if (targetKind === 'product' && !Number.isInteger(measuredQuantity)) throw new BadRequestException('Product stock counts must be a whole number');

    return this.materials.manager.transaction(async (manager) => {
      const run = async () => {
        const target = targetKind === 'material_item'
          ? await lockedFindOne(manager, MaterialItem, { id: targetId })
          : await lockedFindOne(manager, Product, { id: targetId });
        if (!target) throw new NotFoundException(`${targetKind === 'material_item' ? 'Material item' : 'Product'} not found`);
        if (targetKind === 'material_item') this.assertCountedPerRoll(target as MaterialItem);
        assertVersion(target.version, sync?.expectedVersion);
        const previousQuantity = targetKind === 'material_item' ? (target as MaterialItem).stockQuantity : (target as Product).stock;

        const accountedForPercent = previousQuantity > 0 ? Math.round((measuredQuantity / previousQuantity) * 10000) / 100 : null;
        const counts = manager.getRepository(MaterialPhysicalCount);
        const record = await counts.save(counts.create({
          targetKind, targetId, targetName: target.name, measuredQuantity, expectedQuantity: previousQuantity,
          accountedForPercent, toleranceAtRecordPercent: target.tolerancePercent, recordedBy: actor, note: note ?? null,
        }));

        if (targetKind === 'material_item') {
          (target as MaterialItem).stockQuantity = measuredQuantity;
          (target as MaterialItem).version += 1;
          await manager.getRepository(MaterialItem).save(target as MaterialItem);
          const stocks = manager.getRepository(MaterialStockActivity);
          await stocks.save(stocks.create({ materialItemId: target.id, materialName: target.name, previousQuantity, newQuantity: measuredQuantity, reason: 'Physical count', actorEmail: actor }));
        } else {
          (target as Product).stock = measuredQuantity;
          (target as Product).version += 1;
          await manager.getRepository(Product).save(target as Product);
          const stocks = manager.getRepository(StockActivity);
          await stocks.save(stocks.create({ productId: target.id, productName: target.name, previousStock: previousQuantity, newStock: measuredQuantity, reason: 'Physical count', actorEmail: actor }));
        }
        return record;
      };
      return sync?.commandId ? dedupeCommand(manager, sync.commandId, sync.deviceId || '', actor, run) : run();
    });
  }

  async flagShortfalls(from: string, to: string) {
    const range = Between(new Date(`${validDate(from)}T00:00:00.000Z`), new Date(`${validDate(to)}T23:59:59.999Z`));
    const rows = await this.counts.find({ where: { recordedAt: range } });
    return rows
      .filter((row) => row.accountedForPercent !== null && row.accountedForPercent < row.toleranceAtRecordPercent)
      .map(({ targetKind, targetId, targetName, accountedForPercent, measuredQuantity, expectedQuantity, recordedBy, recordedAt }) =>
        ({ targetKind, targetId, targetName, accountedForPercent, measuredQuantity, expectedQuantity, recordedBy, recordedAt }));
  }

  /**
   * Two independent numbers for a person to compare, not a computed
   * variance — this shop has never configured a material-to-service-code
   * mapping, and inventing one here would be fiction (see
   * docs/superpowers/specs/2026-10-31-internal-controls-system.md).
   */
  async reconciliation(from: string, to: string) {
    const range = Between(new Date(`${validDate(from)}T00:00:00.000Z`), new Date(`${validDate(to)}T23:59:59.999Z`));
    const jobs = await this.jobs.find({ where: { createdAt: range } });
    const billed = new Map<string, { serviceCode: string; serviceName: string; totalAreaSqFt: number }>();
    for (const job of jobs) {
      let spec: { totalAreaSqFt?: number };
      try { spec = JSON.parse(job.specification || '{}'); } catch { spec = {}; }
      const area = Number(spec.totalAreaSqFt) || 0;
      if (!area) continue;
      const existing = billed.get(job.serviceCode);
      if (existing) existing.totalAreaSqFt += area;
      else billed.set(job.serviceCode, { serviceCode: job.serviceCode, serviceName: job.title, totalAreaSqFt: area });
    }

    const consumed = await this.consumption.find({ where: { createdAt: range } });
    const logged = new Map<string, { materialName: string; totalQuantity: number; unit: string }>();
    for (const row of consumed) {
      const existing = logged.get(row.materialName);
      if (existing) existing.totalQuantity += row.quantity;
      else logged.set(row.materialName, { materialName: row.materialName, totalQuantity: row.quantity, unit: row.unit });
    }

    return {
      billedByServiceCode: [...billed.values()].sort((a, b) => b.totalAreaSqFt - a.totalAreaSqFt),
      loggedByMaterial: [...logged.values()].sort((a, b) => b.totalQuantity - a.totalQuantity),
    };
  }
}
