import { Download } from 'lucide-react';
import logo from '../assets/brand/logo-ink.png';
import '../styles/pages/receipt.css';

export type ReceiptData = {
  kind: 'receipt' | 'invoice';
  number: string;
  issuedAt: string;
  status: 'paid' | 'part_paid' | 'unpaid' | 'refunded' | 'part_refunded';
  business: { name: string; address: string; phone: string; email: string; website: string };
  customer: { name: string; email: string; phone: string };
  order: { number: string; placedAt: string; collection: string; deliveryAddress: string; requestedDate: string };
  lines: { description: string; details: string[]; quantity: number; unitPesewas: number | null; totalPesewas: number }[];
  totals: { subtotalPesewas: number; designFeePesewas: number; deliveryFeePesewas: number; totalPesewas: number; paidPesewas: number; refundedPesewas: number; balancePesewas: number };
  payments: { date: string; method: string; reference: string; amountPesewas: number }[];
  refunds: { date: string; method: string; reason: string; amountPesewas: number }[];
  terms: string;
};

const STATUS = {
  paid: 'Paid',
  part_paid: 'Part paid',
  unpaid: 'Unpaid',
  refunded: 'Refunded',
  part_refunded: 'Part refunded',
} as const;

const money = (pesewas: number) =>
  `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' }).format(new Date(iso));

/** The receipt or invoice for an order, laid out like the PDF it can be downloaded as. */
export function Receipt({ data, downloadUrl }: { data: ReceiptData; downloadUrl: string }) {
  const t = data.totals;
  const word = data.kind === 'receipt' ? 'Receipt' : 'Invoice';
  return (
    <article className="rc" aria-label={`${word} ${data.number}`}>
      <div className="rc-bar" aria-hidden="true" />
      <header className="rc-head">
        <div className="rc-brand">
          <img src={logo} alt={data.business.name} />
          <p>
            {data.business.address}
            <br />
            {data.business.phone} · {data.business.email}
          </p>
        </div>
        <div className="rc-title">
          <h2>{word}</h2>
          <span className="rc-number num">{data.number}</span>
          <span className="rc-date">Issued {day(data.issuedAt)}</span>
          <span className={`rc-chip is-${data.status}`}>{STATUS[data.status]}</span>
        </div>
      </header>

      <div className="rc-panels">
        <section className="rc-panel">
          <h3>Billed to</h3>
          <b>{data.customer.name}</b>
          {data.customer.phone && <span>{data.customer.phone}</span>}
          {data.customer.email && <span>{data.customer.email}</span>}
        </section>
        <section className="rc-panel">
          <h3>Order</h3>
          <b className="num">{data.order.number}</b>
          <span>Placed {day(data.order.placedAt)}</span>
          <span>
            {data.order.collection}
            {data.order.deliveryAddress ? `: ${data.order.deliveryAddress}` : ''}
          </span>
          {data.order.requestedDate && <span>Needed by {data.order.requestedDate}</span>}
        </section>
      </div>

      <ul className="rc-lines">
        {data.lines.map((line, index) => (
          <li key={`${line.description}-${index}`}>
            <span className="rc-line-body">
              <b>{line.description}</b>
              {line.details.map((detail) => (
                <small key={detail}>{detail}</small>
              ))}
            </span>
            <span className="rc-line-qty">
              {line.quantity > 1 || line.unitPesewas !== null ? (
                <>
                  {line.quantity} {line.unitPesewas !== null && line.quantity > 1 ? `× ${money(line.unitPesewas)}` : ''}
                </>
              ) : (
                line.quantity
              )}
            </span>
            <span className="rc-line-total num">{money(line.totalPesewas)}</span>
          </li>
        ))}
      </ul>

      <dl className="rc-totals">
        <div>
          <dt>Items</dt>
          <dd className="num">{money(t.subtotalPesewas)}</dd>
        </div>
        {t.designFeePesewas > 0 && (
          <div>
            <dt>Design fee</dt>
            <dd className="num">{money(t.designFeePesewas)}</dd>
          </div>
        )}
        {t.deliveryFeePesewas > 0 && (
          <div>
            <dt>Delivery</dt>
            <dd className="num">{money(t.deliveryFeePesewas)}</dd>
          </div>
        )}
        <div className="is-total">
          <dt>Total</dt>
          <dd className="num">{money(t.totalPesewas)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd className="num is-paid">{money(t.paidPesewas)}</dd>
        </div>
        {t.refundedPesewas > 0 && (
          <div>
            <dt>Refunded</dt>
            <dd className="num">− {money(t.refundedPesewas)}</dd>
          </div>
        )}
        {t.balancePesewas > 0 ? (
          <div className="is-balance">
            <dt>Balance due</dt>
            <dd className="num">{money(t.balancePesewas)}</dd>
          </div>
        ) : (
          t.paidPesewas > 0 && <p className="rc-paid-note">Paid in full. Thank you.</p>
        )}
      </dl>

      {data.payments.length > 0 && (
        <section className="rc-section">
          <h3>Payments received</h3>
          <ul className="rc-pay">
            {data.payments.map((payment) => (
              <li key={`${payment.date}-${payment.reference}-${payment.amountPesewas}`}>
                <span>
                  {day(payment.date)}
                  <small>
                    {payment.method}
                    {payment.reference ? ` · ${payment.reference}` : ''}
                  </small>
                </span>
                <b className="num">{money(payment.amountPesewas)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="rc-foot">
        <a className="cf-btn is-primary" href={downloadUrl} download>
          <Download aria-hidden="true" />
          Download {word.toLowerCase()} (PDF)
        </a>
        <p>{data.terms}</p>
      </footer>
    </article>
  );
}
