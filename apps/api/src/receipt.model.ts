import { Order, OrderItem, OrderRefund, PaymentTransaction } from './entities';
import { balances } from './finance';
import { PULLUP_LEVELS, PULLUP_MATERIALS } from './pullup.service';

export type ReceiptStatus = 'paid' | 'part_paid' | 'unpaid' | 'refunded' | 'part_refunded';

export interface ReceiptLine {
  description: string;
  details: string[];
  quantity: number;
  /** Only set when the line total divides evenly by the quantity. */
  unitPesewas: number | null;
  totalPesewas: number;
}

export interface ReceiptModel {
  /** A receipt once everything is paid; an invoice while money is still owed. */
  kind: 'receipt' | 'invoice';
  number: string;
  issuedAt: string;
  status: ReceiptStatus;
  business: { name: string; address: string; phone: string; email: string; website: string };
  customer: { name: string; email: string; phone: string };
  order: { number: string; placedAt: string; collection: string; deliveryAddress: string; requestedDate: string };
  lines: ReceiptLine[];
  totals: { subtotalPesewas: number; designFeePesewas: number; deliveryFeePesewas: number; totalPesewas: number; paidPesewas: number; refundedPesewas: number; balancePesewas: number };
  payments: { date: string; method: string; reference: string; amountPesewas: number }[];
  refunds: { date: string; method: string; reason: string; amountPesewas: number }[];
  notes: string;
  terms: string;
}

const METHOD_LABEL: Record<string, string> = {
  paystack: 'Paystack (mobile money or card)', momo: 'Mobile money', mobile_money: 'Mobile money', cash: 'Cash', bank_transfer: 'Bank transfer', cheque: 'Cheque', card: 'Card',
};
export const methodLabel = (method: string) => METHOD_LABEL[method] ?? method.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const parse = (raw: string | null | undefined): Record<string, any> => { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

function finishingWords(finishing: any): string {
  if (!finishing) return '';
  const parts: string[] = [];
  if (finishing.lamination) parts.push('Lamination');
  if (finishing.cutting) parts.push(`Cutting${finishing.cuttingMethod ? ` (${finishing.cuttingMethod} cut)` : ''}`);
  if (finishing.eyelets) parts.push(`${finishing.eyelets.requested} eyelets${finishing.eyelets.extra ? ` (${finishing.eyelets.extra} extra)` : ''}`);
  return parts.join(', ');
}

/** What the customer reads under each item: size, finishing and who designs it. Roll sizes are never shown. */
export function lineDetails(item: OrderItem): string[] {
  const spec = parse(item.specification);
  const details: string[] = [];
  if (item.kind === 'large_format') {
    if (spec.width) details.push(`${spec.width} × ${spec.height} ${spec.unit}`);
    const finishing = finishingWords(spec.finishing);
    if (finishing) details.push(`Finishing: ${finishing}`);
    if (spec.needsDesign) details.push('Design service included');
  } else if (item.kind === 'dtf') {
    details.push(`Size ${spec.dtfSize}`);
  } else if (item.kind === 'pullup') {
    const p = spec.pullup ?? {};
    details.push(`${p.sizeCm} cm wide · ${(PULLUP_MATERIALS as Record<string, string>)[p.material] ?? p.material}`);
    details.push((PULLUP_LEVELS as Record<string, string>)[p.level] ?? String(p.level));
  } else if (spec.description) {
    details.push(String(spec.description));
  } else if (spec.unit) {
    details.push(String(spec.unit));
  }
  return details;
}

export function buildReceiptModel(input: {
  order: Order;
  items: OrderItem[];
  payments: PaymentTransaction[];
  refunds: OrderRefund[];
  business: ReceiptModel['business'];
  terms: string;
  now?: Date;
}): ReceiptModel {
  const { order, items, payments, refunds } = input;
  const money = balances(order, payments);
  const paidPayments = payments.filter((p) => ['paid', 'refunded'].includes(p.status)).sort((a, b) => +new Date(a.paidAt ?? a.createdAt) - +new Date(b.paidAt ?? b.createdAt));
  const owed = money.outstandingPesewas;
  const fulfilment = items.map((item) => parse(item.specification)).find((spec) => spec.fulfilmentMethod);
  const kind: ReceiptModel['kind'] = money.collectedPesewas > 0 && owed === 0 ? 'receipt' : 'invoice';
  const status: ReceiptStatus = order.paymentStatus === 'paid' ? 'paid' : order.paymentStatus === 'part_paid' ? 'part_paid' : order.paymentStatus === 'refunded' ? 'refunded' : order.paymentStatus === 'part_refunded' ? 'part_refunded' : 'unpaid';
  return {
    kind,
    number: `${kind === 'receipt' ? 'RCT' : 'INV'}-${order.orderNumber}`,
    issuedAt: (input.now ?? new Date()).toISOString(),
    status,
    business: input.business,
    customer: { name: order.customerName, email: order.customerEmail, phone: order.customerPhone },
    order: {
      number: order.orderNumber,
      placedAt: new Date(order.createdAt).toISOString(),
      collection: fulfilment?.fulfilmentMethod === 'delivery' || order.deliveryFeePesewas > 0 ? 'Delivery' : 'Pickup',
      deliveryAddress: fulfilment?.deliveryAddress ? [fulfilment.deliveryAddress, fulfilment.deliveryLandmark].filter(Boolean).join(', ') : '',
      requestedDate: order.promisedDate || '',
    },
    lines: items.map((item) => ({
      description: item.name,
      details: lineDetails(item),
      quantity: item.quantity,
      unitPesewas: item.quantity > 0 && item.totalPesewas % item.quantity === 0 ? item.totalPesewas / item.quantity : null,
      totalPesewas: item.totalPesewas,
    })),
    totals: {
      subtotalPesewas: order.subtotalPesewas,
      designFeePesewas: order.designFeePesewas,
      deliveryFeePesewas: order.deliveryFeePesewas || 0,
      totalPesewas: order.totalPesewas,
      paidPesewas: money.collectedPesewas,
      refundedPesewas: money.refundedPesewas,
      balancePesewas: owed,
    },
    payments: paidPayments.map((p) => ({
      date: new Date(p.paidAt ?? p.createdAt).toISOString(),
      method: methodLabel(p.provider) + (p.feePesewas ? ` (plus ${(p.feePesewas / 100).toFixed(2)} charge)` : ''),
      reference: p.externalReference || (p.reference.startsWith('MANUAL-') ? '' : p.reference),
      amountPesewas: p.amountPesewas,
    })),
    refunds: refunds.map((r) => ({ date: new Date(r.occurredAt).toISOString(), method: methodLabel(r.method), reason: r.reason, amountPesewas: r.amountPesewas })),
    notes: '',
    terms: input.terms,
  };
}
