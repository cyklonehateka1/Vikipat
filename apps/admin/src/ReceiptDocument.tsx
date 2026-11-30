import logoUrl from '../../storefront/src/assets/brand/logo-ink.png';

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

const STATUS = { paid: 'Paid', part_paid: 'Part paid', unpaid: 'Unpaid', refunded: 'Refunded', part_refunded: 'Part refunded' } as const;
const money = (pesewas: number) => `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' }).format(new Date(iso));

/** The same document the customer gets, laid out like the PDF. */
export function ReceiptDocument({ data }: { data: ReceiptData }) {
  const t = data.totals;
  const word = data.kind === 'receipt' ? 'Receipt' : 'Invoice';
  return (
    <article className="rcd" aria-label={`${word} ${data.number}`}>
      <div className="rcd-bar" aria-hidden="true" />
      <header className="rcd-head">
        <div className="rcd-brand">
          <img src={logoUrl} alt={data.business.name} />
          <p>{data.business.address}<br />{data.business.phone} · {data.business.email}</p>
        </div>
        <div className="rcd-title">
          <h2>{word}</h2>
          <span className="rcd-number">{data.number}</span>
          <span className="rcd-date">Issued {day(data.issuedAt)}</span>
          <span className={`rcd-chip is-${data.status}`}>{STATUS[data.status]}</span>
        </div>
      </header>

      <div className="rcd-panels">
        <section><h3>Billed to</h3><b>{data.customer.name}</b>{data.customer.phone && <span>{data.customer.phone}</span>}{data.customer.email && <span>{data.customer.email}</span>}</section>
        <section><h3>Order</h3><b>{data.order.number}</b><span>Placed {day(data.order.placedAt)}</span><span>{data.order.collection}{data.order.deliveryAddress ? `: ${data.order.deliveryAddress}` : ''}</span>{data.order.requestedDate && <span>Needed by {data.order.requestedDate}</span>}</section>
      </div>

      <table className="rcd-table">
        <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {data.lines.map((line, i) => (
            <tr key={`${line.description}-${i}`}>
              <td><b>{line.description}</b>{line.details.map((d) => <small key={d}>{d}</small>)}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPesewas === null ? '—' : money(line.unitPesewas)}</td>
              <td className="num"><b>{money(line.totalPesewas)}</b></td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="rcd-totals">
        <div><dt>Items</dt><dd>{money(t.subtotalPesewas)}</dd></div>
        {t.designFeePesewas > 0 && <div><dt>Design fee</dt><dd>{money(t.designFeePesewas)}</dd></div>}
        {t.deliveryFeePesewas > 0 && <div><dt>Delivery</dt><dd>{money(t.deliveryFeePesewas)}</dd></div>}
        <div className="is-total"><dt>Total</dt><dd>{money(t.totalPesewas)}</dd></div>
        <div><dt>Paid</dt><dd className="is-paid">{money(t.paidPesewas)}</dd></div>
        {t.refundedPesewas > 0 && <div><dt>Refunded</dt><dd>− {money(t.refundedPesewas)}</dd></div>}
        {t.balancePesewas > 0 ? <div className="is-balance"><dt>Balance due</dt><dd>{money(t.balancePesewas)}</dd></div> : t.paidPesewas > 0 && <p className="rcd-paid">Paid in full</p>}
      </dl>

      {data.payments.length > 0 && (
        <section className="rcd-section">
          <h3>Payments received</h3>
          <ul>{data.payments.map((p) => <li key={`${p.date}-${p.reference}-${p.amountPesewas}`}><span>{day(p.date)}<small>{p.method}{p.reference ? ` · ${p.reference}` : ''}</small></span><b>{money(p.amountPesewas)}</b></li>)}</ul>
        </section>
      )}
      {data.refunds.length > 0 && (
        <section className="rcd-section">
          <h3>Refunds</h3>
          <ul>{data.refunds.map((r) => <li key={`${r.date}-${r.amountPesewas}`}><span>{day(r.date)}<small>{r.method}{r.reason ? ` · ${r.reason}` : ''}</small></span><b>− {money(r.amountPesewas)}</b></li>)}</ul>
        </section>
      )}
      <footer className="rcd-foot">{data.terms}</footer>
    </article>
  );
}
