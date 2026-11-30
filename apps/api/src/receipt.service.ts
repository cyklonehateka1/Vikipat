import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BusinessPolicy, Order, OrderItem, OrderRefund, PaymentTransaction, StoreSettings } from './entities';
import { DEFAULT_POLICIES } from './commerce.service';
import { renderReceiptEmail } from './receipt.email';
import { buildReceiptModel, ReceiptModel } from './receipt.model';
import { renderReceiptPdf } from './receipt.pdf';
import { receiptToken, validReceiptToken } from './receipt.token';

const publicApi = () => (process.env.API_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
const storefront = () => (process.env.STOREFRONT_URL || 'https://vikipatmediasolutions.com').replace(/\/$/, '');

@Injectable()
export class ReceiptService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly items: Repository<OrderItem>,
    @InjectRepository(PaymentTransaction) private readonly payments: Repository<PaymentTransaction>,
    @InjectRepository(OrderRefund) private readonly refunds: Repository<OrderRefund>,
    @InjectRepository(StoreSettings) private readonly settings: Repository<StoreSettings>,
    @InjectRepository(BusinessPolicy) private readonly policies: Repository<BusinessPolicy>,
  ) {}

  private async business(): Promise<ReceiptModel['business']> {
    const row = (await this.settings.find({ take: 1 }))[0];
    const from = process.env.MAIL_FROM || '';
    const email = /<([^>]+)>/.exec(from)?.[1] || from || 'info@vikipatmediasolutions.com';
    return {
      name: 'Vikipat Media Solutions',
      address: row?.location || 'Accra, Ghana',
      phone: row?.phone || '',
      email,
      website: storefront().replace(/^https?:\/\//, ''),
    };
  }

  private async terms(): Promise<string> {
    const row = await this.policies.findOneBy({ id: 'operations' });
    const stored = row ? (JSON.parse(row.value) as { refundPolicy?: string }) : {};
    return stored.refundPolicy || DEFAULT_POLICIES.refundPolicy;
  }

  async modelForOrder(order: Order): Promise<ReceiptModel> {
    const [items, payments, refunds] = await Promise.all([
      this.items.find({ where: { orderId: order.id }, order: { id: 'ASC' } }),
      this.payments.findBy({ orderId: order.id }),
      this.refunds.find({ where: { orderId: order.id }, order: { occurredAt: 'ASC' } }),
    ]);
    return buildReceiptModel({ order, items, payments, refunds, business: await this.business(), terms: await this.terms() });
  }

  async modelById(orderId: string): Promise<ReceiptModel> {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw new NotFoundException('Order not found');
    return this.modelForOrder(order);
  }

  /** For the customer: the order number plus the signed token from their email or confirmation link. */
  async modelByLink(orderNumber: string, token: string | undefined): Promise<ReceiptModel> {
    const order = await this.orders.findOneBy({ orderNumber });
    if (!order || !validReceiptToken(order.id, token)) throw new NotFoundException('Receipt not found');
    return this.modelForOrder(order);
  }

  pdf(model: ReceiptModel) {
    return renderReceiptPdf(model);
  }

  links(order: { id: string; orderNumber: string; customerEmail?: string }) {
    const token = receiptToken(order.id);
    const track = `${storefront()}/track-order?order=${encodeURIComponent(order.orderNumber)}${order.customerEmail ? `&email=${encodeURIComponent(order.customerEmail)}` : ''}`;
    return { download: `${publicApi()}/api/orders/${encodeURIComponent(order.orderNumber)}/receipt.pdf?t=${token}`, track };
  }

  /** The email for an order, with the PDF built fresh so it always shows the latest payments. */
  async emailFor(orderId: string) {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw new NotFoundException('Order not found');
    const model = await this.modelForOrder(order);
    const email = renderReceiptEmail(model, this.links(order));
    const pdf = await this.pdf(model);
    return { ...email, attachments: [{ filename: email.filename, content: pdf }] };
  }
}
