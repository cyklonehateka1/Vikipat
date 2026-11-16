import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { PaymentTransaction, ProductionJob } from './entities';

@Injectable()
export class FinanceVisibilityService {
  constructor(@InjectRepository(ProductionJob) private jobs: Repository<ProductionJob>, @InjectRepository(PaymentTransaction) private payments: Repository<PaymentTransaction>) {}

  async departmentSummary(actor: {role: string; departmentId: string | null; financeWindowDays: number | null}) {
    if (actor.role !== 'secretary' || !actor.departmentId || !actor.financeWindowDays) return {payments: [] as PaymentTransaction[], revenuePesewas: 0};
    const since = new Date(Date.now() - actor.financeWindowDays * 86400000);
    const jobs = await this.jobs.find({where: {departmentId: actor.departmentId, createdAt: MoreThanOrEqual(since)}});
    const orderIds = [...new Set(jobs.map(j => j.orderId))];
    const payments = orderIds.length ? await this.payments.find({
      where: {orderId: In(orderIds), status: 'paid', createdAt: MoreThanOrEqual(since)},
      select: ['id', 'orderId', 'orderNumber', 'provider', 'amountPesewas', 'paidAt', 'currency', 'createdAt'],
    }) : [];
    return {payments, revenuePesewas: payments.reduce((sum, p) => sum + p.amountPesewas, 0)};
  }
}
