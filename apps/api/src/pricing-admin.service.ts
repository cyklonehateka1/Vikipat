import { BadRequestException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { calculateLargeFormat } from '@vikipat/pricing-engine';
import { CreateServiceRuleDto, SavePricingDraftDto, TestPricingDraftDto, UpdatePricingCopyDto } from './dto';
import { AuditLog, PricingRuleDraft, ServicePriceRule, ServicePriceRuleVersion } from './entities';
import { CANONICAL_MATERIALS } from './pricing-material-seed';
import { PHOTOPAPER_SIZES, parseFixedSizes } from './material-sizes';

@Injectable()
export class PricingAdminService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(ServicePriceRule) private readonly rules: Repository<ServicePriceRule>,
    @InjectRepository(PricingRuleDraft) private readonly drafts: Repository<PricingRuleDraft>,
    @InjectRepository(ServicePriceRuleVersion) private readonly versions: Repository<ServicePriceRuleVersion>,
    private readonly dataSource: DataSource,
  ) {}

  async onApplicationBootstrap() {
    await this.seedCanonicalMaterials();
    await this.seedSizeLimitExample();
    await this.normaliseToWholeCedis();
    const rules = await this.rules.find();
    for (const rule of rules) {
      if (!await this.versions.existsBy({ ruleId: rule.id, version: rule.version })) {
        await this.versions.save(this.versions.create(this.versionSnapshot(rule, 'system:initial-import')));
      }
    }
  }

  /**
   * Ensures the storefront's canonical material catalogue exists in the database.
   * A missing rule (fresh environment) is created outright with its seed rates.
   * An existing rule (already priced by an admin) only has BLANK editorial copy
   * fields backfilled, so a previously tuned rate or edited description is never
   * overwritten.
   */
  private async seedCanonicalMaterials() {
    for (const seed of CANONICAL_MATERIALS) {
      const existing = await this.rules.findOneBy({ code: seed.code });
      if (!existing) {
        await this.rules.save(this.rules.create(seed));
        continue;
      }
      const patch: Partial<ServicePriceRule> = {};
      if (!existing.category || existing.category === 'finish') patch.category = seed.category;
      if (!existing.description) patch.description = seed.description;
      if (!existing.typicalUses) patch.typicalUses = seed.typicalUses;
      if (!existing.badge && seed.badge) patch.badge = seed.badge;
      if (!existing.outcomes) patch.outcomes = seed.outcomes;
      if (!existing.imageUrl && seed.imageUrl) patch.imageUrl = seed.imageUrl;
      if (!existing.sortOrder) patch.sortOrder = seed.sortOrder;
      if (Object.keys(patch).length) await this.rules.save(Object.assign(existing, patch));
    }
  }

  /**
   * Print job totals are whole cedis, so the removed "exact pesewa" rounding
   * falls back to the nearest cedi. Safe to run on every start: it only
   * touches rows that are still out of line.
   */
  private async normaliseToWholeCedis() {
    const run = (sql: string) => this.dataSource.query(sql);
    await run(`UPDATE "service_price_rules" SET "roundingMode" = 'nearest_cedi' WHERE "roundingMode" NOT IN ('nearest_cedi', 'up_to_cedi')`);
    await run(`UPDATE "pricing_rule_drafts" SET "roundingMode" = 'nearest_cedi' WHERE "roundingMode" NOT IN ('nearest_cedi', 'up_to_cedi')`);
  }

  /**
   * Example data, applied once per database: photo paper is limited to A4–A1.
   * An audit entry marks it done, so an admin who later changes or clears
   * these sizes is never overridden on the next restart.
   */
  private async seedSizeLimitExample() {
    const audit = this.dataSource.getRepository(AuditLog);
    if (await audit.existsBy({ action: 'seed_size_limits', entity: 'pricing_rule' })) return;
    const photopaper = await this.rules.findOneBy({ code: 'photopaper' });
    if (photopaper && !parseFixedSizes(photopaper.fixedSizes).length) {
      await this.rules.save(Object.assign(photopaper, { allowCustomSize: false, fixedSizes: JSON.stringify(PHOTOPAPER_SIZES) }));
    }
    await audit.save({ action: 'seed_size_limits', entity: 'pricing_rule', entityId: photopaper?.id ?? '', actorEmail: 'system:seed', details: JSON.stringify({ code: 'photopaper' }) });
  }

  /** Public, customer-facing material list: active rules only, no internal price books. */
  async publicMaterials() {
    const rules = await this.rules.find({ where: { active: true }, order: { sortOrder: 'ASC', name: 'ASC' } });
    return rules.map((rule) => ({
      code: rule.code,
      name: rule.name,
      category: rule.category,
      description: rule.description,
      typicalUses: rule.typicalUses,
      badge: rule.badge || undefined,
      outcomes: rule.outcomes ? rule.outcomes.split(',').filter(Boolean) : [],
      imageUrl: rule.imageUrl || undefined,
      ratePesewasPerSqFt: rule.onlineRatePesewas,
      designMinimumPesewas: rule.designMinimumPesewas,
      billedInchesPerFoot: rule.billedInchesPerFoot ?? 12,
      allowCustomSize: rule.allowCustomSize !== false,
      fixedSizes: parseFixedSizes(rule.fixedSizes),
    }));
  }

  async updateCopy(id: string, dto: UpdatePricingCopyDto, actor: string) {
    const rule = await this.rule(id);
    const { fixedSizes, ...copy } = dto;
    Object.assign(rule, copy);
    if (fixedSizes) rule.fixedSizes = JSON.stringify(fixedSizes.map(({ label, width, height, unit }) => ({ label: label.trim(), width, height, unit })));
    if (rule.allowCustomSize === false && !parseFixedSizes(rule.fixedSizes).length) {
      throw new BadRequestException('Add at least one size before turning off custom sizes.');
    }
    const saved = await this.rules.save(rule);
    await this.audit(actor, 'update_copy', 'pricing_rule', id, dto);
    return saved;
  }

  /** Admin-created materials no longer require an engineer to edit the seed file. */
  async create(dto: CreateServiceRuleDto, email: string) {
    const code = dto.code || this.slugify(dto.name);
    if (await this.rules.existsBy({ code })) throw new BadRequestException('A service with this code already exists');
    const rule = await this.rules.save(this.rules.create({
      code, name: dto.name, material: dto.name, calculator: 'large_format_area', version: 1,
      employeeRatePesewas: dto.employeeRatePesewas, marketerRatePesewas: dto.marketerRatePesewas,
      walkInRatePesewas: dto.walkInRatePesewas, onlineRatePesewas: dto.onlineRatePesewas,
      designMinimumPesewas: dto.designMinimumPesewas, roundingMode: dto.roundingMode,
      billedInchesPerFoot: dto.billedInchesPerFoot ?? 12,
      active: true, category: 'finish',
    }));
    await this.versions.save(this.versions.create(this.versionSnapshot(rule, email)));
    await this.audit(email, 'create', 'service_price_rule', rule.id, { code, name: dto.name });
    return rule;
  }

  private slugify(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  async list() {
    const rules = await this.rules.find({ order: { name: 'ASC' } });
    const openDrafts = await this.drafts.find({ where: { status: 'draft' } });
    const byRule = new Map(openDrafts.map((draft) => [draft.ruleId, draft]));
    return rules.map((rule) => ({ ...rule, fixedSizes: parseFixedSizes(rule.fixedSizes), draft: byRule.get(rule.id) ?? null }));
  }

  async history(ruleId: string) {
    await this.rule(ruleId);
    return this.versions.find({ where: { ruleId }, order: { version: 'DESC' } });
  }

  async saveDraft(ruleId: string, dto: SavePricingDraftDto, actor: string) {
    const rule = await this.rule(ruleId);
    let draft = await this.drafts.findOneBy({ ruleId, status: 'draft' });
    if (!draft) draft = this.drafts.create({
      ruleId, code: rule.code, name: rule.name, material: rule.material, calculator: rule.calculator,
      baseVersion: rule.version, createdBy: actor, updatedBy: actor, status: 'draft', ...dto,
    });
    else Object.assign(draft, dto, { updatedBy: actor });
    const saved = await this.drafts.save(draft);
    await this.audit(actor, 'save_draft', 'pricing_rule', ruleId, { draftId: saved.id, baseVersion: saved.baseVersion, changeNote: dto.changeNote });
    return saved;
  }

  async testDraft(id: string, input: TestPricingDraftDto) {
    const draft = await this.draft(id);
    return calculateLargeFormat(this.engineRule(draft, draft.baseVersion + 1), {
      ...input, needsDesign: Boolean(input.needsDesign),
    });
  }

  async publish(id: string, actor: string) {
    return this.dataSource.transaction(async (manager) => {
      const draftRepo = manager.getRepository(PricingRuleDraft);
      const ruleRepo = manager.getRepository(ServicePriceRule);
      const draft = await draftRepo.findOneBy({ id, status: 'draft' });
      if (!draft) throw new NotFoundException('Pricing draft not found');
      const rule = this.dataSource.options.type === 'postgres'
        ? await ruleRepo.findOne({ where: { id: draft.ruleId }, lock: { mode: 'pessimistic_write' } })
        : await ruleRepo.findOneBy({ id: draft.ruleId });
      if (!rule) throw new NotFoundException('Pricing rule not found');
      if (rule.version !== draft.baseVersion) throw new BadRequestException('This draft is stale. Create a new draft from the current published version.');
      Object.assign(rule, {
        employeeRatePesewas: draft.employeeRatePesewas,
        marketerRatePesewas: draft.marketerRatePesewas,
        walkInRatePesewas: draft.walkInRatePesewas,
        onlineRatePesewas: draft.onlineRatePesewas,
        designMinimumPesewas: draft.designMinimumPesewas,
        roundingMode: draft.roundingMode,
        billedInchesPerFoot: draft.billedInchesPerFoot,
        version: rule.version + 1,
      });
      const savedRule = await ruleRepo.save(rule);
      await manager.getRepository(ServicePriceRuleVersion).save(this.versionSnapshot(savedRule, actor));
      draft.status = 'published';
      await draftRepo.save(draft);
      await manager.getRepository(AuditLog).save(manager.getRepository(AuditLog).create({
        action: 'publish', entity: 'pricing_rule', entityId: rule.id, actorEmail: actor,
        details: JSON.stringify({ version: savedRule.version, draftId: draft.id, changeNote: draft.changeNote }),
      }));
      return savedRule;
    });
  }

  private async rule(id: string) {
    const rule = await this.rules.findOneBy({ id });
    if (!rule) throw new NotFoundException('Pricing rule not found');
    return rule;
  }

  private async draft(id: string) {
    const draft = await this.drafts.findOneBy({ id, status: 'draft' });
    if (!draft) throw new NotFoundException('Pricing draft not found');
    return draft;
  }

  private engineRule(source: ServicePriceRule | PricingRuleDraft, version: number) {
    return {
      serviceCode: source.code, serviceName: source.name, version,
      ratesPesewasPerSqFt: { online: source.onlineRatePesewas, walk_in: source.walkInRatePesewas, marketer: source.marketerRatePesewas, employee: source.employeeRatePesewas },
      designMinimumPesewas: source.designMinimumPesewas,
      roundingMode: source.roundingMode as 'nearest_cedi'|'up_to_cedi', roundingStage: 'line' as const,
      billedInchesPerFoot: source.billedInchesPerFoot,
    };
  }

  private versionSnapshot(rule: ServicePriceRule, actor: string) {
    return {
      ruleId: rule.id, code: rule.code, name: rule.name, material: rule.material, calculator: rule.calculator,
      version: rule.version, employeeRatePesewas: rule.employeeRatePesewas, marketerRatePesewas: rule.marketerRatePesewas,
      walkInRatePesewas: rule.walkInRatePesewas, onlineRatePesewas: rule.onlineRatePesewas,
      designMinimumPesewas: rule.designMinimumPesewas, roundingMode: rule.roundingMode,
      billedInchesPerFoot: rule.billedInchesPerFoot, publishedBy: actor,
    };
  }

  private audit(actorEmail: string, action: string, entity: string, entityId: string, details: unknown) {
    return this.dataSource.getRepository(AuditLog).save({ actorEmail, action, entity, entityId, details: JSON.stringify(details) });
  }
}
