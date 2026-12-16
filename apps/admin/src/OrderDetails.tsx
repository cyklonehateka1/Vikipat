import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Mail, Paperclip, Pencil, Printer, Upload } from 'lucide-react';
import { ReceiptDocument } from './ReceiptDocument';
import type { ReceiptData } from './ReceiptDocument';
import { api } from './api';
import { listCommands, subjectSyncStatus } from './offline/queue';
import type { QueuedCommand } from './offline/queue';
import { SyncStatusBadge } from './offline/SyncStatusBadge';
import { describeFinishing } from './FinishingFields';
import { toast } from './toast';
import { FileDrop } from './FileDrop';

const money = (p: number) => 'GH₵ ' + Math.ceil(p / 100).toLocaleString('en-GH');
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');
const key = () => crypto.randomUUID();
const stamp = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Accra' }).format(new Date(iso));
const words = (s: string) => s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const METHODS: Record<string, string> = { cash: 'Cash', momo: 'Mobile money', bank_transfer: 'Bank transfer', cheque: 'Cheque', paystack: 'Card / online' };

type Item = { id: string; name: string; kind: string; quantity: number; unitPricePesewas: number; totalPesewas: number; specification: string };
type Detail = {
  id: string; orderNumber: string; customerName: string; customerEmail: string; customerPhone: string; source: string; status: string; paymentStatus: string;
  totalPesewas: number; requiresReview: boolean; createdAt: string; takenBy: string; payLater: boolean; voucherName: string; voucherEmail: string; salesperson: string; promisedDate: string; customerNote: string;
  collectedPesewas: number; refundedPesewas: number; refundablePesewas: number; outstandingPesewas: number;
  items: Item[];
  payments: { id: string; amountPesewas: number; feePesewas: number; provider: string; externalReference: string; proofUrl: string; status: string; paidAt: string; createdAt: string; recordedBy: string }[];
  refunds: { id: string; amountPesewas: number; method: string; externalReference: string; reason: string; occurredAt: string; recordedBy: string }[];
  history: { id: string; status: string; note: string; actor: string; createdAt: string }[];
  revisions: { id: string; version: number; changes: string; reason: string; changedBy: string; place: string; createdAt: string }[];
  jobs: { id: string; jobNumber: string; stage: string; assignedTo: string; dueDate: string; departmentName?: string }[];
};

const safeUrl = (u?: string) => { try { const p = new URL(u || '', location.origin); return ['http:', 'https:'].includes(p.protocol) ? p.href : undefined; } catch { return undefined; } };
const cleanNote = (n: string) => n.split('\n').filter((l) => !/^(Fulfilment|Artwork option|Artwork link):/i.test(l.trim())).join('\n').trim();
const spec = (item: Item): Record<string, unknown> => { try { return JSON.parse(item.specification || '{}'); } catch { return {}; } };
const FIELD_LABEL: Record<string, string> = { customerName: 'Name', customerEmail: 'Email', customerPhone: 'Phone', promisedDate: 'Needed by', customerNote: 'Notes', salesperson: 'Marketer', fulfilmentMethod: 'Pickup or delivery', deliveryAddress: 'Delivery address', deliveryLandmark: 'Landmark' };

function itemFacts(item: Item) {
  const s = spec(item) as { width?: number; height?: number; unit?: string; dtfSize?: string; finishing?: Parameters<typeof describeFinishing>[0]; needsDesign?: boolean; description?: string; pullup?: { sizeCm: number; material: string; level: string } };
  const facts: string[] = [];
  if (s.width) facts.push(`${s.width} × ${s.height} ${s.unit}`);
  if (s.dtfSize) facts.push(`Size ${s.dtfSize}`);
  if (s.pullup) facts.push(`${s.pullup.sizeCm} cm · ${s.pullup.material} · ${words(s.pullup.level)}`);
  if (s.finishing) facts.push(describeFinishing(s.finishing));
  if (s.needsDesign) facts.push('Design included');
  if (s.description) facts.push(String(s.description));
  return facts.filter(Boolean);
}

export default function OrderDetails({ id, onBack, onChanged, canRecordPayment, isAdmin }: { id: string; onBack: () => void; onChanged: () => void; canRecordPayment: boolean; isAdmin: boolean }) {
  const [order, setOrder] = useState<Detail | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [showInvoice, setShowInvoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'payment' | 'refund' | 'edit' | null>(null);
  const [commands, setCommands] = useState<QueuedCommand[]>([]);
  const [policy, setPolicy] = useState('');
  const [quotePrices, setQuotePrices] = useState<Record<string, string>>({});
  const [pay, setPay] = useState({ amount: '', method: 'cash', reference: '', proofUrl: '', proofName: '', date: new Date().toISOString().slice(0, 16), requestKey: key() });
  const [refund, setRefund] = useState({ reason: '', cancel: false, confirmed: false });
  const [edit, setEdit] = useState({ customerName: '', customerEmail: '', customerPhone: '', promisedDate: '', customerNote: '', salesperson: '', fulfilmentMethod: 'pickup', deliveryAddress: '', deliveryLandmark: '', reason: '' });

  async function load() {
    try {
      const detail = await api.orderDetail<Detail>(id);
      setOrder(detail);
      api.orderReceipt<ReceiptData>(id).then(setReceipt).catch(() => undefined);
    } catch (e) { toast(errorText(e)); }
  }
  useEffect(() => {
    load();
    listCommands().then(setCommands).catch(() => setCommands([]));
    if (isAdmin) api.policies<{ refundPolicy: string }>().then((p) => setPolicy(p.refundPolicy)).catch(() => undefined);
  }, [id]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try { await fn(); setMode(null); await load(); onChanged(); if (done) toast(done, 'success'); } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }

  function openPayment() { setPay({ amount: '', method: 'cash', reference: '', proofUrl: '', proofName: '', date: new Date().toISOString().slice(0, 16), requestKey: key() }); setMode('payment'); }
  function openRefund() { setRefund({ reason: '', cancel: false, confirmed: false }); setPay({ amount: '', method: 'cash', reference: '', proofUrl: '', proofName: '', date: new Date().toISOString().slice(0, 16), requestKey: key() }); setMode('refund'); }
  function openEdit() {
    if (!order) return;
    const specs = order.items.map(spec) as Record<string, string>[];
    setEdit({
      customerName: order.customerName, customerEmail: order.customerEmail, customerPhone: order.customerPhone, promisedDate: order.promisedDate, customerNote: order.customerNote, salesperson: order.salesperson,
      fulfilmentMethod: specs.find((s) => s.fulfilmentMethod)?.fulfilmentMethod || 'pickup', deliveryAddress: specs.find((s) => s.deliveryAddress)?.deliveryAddress || '', deliveryLandmark: specs.find((s) => s.deliveryLandmark)?.deliveryLandmark || '', reason: '',
    });
    setMode('edit');
  }

  async function uploadProof(file?: File) {
    if (!file) return;
    try { const r = await api.uploadArtwork(file); setPay((p) => ({ ...p, proofUrl: r.url, proofName: file.name })); } catch (e) { toast(errorText(e)); }
  }

  function savePayment(e: React.FormEvent) {
    e.preventDefault();
    if (pay.method !== 'cash' && !pay.reference.trim() && !pay.proofUrl) { toast('Enter the transaction ID or upload a screenshot of the payment'); return; }
    const dto = { requestKey: pay.requestKey, amountPesewas: Math.round(Number(pay.amount) * 100), method: pay.method, externalReference: pay.reference.trim() || undefined, proofUrl: pay.proofUrl || undefined, occurredAt: new Date(pay.date + 'Z').toISOString() };
    if (mode === 'refund') run(() => api.recordRefund(id, { ...dto, externalReference: pay.reference.trim() || 'refund', reason: refund.reason, cancelRemainingWork: refund.cancel, confirmedExternalPayment: refund.confirmed }), 'Refund recorded');
    else run(() => api.recordPayment(id, dto), 'Payment recorded');
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    const specs = order.items.map(spec) as Record<string, string>[];
    const current: Record<string, string> = { customerName: order.customerName, customerEmail: order.customerEmail, customerPhone: order.customerPhone, promisedDate: order.promisedDate, customerNote: order.customerNote, salesperson: order.salesperson, fulfilmentMethod: specs.find((s) => s.fulfilmentMethod)?.fulfilmentMethod || 'pickup', deliveryAddress: specs.find((s) => s.deliveryAddress)?.deliveryAddress || '', deliveryLandmark: specs.find((s) => s.deliveryLandmark)?.deliveryLandmark || '' };
    const patch: Record<string, string> = { reason: edit.reason };
    for (const k of Object.keys(current)) if ((edit as Record<string, string>)[k] !== current[k]) patch[k] = (edit as Record<string, string>)[k];
    await run(() => api.editOrder(id, patch), 'Order updated');
  }

  if (!order) return <section className="ord"><button className="button ghost" onClick={onBack}><ArrowLeft />Orders</button><p role="status" className="muted">Loading order…</p></section>;

  const files = order.items.flatMap((i) => { const s = spec(i) as { artworkUrl?: string; artworkName?: string }; return s.artworkUrl ? [{ url: s.artworkUrl, name: s.artworkName || 'Artwork', item: i.name }] : []; });
  const fulfilment = (order.items.map(spec).find((s) => (s as { fulfilmentMethod?: string }).fulfilmentMethod) || {}) as { fulfilmentMethod?: string; deliveryAddress?: string; deliveryLandmark?: string };
  const momoPending = mode === 'payment' && pay.method === 'momo' && Number(pay.amount) > 0;
  const paymentTone = order.paymentStatus === 'paid' ? 'good' : order.paymentStatus === 'unpaid' ? 'bad' : 'warn';
  const timeline = [
    ...order.history.map((h) => ({ at: h.createdAt, title: words(h.status), text: h.note, who: h.actor, extra: null as null | React.ReactNode })),
    ...order.revisions.map((r) => {
      const changes = JSON.parse(r.changes || '{}') as Record<string, { from: string; to: string }>;
      return { at: r.createdAt, title: 'Order edited', text: `Reason: ${r.reason}`, who: r.changedBy, extra: (
        <div className="ord-change">
          {Object.entries(changes).map(([field, c]) => <div key={field}>{FIELD_LABEL[field] || field}: <del>{c.from || 'empty'}</del> → <ins>{c.to || 'empty'}</ins></div>)}
          {r.place && <div>From: {r.place}</div>}
        </div>
      ) };
    }),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at));

  return (
    <div className="ord">
      <div className="ord-head no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button className="button ghost" onClick={onBack}><ArrowLeft />Orders</button>
          <div>
            <h2>Order {order.orderNumber}</h2>
            <p>{stamp(order.createdAt)} · taken by {order.takenBy || (order.source === 'online' ? 'the customer online' : 'not recorded')}</p>
          </div>
          <span className="ord-pill">{words(order.status)}</span>
          <span className={'ord-pill ' + paymentTone}>{words(order.paymentStatus)}</span>
          {order.payLater && <span className="ord-pill warn">Pay later</span>}
          {order.outstandingPesewas > 0 && order.status !== 'cancelled' && <span className="ord-pill bad">Owes {money(order.outstandingPesewas)}</span>}
          <SyncStatusBadge status={subjectSyncStatus(commands, 'orderId', order.id)} />
        </div>
        <div className="action-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="button ghost" onClick={() => setShowInvoice(!showInvoice)}><FileText />{showInvoice ? 'Hide invoice' : 'View invoice'}</button>
          <button className="button ghost" onClick={() => window.print()}><Printer />Print</button>
          <button className="button ghost" disabled={!receipt} onClick={() => api.downloadOrderReceipt(id, receipt?.number || order.orderNumber).catch((e) => toast(errorText(e)))}><Download />PDF</button>
          <button className="button ghost" disabled={!receipt || !order.customerEmail || busy} title={order.customerEmail ? '' : 'This order has no customer email'} onClick={() => run(() => api.emailOrderReceipt<{ to: string }>(id), 'Receipt emailed')}><Mail />Email</button>
        </div>
      </div>

      {showInvoice && receipt && <ReceiptDocument data={receipt} />}

      <div className="ord-split no-print">
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="ord-card">
            <h3>Items</h3>
            {order.items.map((item) => {
              const s = spec(item) as { artworkUrl?: string; artworkName?: string };
              return (
                <div className="ord-item" key={item.id}>
                  <div className="ord-item-top"><span>{item.name}</span><span>{money(item.totalPesewas)}</span></div>
                  <small>{item.quantity} × {item.unitPricePesewas ? money(item.unitPricePesewas) : 'price to confirm'}</small>
                  {itemFacts(item).map((f) => <small key={f}>{f}</small>)}
                  {s.artworkUrl && <div className="ord-files"><a href={safeUrl(s.artworkUrl)} target="_blank" rel="noreferrer"><Paperclip size={12} />{s.artworkName || 'Artwork'}</a></div>}
                </div>
              );
            })}
            {order.requiresReview && (
              <form style={{ marginTop: 12, display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); run(() => api.confirmQuote(id, { items: order.items.filter((i) => !i.unitPricePesewas && ['custom', 'customization', 'secretarial'].includes(i.kind)).map((i) => ({ id: i.id, unitPricePesewas: Math.round(Number(quotePrices[i.id]) * 100) })), reason: 'Agreed custom service quote' }), 'Quote confirmed'); }}>
                <strong>Confirm the price of the quoted items</strong>
                {order.items.filter((i) => !i.unitPricePesewas && ['custom', 'customization', 'secretarial'].includes(i.kind)).map((i) => <label key={i.id}>{i.name}, price for one (GH₵)<input required type="number" min="0.01" step="0.01" value={quotePrices[i.id] || ''} onChange={(e) => setQuotePrices({ ...quotePrices, [i.id]: e.target.value })} /></label>)}
                <div><button disabled={busy} className="button primary">Confirm quote</button></div>
              </form>
            )}
          </section>

          <section className="ord-card">
            <h3>Files and artwork</h3>
            {files.length ? <div className="ord-files">{files.map((f) => <a key={f.url} href={safeUrl(f.url)} target="_blank" rel="noreferrer" title={f.item}><Paperclip size={12} />{f.name}</a>)}{order.payments.filter((p) => p.proofUrl).map((p) => <a key={p.id} href={safeUrl(p.proofUrl)} target="_blank" rel="noreferrer"><Paperclip size={12} />Payment proof</a>)}</div> : <p className="muted">No files were uploaded with this order.</p>}
          </section>

          <section className="ord-card">
            <h3>History</h3>
            <ul className="ord-timeline">
              {timeline.map((t, i) => (
                <li key={i}><div><strong>{t.title}</strong>{t.text && <div style={{ fontSize: '.85rem' }}>{t.text}</div>}{t.extra}<small>{stamp(t.at)}{t.who ? ` · ${t.who}` : ''}</small></div></li>
              ))}
            </ul>
          </section>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <section className="ord-card">
            <h3>Customer</h3>
            <div className="ord-kv">
              <div><span>Name</span><span>{order.customerName}</span></div>
              {order.customerPhone && <div><span>Phone</span><span>{order.customerPhone}</span></div>}
              {order.customerEmail && <div><span>Email</span><span>{order.customerEmail}</span></div>}
              <div><span>Customer type</span><span>{order.source === 'salesperson' ? 'Marketer' : words(order.source)}</span></div>
              {order.salesperson && <div><span>Marketer</span><span>{order.salesperson}</span></div>}
              <div><span>Pickup or delivery</span><span>{fulfilment.fulfilmentMethod === 'delivery' ? 'Delivery' : 'Pickup'}</span></div>
              {fulfilment.deliveryAddress && <div><span>Address</span><span>{[fulfilment.deliveryAddress, fulfilment.deliveryLandmark].filter(Boolean).join(', ')}</span></div>}
              {order.promisedDate && <div><span>Needed by</span><span>{order.promisedDate}</span></div>}
              {cleanNote(order.customerNote) && <div><span>Notes</span><span style={{ fontWeight: 400 }}>{cleanNote(order.customerNote)}</span></div>}
            </div>
            {!['completed', 'cancelled'].includes(order.status) && <div style={{ marginTop: 12 }}><button className="button ghost" onClick={openEdit}><Pencil />Edit order</button></div>}
          </section>

          <section className="ord-card">
            <h3>Money</h3>
            {order.payLater && <p className="ord-hint" style={{ marginBottom: 10 }}>Pay later. {order.voucherName || order.voucherEmail} vouched for this customer and answers for the balance if it is not paid. Taken by {order.takenBy || 'not recorded'}.</p>}
            {order.outstandingPesewas > 0 && order.status !== 'cancelled' && <p className="ord-hint" style={{ marginBottom: 10 }}>Work can go ahead, but delivery stays blocked until the {money(order.outstandingPesewas)} balance is paid.</p>}
            <div className="ord-kv">
              <div><span>Order total</span><span>{money(order.totalPesewas)}</span></div>
              <div><span>Paid</span><span>{money(order.collectedPesewas)}</span></div>
              {isAdmin && order.refundedPesewas > 0 && <div><span>Refunded</span><span>− {money(order.refundedPesewas)}</span></div>}
              <div><span>Balance</span><span>{money(order.outstandingPesewas)}</span></div>
            </div>
            {order.payments.length > 0 && <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
              {order.payments.map((p) => (
                <div key={p.id} style={{ fontSize: '.85rem', borderTop: '1px solid var(--color-stone)', paddingTop: 10 }}>
                  <strong>{money(p.amountPesewas)}</strong> · {METHODS[p.provider] || p.provider} · {words(p.status)}
                  {p.externalReference && <div className="ord-change">Reference {p.externalReference}</div>}
                  {p.proofUrl && <div className="ord-files" style={{ marginTop: 4 }}><a href={safeUrl(p.proofUrl)} target="_blank" rel="noreferrer"><Paperclip size={12} />Payment proof</a></div>}
                  <small className="muted" style={{ display: 'block' }}>{stamp(p.paidAt || p.createdAt)}{p.recordedBy ? ` · ${p.recordedBy}` : ''}</small>
                </div>
              ))}
            </div>}
            {isAdmin && order.refunds.map((r) => <p key={r.id} style={{ fontSize: '.85rem' }}>Refund {money(r.amountPesewas)} · {METHODS[r.method] || r.method}<br /><small className="muted">{r.reason}</small></p>)}
            <div className="action-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {canRecordPayment && !order.requiresReview && order.status !== 'cancelled' && order.outstandingPesewas > 0 && <button className="button primary" onClick={openPayment}>Record payment</button>}
              {isAdmin && order.refundablePesewas > 0 && <button className="button ghost" onClick={openRefund}>Record refund</button>}
              {!order.requiresReview && !['cancelled', 'completed', 'on_hold'].includes(order.status) && !order.jobs.length && <button disabled={busy} className="button ghost" onClick={() => run(() => api.releaseOrder(id), 'Released to production')}>Release to production</button>}
            </div>
          </section>

          {order.jobs.length > 0 && (
            <section className="ord-card">
              <h3>Production</h3>
              <div className="ord-kv">{order.jobs.map((j) => <div key={j.id}><span>{j.jobNumber}{j.departmentName ? ` · ${j.departmentName}` : ''}</span><span>{words(j.stage)}</span></div>)}</div>
            </section>
          )}
        </div>
      </div>

      {mode && (
        <div className="drawer-backdrop no-print" onClick={() => !busy && setMode(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 60, display: 'grid', placeItems: 'center', padding: 16 }}>
          <div className="ord-card" onClick={(e) => e.stopPropagation()} style={{ width: 'min(560px,100%)', maxHeight: '90vh', overflowY: 'auto' }}>
            {mode === 'edit' ? (
              <form className="ord" onSubmit={saveEdit} style={{ gap: 12 }}>
                <h3 style={{ margin: 0 }}>Edit order {order.orderNumber}</h3>
                <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>Every change is kept in the order history with your name, the time and where it was made from. Items and prices cannot be changed here.</p>
                <div className="ord-grid">
                  <label>Name<input required minLength={2} value={edit.customerName} onChange={(e) => setEdit({ ...edit, customerName: e.target.value })} /></label>
                  <label>Phone<input value={edit.customerPhone} onChange={(e) => setEdit({ ...edit, customerPhone: e.target.value })} /></label>
                  <label>Email<input type="email" value={edit.customerEmail} onChange={(e) => setEdit({ ...edit, customerEmail: e.target.value })} /></label>
                  <label>Needed by<input type="date" value={edit.promisedDate} onChange={(e) => setEdit({ ...edit, promisedDate: e.target.value })} /></label>
                  {order.source === 'salesperson' && <label>Marketer<input value={edit.salesperson} onChange={(e) => setEdit({ ...edit, salesperson: e.target.value })} /></label>}
                </div>
                <div className="ord-choice">{(['pickup', 'delivery'] as const).map((m) => <button type="button" key={m} className={edit.fulfilmentMethod === m ? 'on' : ''} onClick={() => setEdit({ ...edit, fulfilmentMethod: m })}>{m === 'pickup' ? 'Pickup' : 'Delivery'}</button>)}</div>
                {edit.fulfilmentMethod === 'delivery' && <div className="ord-grid"><label>Delivery address<input required value={edit.deliveryAddress} onChange={(e) => setEdit({ ...edit, deliveryAddress: e.target.value })} /></label><label>Landmark<input value={edit.deliveryLandmark} onChange={(e) => setEdit({ ...edit, deliveryLandmark: e.target.value })} /></label></div>}
                <label>Notes<textarea value={edit.customerNote} onChange={(e) => setEdit({ ...edit, customerNote: e.target.value })} /></label>
                <label>Why are you changing it?<input required minLength={3} maxLength={300} value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></label>
                <div style={{ display: 'flex', gap: 8 }}><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button><button type="button" className="button ghost" onClick={() => setMode(null)}>Cancel</button></div>
              </form>
            ) : (
              <form className="ord" onSubmit={savePayment} style={{ gap: 12 }}>
                <h3 style={{ margin: 0 }}>{mode === 'refund' ? 'Record a refund already paid out' : 'Record a payment'}</h3>
                {mode === 'refund' && policy && <details><summary>Refund policy</summary><p style={{ fontSize: '.85rem' }}>{policy}</p></details>}
                <div className="ord-choice">{Object.entries(METHODS).filter(([m]) => m !== 'paystack' || mode === 'refund').map(([m, label]) => <button type="button" key={m} className={pay.method === m ? 'on' : ''} onClick={() => setPay({ ...pay, method: m })}>{label}</button>)}</div>
                <div className="ord-grid">
                  <label>Amount (GH₵)<input autoFocus required type="number" min="1" step={(mode === 'refund' ? order.refundablePesewas : order.outstandingPesewas) % 100 ? 'any' : '1'} max={(mode === 'refund' ? order.refundablePesewas : order.outstandingPesewas) / 100} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
                  <label>Date and time<input required type="datetime-local" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></label>
                </div>
                {mode === 'payment' && !order.payLater && order.collectedPesewas === 0 && <p className="ord-hint">At least 70% ({money(Math.min(order.totalPesewas, Math.ceil(order.totalPesewas * 0.7 / 100) * 100))}) must be paid first. Several payments by different methods are fine.</p>}
                {(pay.method !== 'cash' || mode === 'refund') && <label>Transaction ID{mode === 'payment' ? <small> or upload a screenshot</small> : null}<input maxLength={150} value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></label>}
                {mode === 'payment' && pay.method !== 'cash' && (
                  <FileDrop label="Screenshot of the payment" hint="Image or PDF, up to 10 MB" accept="image/*,.pdf" maxMB={10} value={pay.proofUrl ? { url: pay.proofUrl, name: pay.proofName } : null}
                    onFile={(file) => uploadProof(file)} onClear={() => setPay((p) => ({ ...p, proofUrl: '', proofName: '' }))} />
                )}
                {momoPending && Math.round(Number(pay.amount) * 100) === order.outstandingPesewas && order.collectedPesewas === 0 && <div className="ord-momo">Customer pays <strong>{money(order.outstandingPesewas + Math.ceil(order.outstandingPesewas * 0.01 / 100) * 100)}</strong></div>}
                {mode === 'refund' && <>
                  <label>Reason the customer will see<textarea required minLength={3} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} /></label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={refund.cancel} onChange={(e) => setRefund({ ...refund, cancel: e.target.checked })} />Cancel the remaining work</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input required type="checkbox" checked={refund.confirmed} onChange={(e) => setRefund({ ...refund, confirmed: e.target.checked })} />I have already returned this money outside the app</label>
                </>}
                <div style={{ display: 'flex', gap: 8 }}><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="button ghost" onClick={() => setMode(null)}>Cancel</button></div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
