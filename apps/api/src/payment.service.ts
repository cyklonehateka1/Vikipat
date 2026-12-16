import { collectedFor, paymentState } from './finance';
import { releaseProductionJobs } from './production-release';
import { BadRequestException, Injectable, InternalServerErrorException, Optional, UnauthorizedException } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { receiptToken } from './receipt.token';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { DataSource, In, Repository } from 'typeorm';
import { lockedFindOne } from './db';
import { NotificationOutbox, Order, OrderStatusHistory, PaymentTransaction } from './entities';

// An unauthenticated caller (bound only by the route's own rate limit) can hit this
// endpoint with any guessed reference. Never echo Paystack's raw response shape or its
// internal status vocabulary (abandoned/reversed/queued/...) back to them — collapse it
// to the minimal, generic status our own order-paid-state already distinguishes.
function genericPaystackStatus(status: unknown): 'success' | 'failed' | 'pending' {
  if (status === 'success') return 'success';
  if (status === 'pending' || status === 'ongoing' || status === 'queued' || status === 'processing') return 'pending';
  return 'failed';
}

type PaymentInitResult = {
  reference: string;
  authorizationUrl: string;
  accessCode: string;
  providerConfigured: boolean;
};

@Injectable()
export class PaymentService {
  constructor(
    @InjectRepository(PaymentTransaction) private readonly payments: Repository<PaymentTransaction>,
    private readonly dataSource: DataSource,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  async initializePaystack(order: Order): Promise<PaymentInitResult | null> {
    if (order.requiresReview || order.totalPesewas <= 0) return null;
    const existing = order.paymentReference ? await this.payments.findOneBy({ reference: order.paymentReference }) : null;
    if (existing) {
      return {
        reference: existing.reference,
        authorizationUrl: existing.authorizationUrl,
        accessCode: existing.accessCode,
        providerConfigured: Boolean(existing.authorizationUrl),
      };
    }

    const reference = `VP-${order.orderNumber.replace('VP-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
    const secret = process.env.PAYSTACK_SECRET_KEY || '';
    let authorizationUrl = '';
    let accessCode = '';
    let providerResponse = '{}';

    if (secret) {
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: order.customerEmail,
          amount: order.totalPesewas,
          currency: 'GHS',
          reference,
          callback_url: this.callbackUrl(order, reference),
          channels: ['mobile_money'],
          metadata: { orderNumber: order.orderNumber, orderId: order.id, customerName: order.customerName, paymentMethod: 'mobile_money' },
        }),
      });
      const data = await response.json().catch(() => ({}));
      providerResponse = JSON.stringify(data);
      if (response.ok && data?.status && data?.data?.authorization_url) {
        authorizationUrl = String(data.data.authorization_url);
        accessCode = String(data.data.access_code || '');
      }
    }

    await this.payments.save(this.payments.create({
      orderId: order.id,
      orderNumber: order.orderNumber,
      provider: 'paystack',
      reference,
      amountPesewas: order.totalPesewas,
      currency: 'GHS',
      status: authorizationUrl ? 'initialized' : 'pending',
      authorizationUrl,
      accessCode,
      providerResponse,
    }));

    return { reference, authorizationUrl, accessCode, providerConfigured: Boolean(authorizationUrl) };
  }

  async paidFor(orderIds: string[]) {
    return orderIds.length ? this.payments.find({ where: { orderId: In(orderIds) } }) : [];
  }

  async listAdminPayments() {
    return this.payments.find({ order: { createdAt: 'DESC' }, take: 500 });
  }

  async adminPaymentSummary() {
    const payments = await this.payments.find();
    const total = payments.reduce((sum, payment) => sum + payment.amountPesewas, 0);
    const paid = payments.filter((payment) => payment.status === 'paid');
    const pending = payments.filter((payment) => ['initialized', 'pending'].includes(payment.status));
    const failed = payments.filter((payment) => ['failed', 'abandoned'].includes(payment.status));
    return {
      totalCount: payments.length,
      totalPesewas: total,
      paidCount: paid.length,
      paidPesewas: paid.reduce((sum, payment) => sum + payment.amountPesewas, 0),
      momoFeePesewas: paid.reduce((sum, payment) => sum + (payment.feePesewas || 0), 0),
      byProvider: ['cash', 'momo', 'bank_transfer', 'cheque', 'paystack'].map((provider) => { const rows = paid.filter((payment) => payment.provider === provider); return { provider, count: rows.length, amountPesewas: rows.reduce((sum, payment) => sum + payment.amountPesewas, 0), feePesewas: rows.reduce((sum, payment) => sum + (payment.feePesewas || 0), 0) }; }).filter((row) => row.count),
      pendingCount: pending.length,
      pendingPesewas: pending.reduce((sum, payment) => sum + payment.amountPesewas, 0),
      failedCount: failed.length,
      failedPesewas: failed.reduce((sum, payment) => sum + payment.amountPesewas, 0),
      generatedAt: new Date().toISOString(),
    };
  }

  verifyPaystackSignature(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secret) throw new BadRequestException('Paystack is not configured');
    if (!rawBody || !signature) throw new UnauthorizedException('Invalid Paystack signature');
    const digest = createHmac('sha512', secret).update(rawBody).digest('hex');
    const expected = Buffer.from(digest);
    const provided = Buffer.from(signature);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      throw new UnauthorizedException('Invalid Paystack signature');
    }
  }

  async handlePaystackEvent(payload: any) {
    const event = String(payload?.event || '');
    const data = payload?.data || {};
    const reference = String(data?.reference || '');
    if (!reference) throw new BadRequestException('Missing payment reference');
    if (event !== 'charge.success') return { received: true, ignored: true, reference, event };
    return this.markPaystackPaid(reference, data);
  }

  async verifyPaystackReference(reference: string) {
    const secret = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secret) throw new BadRequestException('Paystack is not configured');
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.status) throw new BadRequestException('Could not verify payment');
    if (payload?.data?.status !== 'success') return { received: true, paid: false, reference, status: genericPaystackStatus(payload?.data?.status) };
    return this.markPaystackPaid(reference, payload.data);
  }

  private async markPaystackPaid(reference: string, data: any) {
    const queued: string[] = [];
    const result = await this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(PaymentTransaction);
      const orderRepo = manager.getRepository(Order);
      const historyRepo = manager.getRepository(OrderStatusHistory);
      const outboxRepo = manager.getRepository(NotificationOutbox);
      const payment = await lockedFindOne(manager, PaymentTransaction, {reference});
      if (!payment) throw new BadRequestException('Payment reference not found');
      const order = await lockedFindOne(manager, Order, {id: payment.orderId});
      if (!order) throw new BadRequestException('Payment order not found');
      const amount = Number(data?.amount || 0);
      const currency = String(data?.currency || payment.currency);
      if (amount !== payment.amountPesewas || currency !== payment.currency) {
        payment.status = 'failed';
        payment.providerResponse = JSON.stringify(data);
        await paymentRepo.save(payment);
        throw new BadRequestException('Payment amount or currency mismatch');
      }
      const alreadyPaid = ['paid','refunded'].includes(payment.status);
      if(alreadyPaid)return {received:true,paid:true,idempotent:true,orderNumber:order.orderNumber,reference};
      if (!alreadyPaid) {
        payment.status = 'paid';
        payment.paidAt = new Date();
        payment.providerResponse = JSON.stringify(data);
        await paymentRepo.save(payment);
        const allPayments=await paymentRepo.findBy({orderId:order.id});
        order.paymentStatus = paymentState(order.totalPesewas,collectedFor(order,allPayments),order.refundedPesewas);
        order.status = order.status === 'awaiting_payment' ? 'paid' : order.status;
        order.paymentProvider = 'paystack';
        order.paymentReference = reference;
        await orderRepo.save(order);
        await historyRepo.save(historyRepo.create({
          orderId: order.id,
          status: order.status,
          actor: 'paystack',
          customerVisible: true,
          note: 'Payment received. Your order status is shown in the tracking timeline.',
        }));
        if(order.customerEmail){
          const mail = await outboxRepo.save(outboxRepo.create({
            orderId: order.id,
            channel: 'email',
            recipient: order.customerEmail,
            template: 'payment_received',
            payload: JSON.stringify({ receiptOrderId: order.id, subject: `Vikipat order ${order.orderNumber}: payment received`, text: `Hello ${order.customerName}, payment has been received for order ${order.orderNumber}.` }),
          }));
          queued.push(mail.id);
        }
      }
      // Hold/cancelled/review orders retain their payment record without releasing work.
      if (!order.requiresReview && !['cancelled', 'completed', 'on_hold'].includes(order.status)) {
        await releaseProductionJobs(manager, order.id, 'paystack');
      }
      return { received: true, paid: true, idempotent: alreadyPaid, orderNumber: order.orderNumber, reference };
    });
    // The receipt goes out now rather than waiting for the retry sweep.
    if (queued.length) void this.notifications?.deliverQueued(queued).catch(() => undefined);
    return result;
  }

  private callbackUrl(order: Order, reference: string) {
    // A payment returns to the customer application, never to the API host.
    const storefront = process.env.STOREFRONT_URL?.trim();
    if (!storefront) throw new InternalServerErrorException('STOREFRONT_URL must be configured');
    let url: URL;
    try {
      const base = new URL(storefront);
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) throw new Error('Invalid storefront URL');
      url = new URL('/confirmation', base);
    } catch {
      throw new InternalServerErrorException('STOREFRONT_URL must be a valid HTTP(S) frontend base URL');
    }
    url.searchParams.set('orderNumber', order.orderNumber);
    url.searchParams.set('email', order.customerEmail);
    url.searchParams.set('payment', reference);
    url.searchParams.set('receipt', receiptToken(order.id));
    return url.toString();
  }
}
