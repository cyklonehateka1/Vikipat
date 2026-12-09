import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { CreateExpenseDto, UpdateExpenseDto } from './dto';
import { AuditLog, Expense, ExpenseRevision, OrderRefund, PaymentTransaction } from './entities';

export const EXPENSE_CATEGORIES = [
  'Electricity', 'Water', 'Rent', 'Internet & airtime', 'Repairs & maintenance', 'Transport & delivery', 'Fuel & generator',
  'Equipment & tools', 'Packaging & supplies', 'Marketing & advertising', 'Licences, taxes & levies', 'Bank & mobile money charges',
  'Cleaning & security', 'Meals & staff welfare', 'Material stock', 'Other',
] as const;
export const EXPENSE_METHODS = ['cash', 'momo', 'bank_transfer', 'cheque', 'card'] as const;

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class ExpenseService {
  constructor(
    @InjectRepository(Expense) private readonly expenses: Repository<Expense>,
    @InjectRepository(ExpenseRevision) private readonly revisions: Repository<ExpenseRevision>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
    @InjectRepository(PaymentTransaction) private readonly payments: Repository<PaymentTransaction>,
    @InjectRepository(OrderRefund) private readonly refunds: Repository<OrderRefund>,
  ) {}

  meta() {
    return { categories: EXPENSE_CATEGORIES, methods: EXPENSE_METHODS };
  }

  private assertDate(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) throw new BadRequestException('Enter a valid date');
    if (date > today()) throw new BadRequestException('An expense cannot be dated in the future');
  }

  // Receipts come from this app's own upload endpoint, never an arbitrary link.
  private assertReceiptUrl(url?: string) {
    if (!url) return;
    const origin = process.env.API_PUBLIC_URL || 'http://localhost:3000';
    if (!url.startsWith(`${origin}/uploads/`)) throw new BadRequestException('Attach the receipt by uploading it');
  }

  private audit(actor: string, action: string, id: string, details: unknown) {
    return this.auditLog.save(this.auditLog.create({ actorEmail: actor, action, entity: 'expense', entityId: id, details: JSON.stringify(details) }));
  }

  list(from: string, to: string, category?: string, recordedBy?: string) {
    return this.expenses.find({ where: { expenseDate: Between(from, to), ...(category ? { category } : {}), ...(recordedBy ? { recordedBy } : {}) }, order: { expenseDate: 'DESC', createdAt: 'DESC' }, take: 1000 });
  }

  async create(dto: CreateExpenseDto, actor: string) {
    this.assertDate(dto.expenseDate);
    this.assertReceiptUrl(dto.receiptUrl);
    if (dto.category === 'Other' && !dto.description?.trim()) throw new BadRequestException('Describe what this expense was for');
    const saved = await this.expenses.save(this.expenses.create({
      expenseDate: dto.expenseDate, category: dto.category, description: dto.description?.trim() ?? '', amountPesewas: dto.amountPesewas,
      paidTo: dto.paidTo?.trim() ?? '', method: dto.method, reference: dto.reference?.trim() ?? '', receiptUrl: dto.receiptUrl ?? '', recordedBy: actor,
    }));
    await this.audit(actor, 'create', saved.id, { category: saved.category, amountPesewas: saved.amountPesewas, expenseDate: saved.expenseDate });
    return saved;
  }

  async update(id: string, dto: UpdateExpenseDto, actor: string) {
    const expense = await this.expenses.findOneBy({ id });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status === 'voided') throw new BadRequestException('A voided expense cannot be changed');
    if (dto.expenseDate !== undefined) this.assertDate(dto.expenseDate);
    if (dto.receiptUrl !== undefined && dto.receiptUrl !== expense.receiptUrl) this.assertReceiptUrl(dto.receiptUrl);
    const before = { expenseDate: expense.expenseDate, category: expense.category, description: expense.description, amountPesewas: expense.amountPesewas, paidTo: expense.paidTo, method: expense.method, reference: expense.reference, receiptUrl: expense.receiptUrl };
    const { reason, ...changes } = dto;
    const next = { ...before, ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)) };
    if (JSON.stringify(next) === JSON.stringify(before)) throw new BadRequestException('Nothing was changed');
    if (next.category === 'Other' && !String(next.description).trim()) throw new BadRequestException('Describe what this expense was for');
    await this.revisions.save(this.revisions.create({ expenseId: id, version: expense.version, snapshot: JSON.stringify(before), changedBy: actor, reason }));
    Object.assign(expense, next, { version: expense.version + 1 });
    const saved = await this.expenses.save(expense);
    await this.audit(actor, 'update', id, { before, after: next, reason });
    return saved;
  }

  async void(id: string, reason: string, actor: string) {
    const expense = await this.expenses.findOneBy({ id });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status === 'voided') throw new BadRequestException('This expense is already voided');
    expense.status = 'voided'; expense.voidReason = reason; expense.voidedBy = actor; expense.voidedAt = new Date(); expense.version += 1;
    const saved = await this.expenses.save(expense);
    await this.audit(actor, 'void', id, { reason, amountPesewas: expense.amountPesewas });
    return saved;
  }

  async history(id: string) {
    if (!(await this.expenses.existsBy({ id }))) throw new NotFoundException('Expense not found');
    return (await this.revisions.find({ where: { expenseId: id }, order: { version: 'DESC' } })).map((r) => ({ ...r, snapshot: JSON.parse(r.snapshot) }));
  }

  /** Spending by category for the period, next to what came in, so the owner sees what is left. */
  async summary(from: string, to: string) {
    const rows = (await this.expenses.find({ where: { expenseDate: Between(from, to) } })).filter((e) => e.status === 'recorded');
    const byCategory = new Map<string, { category: string; totalPesewas: number; count: number }>();
    for (const e of rows) {
      const entry = byCategory.get(e.category) ?? { category: e.category, totalPesewas: 0, count: 0 };
      entry.totalPesewas += e.amountPesewas; entry.count += 1; byCategory.set(e.category, entry);
    }
    const start = new Date(`${from}T00:00:00.000Z`), end = new Date(`${to}T23:59:59.999Z`);
    const paid = (await this.payments.find({ where: { paidAt: Between(start, end) } })).filter((p) => ['paid', 'refunded'].includes(p.status));
    const refunded = await this.refunds.find({ where: { occurredAt: Between(start, end) } });
    const collectedPesewas = paid.reduce((sum, p) => sum + p.amountPesewas, 0);
    const refundedPesewas = refunded.reduce((sum, r) => sum + r.amountPesewas, 0);
    const totalPesewas = rows.reduce((sum, e) => sum + e.amountPesewas, 0);
    return {
      from, to, totalPesewas, count: rows.length,
      byCategory: [...byCategory.values()].sort((a, b) => b.totalPesewas - a.totalPesewas),
      collectedPesewas, refundedPesewas, netPesewas: collectedPesewas - refundedPesewas - totalPesewas,
    };
  }
}
