import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, EntityManager, Repository } from 'typeorm';
import { assertVersion, dedupeCommand, lockedFindOne } from './db';
import { dateOnly } from './finance';
import { AddMaterialRollsDto, RecordMaterialPurchaseDto, AdjustMaterialStockDto, CountRollDto, CreateMaterialItemDto, LogMaterialConsumptionDto, UpdateMaterialItemDto } from './dto';
import { rollFit, stockServiceCode } from './roll-fit';
import { stockLineSeeds } from './material-stock-seed';
import { DTF_ROLL_WIDTHS_METRES } from './dtf-film';
import { Expense, OrderItem, ServicePriceRule, WASTE_REASONS, MaterialConsumption, MaterialPurchase, MaterialItem, MaterialRoll, MaterialPhysicalCount, MaterialStockActivity, Product, ProductionJob, ProductionJobActivity, StockActivity } from './entities';
import { AuthService } from './auth.service';
import { canActOnJob, convertQuantity, sameUnit } from '@vikipat/domain';

// Same try/catch-to-BadRequestException shape already used by AnalyticsService/PeopleService for dateOnly().
function validDate(value: string): string {
  try { return dateOnly(value); } catch { throw new BadRequestException('Enter a valid calendar date'); }
}

@Injectable()
export class MaterialService implements OnApplicationBootstrap {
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

  onApplicationBootstrap() { return this.seedStockLines(); }

  /** Adds a stock line for each material and roll width that does not have one yet. Existing lines are left alone.
   *  New lines start as already notified, so an empty shelf does not email a low-stock alert for each. */
  async seedStockLines() {
    const rules = await this.materials.manager.getRepository(ServicePriceRule).find({ where: { active: true } });
    const existing = await this.materials.find();
    for (const seed of stockLineSeeds(rules)) {
      const metres = seed.widthInches * 0.0254;
      if (existing.some((m) => m.serviceCode === seed.serviceCode && m.rollWidthMetres != null && Math.abs(m.rollWidthMetres - metres) < 0.0127)) continue;
      const line = await this.materials.save(this.materials.create({ name: seed.name, unit: 'm', kind: 'roll', serviceCode: seed.serviceCode, rollWidthMetres: metres, stockQuantity: 0, lowStockThreshold: 10, tolerancePercent: 90, lowStockNotifiedAt: new Date() }));
      existing.push(line);
    }
    for (const metres of DTF_ROLL_WIDTHS_METRES) {
      if (existing.some((m) => m.serviceCode === 'dtf' && m.rollWidthMetres != null && Math.abs(m.rollWidthMetres - metres) < 0.0127)) continue;
      existing.push(await this.materials.save(this.materials.create({ name: `DTF film ${metres * 100} cm`, unit: 'm', kind: 'roll', serviceCode: 'dtf', rollWidthMetres: metres, stockQuantity: 0, lowStockThreshold: 10, tolerancePercent: 90, lowStockNotifiedAt: new Date() })));
    }
  }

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
  private async receiveRolls(manager: EntityManager, item: MaterialItem, count: number, lengthMetres: number, actor: string, unitCostPesewas = 0) {
    if (item.kind !== 'roll' || item.rollWidthMetres == null || !item.serviceCode) throw new BadRequestException('Rolls can only be added to a roll material with a width and print service.');
    const repo = manager.getRepository(MaterialRoll);
    const first = await this.nextRollLabel(manager, item.id);
    const widthInches = Math.round((item.rollWidthMetres / 0.0254) * 100) / 100;
    for (let i = 0; i < count; i++) {
      await repo.save(repo.create({ materialItemId: item.id, serviceCode: item.serviceCode, widthInches, label: `Roll ${first + i}`, initialMetres: lengthMetres, remainingMetres: lengthMetres, receivedBy: actor, unitCostPesewas }));
    }
    const previous = item.stockQuantity;
    item.stockQuantity = Math.round((item.stockQuantity + count * lengthMetres) * 100) / 100;
    item.version += 1;
    await manager.getRepository(MaterialItem).save(item);
    const stocks = manager.getRepository(MaterialStockActivity);
    await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Received ${count} roll${count === 1 ? '' : 's'} of ${lengthMetres} m`, actorEmail: actor }));
  }

  /** Saves what was paid for stock, and the matching expense, inside the caller's transaction. */
  private async savePurchase(manager: EntityManager, item: MaterialItem, quantity: number, unit: string, costPesewas: number, purchasedOn: string | undefined, supplier: string | undefined, actor: string) {
    if (!costPesewas || costPesewas < 1) throw new BadRequestException('Enter the price paid for this purchase');
    const date = purchasedOn ? validDate(purchasedOn) : new Date().toISOString().slice(0, 10);
    const purchase = await manager.getRepository(MaterialPurchase).save(this.purchases.create({ materialItemId: item.id, materialName: item.name, quantity, unit, costPesewas, purchasedOn: date, supplier: supplier || '', recordedBy: actor }));
    const expenses = manager.getRepository(Expense);
    await expenses.save(expenses.create({ expenseDate: date, category: 'Material stock', description: `${quantity} ${unit} of ${item.name}`, amountPesewas: costPesewas, paidTo: supplier || '', method: 'cash', materialPurchaseId: purchase.id, recordedBy: actor }));
    return purchase;
  }

  async addRolls(id: string, dto: AddMaterialRollsDto, email: string) {
    if (!dto.costPesewas) throw new BadRequestException('Enter the price paid for these rolls');
    const item = await this.materials.manager.transaction(async (manager) => {
      const found = await lockedFindOne(manager, MaterialItem, { id });
      if (!found) throw new NotFoundException('Material item not found');
      const metres = dto.count * dto.lengthMetres;
      await this.receiveRolls(manager, found, dto.count, dto.lengthMetres, email, dto.costPesewas / metres);
      await this.savePurchase(manager, found, metres, 'm', dto.costPesewas, dto.purchasedOn, dto.supplier, email);
      return found;
    });
    await this.auth.audit(email, 'add_rolls', 'material_item', id, dto);
    return this.view(item, await this.rolls.find({ where: { materialItemId: id }, order: { createdAt: 'ASC' } }));
  }

  /** Restocks a counted material: the stock goes up, and the price paid becomes a purchase and an expense. */
  async recordPurchase(id: string, dto: RecordMaterialPurchaseDto, email: string) {
    const saved = await this.materials.manager.transaction(async (manager) => {
      const item = await lockedFindOne(manager, MaterialItem, { id });
      if (!item) throw new NotFoundException('Material item not found');
      if (item.kind === 'roll') throw new BadRequestException('Roll stock is received roll by roll. Add rolls with the price paid.');
      const purchase = await this.savePurchase(manager, item, dto.quantity, item.unit, dto.costPesewas, dto.purchasedOn, dto.supplier, email);
      const previous = item.stockQuantity;
      item.stockQuantity = Math.round((item.stockQuantity + dto.quantity) * 100) / 100;
      item.version += 1;
      await manager.getRepository(MaterialItem).save(item);
      const stocks = manager.getRepository(MaterialStockActivity);
      await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Purchased ${dto.quantity} ${item.unit}`, actorEmail: email }));
      return purchase;
    });
    await this.auth.audit(email, 'record_purchase', 'material_item', id, dto);
    return saved;
  }

  async forJob(jobId: string, actor: { role: string; departmentId: string | null; strict: boolean }) {
    const job = await this.jobs.findOne({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Production job not found');
    if (actor.role !== 'admin' && !canActOnJob(actor, job)) throw new ForbiddenException('This job belongs to another department');
    const rows = await this.consumption.find({ where: { jobId }, order: { createdAt: 'ASC' } });
    return actor.role === 'admin' ? rows : rows.map(({ costPesewas, unitCostPesewas, ...rest }) => rest);
  }

  /** Removes a line recorded by mistake and puts its quantity back on the roll and in stock. */
  async removeConsumption(jobId: string, lineId: string, actor: { email: string; role: string; departmentId: string | null; strict: boolean }) {
    return this.materials.manager.transaction(async (manager) => {
      const job = await lockedFindOne(manager, ProductionJob, { id: jobId });
      if (!job) throw new NotFoundException('Production job not found');
      if (actor.role !== 'admin' && !canActOnJob(actor, job)) throw new ForbiddenException('This job belongs to another department');
      if (job.stage === 'deliver' || job.stage === 'cancelled') throw new BadRequestException('Materials on a finished job can no longer be removed');
      const lines = manager.getRepository(MaterialConsumption);
      const line = await lines.findOne({ where: { id: lineId, jobId } });
      if (!line) throw new NotFoundException('Recorded material not found');
      const total = Math.round((line.quantity + line.wastedQuantity) * 100) / 100;
      if (line.rollId) {
        const roll = await lockedFindOne(manager, MaterialRoll, { id: line.rollId });
        if (roll) {
          roll.remainingMetres = Math.round((roll.remainingMetres + total) * 100) / 100;
          roll.version += 1;
          await manager.getRepository(MaterialRoll).save(roll);
        }
      }
      const item = await lockedFindOne(manager, MaterialItem, { id: line.materialItemId });
      if (item) {
        const previous = item.stockQuantity;
        item.stockQuantity = Math.round((item.stockQuantity + total) * 100) / 100;
        await manager.getRepository(MaterialItem).save(item);
        const stocks = manager.getRepository(MaterialStockActivity);
        await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Removed from job ${job.jobNumber}`, actorEmail: actor.email }));
      }
      const activity = manager.getRepository(ProductionJobActivity);
      await activity.save(activity.create({ jobId, orderId: job.orderId, jobNumber: job.jobNumber, type: 'system', note: `Removed recorded material: ${line.materialName}, ${line.quantity} ${line.unit}`, actor: actor.email }));
      await lines.delete({ id: line.id });
      return { removed: true };
    });
  }

  /** What each material was used for, wasted and cost in a range, with the sales of the jobs it went into. */
  async usageReport(from: string, to: string) {
    const start = new Date(`${validDate(from)}T00:00:00.000Z`);
    const end = new Date(`${validDate(to)}T23:59:59.999Z`);
    const rows = await this.consumption.find({ where: { createdAt: Between(start, end) } });
    const jobIds = [...new Set(rows.map((r) => r.jobId))];
    const jobs = jobIds.length ? (await this.jobs.find()).filter((j) => jobIds.includes(j.id)) : [];
    const items = jobs.length ? await this.jobs.manager.getRepository(OrderItem).find() : [];
    const saleOf = (jobId: string) => items.find((i) => i.id === jobs.find((j) => j.id === jobId)?.orderItemId)?.totalPesewas ?? 0;
    const numberOf = (jobId: string) => jobs.find((j) => j.id === jobId)?.jobNumber ?? '';
    const round = (n: number) => Math.round(n * 100) / 100;
    const byMaterial = new Map<string, { materialItemId: string; materialName: string; unit: string; used: number; wasted: number; wasteByReason: Record<string, number>; costPesewas: number; jobIds: Set<string> }>();
    for (const row of rows) {
      const entry = byMaterial.get(row.materialItemId) ?? { materialItemId: row.materialItemId, materialName: row.materialName, unit: row.unit, used: 0, wasted: 0, wasteByReason: {}, costPesewas: 0, jobIds: new Set<string>() };
      entry.used = round(entry.used + row.quantity);
      entry.wasted = round(entry.wasted + (row.wastedQuantity || 0));
      if (row.wastedQuantity > 0) entry.wasteByReason[row.wasteReason] = round((entry.wasteByReason[row.wasteReason] || 0) + row.wastedQuantity);
      entry.costPesewas += row.costPesewas || 0;
      entry.jobIds.add(row.jobId);
      byMaterial.set(row.materialItemId, entry);
    }
    const materials = [...byMaterial.values()].map(({ jobIds: ids, ...m }) => {
      const salesPesewas = [...ids].reduce((sum, id) => sum + saleOf(id), 0);
      return { ...m, jobs: [...ids].map((id) => ({ jobId: id, jobNumber: numberOf(id), salesPesewas: saleOf(id) })), salesPesewas, madePesewas: salesPesewas - m.costPesewas };
    }).sort((a, b) => b.costPesewas - a.costPesewas);
    const salesPesewas = jobIds.reduce((sum, id) => sum + saleOf(id), 0);
    const costPesewas = rows.reduce((sum, r) => sum + (r.costPesewas || 0), 0);
    return { from, to, materials, totals: { salesPesewas, costPesewas, madePesewas: salesPesewas - costPesewas, jobs: jobIds.length } };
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
    const { rollWidthValue, rollWidthUnit, rollCount, rollLengthMetres, costPesewas, supplier, purchasedOn, stockQuantity, ...rest } = dto;
    const isRoll = dto.kind === 'roll';
    const startingStock = isRoll ? Boolean(rollCount) : stockQuantity > 0;
    if (startingStock && !costPesewas) throw new BadRequestException('Enter the price paid for the starting stock');
    const entity = this.materials.create({ kind: 'count', rollWidthMetres: null, serviceCode: null, tolerancePercent: 90, stockQuantity: 0, ...rest });
    if (isRoll && rollWidthValue !== undefined && rollWidthUnit) {
      entity.rollWidthMetres = this.rollWidthMetresFrom(rollWidthValue, rollWidthUnit);
    }
    const item = await this.materials.save(entity);
    await this.auth.audit(email, 'create', 'material_item', item.id, { name: item.name });
    if (startingStock && isRoll) await this.addRolls(item.id, { count: rollCount!, lengthMetres: rollLengthMetres ?? 50, costPesewas: costPesewas!, purchasedOn, supplier }, email);
    else if (startingStock) await this.recordPurchase(item.id, { quantity: stockQuantity, costPesewas: costPesewas!, purchasedOn: purchasedOn || new Date().toISOString().slice(0, 10), supplier }, email);
    return (await this.materials.findOneBy({ id: item.id })) ?? item;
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
        if (newQuantity > previous) {
          if (!dto.costPesewas) throw new BadRequestException('Enter the price paid for the extra stock');
          await this.savePurchase(manager, item, Math.round((newQuantity - previous) * 100) / 100, item.unit, dto.costPesewas, dto.purchasedOn, dto.supplier, email);
        }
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
      const enteredWasted = dto.wastedQuantity ?? 0;
      if (enteredWasted > 0 && !(WASTE_REASONS as readonly string[]).includes(dto.wasteReason ?? '')) throw new BadRequestException('Choose the reason for the wastage');
      // Staff may enter the amount in another unit of the same kind; stock, cost and reports stay in the stock unit.
      const converted = (value: number) => convertQuantity(value, dto.unit, item.unit);
      const used = converted(dto.quantity);
      if (used == null) throw new BadRequestException(`"${item.name}" is counted in ${item.unit}, so ${dto.unit} cannot be used for it`);
      const quantity = Math.round(used * 100) / 100;
      const wasted = Math.round((converted(enteredWasted) ?? 0) * 100) / 100;
      if (quantity <= 0) throw new BadRequestException(`That is less than 0.01 ${item.unit}. Enter a larger amount.`);
      const changed = !sameUnit(dto.unit, item.unit);
      const total = Math.round((quantity + wasted) * 100) / 100;
      if (total > item.stockQuantity) throw new BadRequestException(`Only ${item.stockQuantity} ${item.unit} of "${item.name}" left in stock`);
      let rollId: string | null = null;
      let unitCost = 0;
      let fitWarning = '';
      if (item.kind === 'roll') {
        const candidates = (await manager.getRepository(MaterialRoll).find({ where: { materialItemId: item.id } })).filter((r) => r.remainingMetres > 0);
        const roll = dto.rollId
          ? candidates.find((r) => r.id === dto.rollId)
          : candidates.filter((r) => r.remainingMetres >= total).sort((a, b) => a.remainingMetres - b.remainingMetres)[0];
        if (!roll) {
          const longest = Math.max(0, ...candidates.map((r) => r.remainingMetres));
          throw new BadRequestException(`No single roll of "${item.name}" has ${total} m left. The longest has ${longest} m.`);
        }
        if (roll.remainingMetres < total) throw new BadRequestException(`${roll.label} only has ${roll.remainingMetres} m left.`);
        if (job.serviceCode && item.serviceCode && stockServiceCode(job.serviceCode) !== item.serviceCode) throw new BadRequestException(`This job was sold on a different material. Choose a roll of the material on the order.`);
        let spec: { width?: number; unit?: string } = {};
        try { spec = JSON.parse(job.specification || '{}'); } catch { spec = {}; }
        if (spec.width) {
          const sizes = (await manager.getRepository(MaterialItem).find({ where: { serviceCode: item.serviceCode ?? '', kind: 'roll' } })).filter((l) => l.rollWidthMetres != null).map((l) => l.rollWidthMetres! / 0.0254);
          fitWarning = rollFit(spec, roll.widthInches, sizes);
        }
        if (fitWarning && !dto.bypassFit) {
          const message = fitWarning === 'too_small' ? `${roll.label} (${roll.widthInches} in) is too narrow for this job.` : `${roll.label} (${roll.widthInches} in) is wider than this job needs. A narrower roll would fit.`;
          throw new BadRequestException({ message, fitWarning, statusCode: 400, error: 'Bad Request' });
        }
        roll.remainingMetres = Math.round((roll.remainingMetres - total) * 100) / 100;
        unitCost = roll.unitCostPesewas;
        roll.version += 1;
        await manager.getRepository(MaterialRoll).save(roll);
        rollId = roll.id;
      }
      if (item.kind !== 'roll') {
        const last = await manager.getRepository(MaterialPurchase).findOne({ where: { materialItemId: item.id }, order: { createdAt: 'DESC' } });
        unitCost = last && last.quantity > 0 ? last.costPesewas / last.quantity : 0;
      }
      const previous = item.stockQuantity;
      item.stockQuantity = Math.round((item.stockQuantity - total) * 100) / 100;
      await manager.getRepository(MaterialItem).save(item);
      const stocks = manager.getRepository(MaterialStockActivity);
      await stocks.save(stocks.create({ materialItemId: item.id, materialName: item.name, previousQuantity: previous, newQuantity: item.stockQuantity, reason: `Job ${job.jobNumber}`, actorEmail: actor.email }));
      const consumption = manager.getRepository(MaterialConsumption);
      return consumption.save(consumption.create({ jobId, materialItemId: item.id, rollId, materialName: item.name, quantity, unit: item.unit, enteredUnit: changed ? dto.unit : null, enteredQuantity: changed ? dto.quantity : null, enteredWastedQuantity: changed && enteredWasted > 0 ? enteredWasted : null, wastedQuantity: wasted, wasteReason: wasted > 0 ? dto.wasteReason! : '', wasteNote: wasted > 0 ? dto.wasteNote || '' : '', unitCostPesewas: unitCost, costPesewas: Math.round(total * unitCost), fitWarning, fitBypassed: Boolean(fitWarning), recordedBy: actor.email }));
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
