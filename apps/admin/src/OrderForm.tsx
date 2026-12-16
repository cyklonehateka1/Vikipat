import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { api, isQueued } from './api';
import type { PricingRule } from './PricingStudio';
import { FinishingFields, PullUpFields, finishingBody, noFinishing, offeredFinishing } from './FinishingFields';
import type { FinishingOptionRow, FinishingPick, PullUpPriceRow } from './FinishingFields';
import { toast } from './toast';
import { SecretarialFields, useSecretarial } from './secretarial';
import { FileDrop } from './FileDrop';
import { priceOrder, type OrderBody, type PricedOrder } from './localPricing';
import { normalizeSize, pickRoll } from '@vikipat/pricing-engine/core';

const money = (p: number) => 'GH₵ ' + Math.ceil(p / 100).toLocaleString('en-GH');
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');
const key = () => crypto.randomUUID();

type Product = { id: string; name: string; price: number; stock: number; status: string };
type Unit = 'ft' | 'in' | 'cm' | 'mm' | 'm';
type Kind = 'print' | 'print_cut' | 'lamination' | 'cutting' | 'dtf' | 'pullup' | 'product' | 'customization' | 'secretarial' | 'custom';
type Line = {
  key: string; kind: Kind; finishing: FinishingPick; serviceCode: string; productId: string; name: string;
  width: string; height: string; unit: Unit; quantity: number | string; needsDesign: boolean; designFee: string;
  unitPrice: string; description: string; artworkUrl: string; artworkName: string;
  pullupMaterial: string; pullupLevel: string; pullupSize: string; dtfSize: string; rollFeet: string; secretarialCode: string;
};
type DtfRow = { size: string; label: string; pricePesewas: number; active: boolean };

const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: 'print', label: 'Large format print', hint: 'Banners, stickers and other prints by size' },
  { kind: 'print_cut', label: 'Print and cut', hint: 'Printed sticker cut to shape (SAV or transparent SAV)' },
  { kind: 'lamination', label: 'Lamination only', hint: 'Customer brings a print to be laminated' },
  { kind: 'cutting', label: 'Cutting only', hint: 'Machine cutting of material the customer brings' },
  { kind: 'dtf', label: 'DTF print', hint: 'Priced per piece, A1 to A4' },
  { kind: 'pullup', label: 'Pull-up banner', hint: 'Fixed price by material, service and size' },
  { kind: 'product', label: 'Shop product', hint: 'Something from the shop shelf' },
  { kind: 'customization', label: 'Customization and branding', hint: 'Branded items, apparel, gifts' },
  { kind: 'secretarial', label: 'Secretarial service', hint: 'Copying, printing, typing, binding. Fixed price list' },
  { kind: 'custom', label: 'Other job', hint: 'Anything else, priced by hand' },
];
const PRINT_CUT_MATERIALS = ['sav-sticker', 'transparent-sav'];
const SERVICE_ONLY = ['lamination', 'cutting-only', 'cutting-sav', 'cutting-tsav'];
const LAMINATION = 'lamination';
const CUTTING = 'cutting-only';
const priced = (k: Kind) => ['print', 'print_cut', 'lamination', 'cutting'].includes(k);
const handPriced = (k: Kind) => ['customization', 'custom'].includes(k);

const blank = (): Line => ({
  key: key(), kind: 'print', finishing: noFinishing, serviceCode: '', productId: '', name: '', width: '', height: '', unit: 'ft', quantity: 1,
  needsDesign: false, designFee: '100', unitPrice: '', description: '', artworkUrl: '', artworkName: '', pullupMaterial: '', pullupLevel: '', pullupSize: '', dtfSize: '', rollFeet: '', secretarialCode: '',
});

/** The rolls a job can be cut from: the narrowest that fits (chosen automatically) and any wider one. */
const rollChoices = (rules: PricingRule[], l: Line) => {
  const rolls = rules.find((r) => r.code === l.serviceCode)?.rolls ?? [];
  const w = Number(l.width); const h = Number(l.height);
  if (!rolls.length || !(w > 0) || !(h > 0)) return null;
  const size = normalizeSize(w, h, l.unit);
  const widthFeet = size.unit === 'ft' ? size.width : size.width / 12;
  const auto = pickRoll(rolls, widthFeet);
  if (!auto) return null;
  const options = [...rolls].sort((a, b) => a.feet - b.feet).filter((r) => r.feet >= auto.feet);
  return { auto, options, chosen: options.find((r) => String(r.feet) === l.rollFeet) ?? auto };
};

const lockedSizes = (rules: PricingRule[], code: string) => { const r = rules.find((x) => x.code === code); return r && r.allowCustomSize === false && r.fixedSizes?.length ? r.fixedSizes : null; };
const sizeKey = (rules: PricingRule[], l: Line) => { const i = (lockedSizes(rules, l.serviceCode) ?? []).findIndex((s) => String(s.width) === l.width && String(s.height) === l.height && s.unit === l.unit); return i < 0 ? '' : String(i); };

type CustomerMatch = { id: string; name: string; email: string; company: string; phones: string[] };
function CustomerLookup({ onPick }: { onPick: (c: CustomerMatch) => void }) {
  const [q, setQ] = useState(''); const [results, setResults] = useState<CustomerMatch[]>([]); const [open, setOpen] = useState(false);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); return; }
    const t = window.setTimeout(() => { api.customers<CustomerMatch[]>(term).then((r) => setResults(r.slice(0, 8))).catch(() => setResults([])); }, 300);
    return () => window.clearTimeout(t);
  }, [q]);
  return (
    <div style={{ position: 'relative' }}>
      <label>Find an existing customer
        <input type="search" value={q} placeholder="Search name, phone or email" onChange={(e) => { setQ(e.target.value); setOpen(true); }} onBlur={() => window.setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} />
      </label>
      {open && results.length > 0 && (
        <ul role="listbox" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, margin: '4px 0 0', padding: 4, listStyle: 'none', maxHeight: 280, overflowY: 'auto', background: '#fff', border: '1px solid var(--color-line)', borderRadius: 12, boxShadow: '0 12px 30px -16px rgb(0 0 0/.4)' }}>
          {results.map((c) => (
            <li key={c.id}><button type="button" className="button ghost" style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left' }} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(c); setQ(''); setResults([]); setOpen(false); }}>
              <span><strong>{c.name || c.email || c.phones[0]}</strong><small style={{ display: 'block' }}>{[c.phones[0], c.email, c.company].filter(Boolean).join(' · ')}</small></span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type PaymentChoice = '' | 'later' | 'cash' | 'momo' | 'bank_transfer' | 'cheque';
type Method = 'cash' | 'momo' | 'bank_transfer' | 'cheque';
type PayRow = { key: string; method: Method; amount: string; reference: string; proofUrl: string; proofName: string };
const METHODS: [Method, string][] = [['cash', 'Cash'], ['momo', 'Mobile money'], ['bank_transfer', 'Bank transfer'], ['cheque', 'Cheque']];
const wholeCedi = (p: number) => Math.ceil(Number((p / 100).toFixed(6))) * 100;
const deposit = (total: number) => Math.min(total, wholeCedi(total * 0.7));
const newRow = (pesewas: number): PayRow => ({ key: key(), method: 'cash', amount: pesewas > 0 ? String(pesewas / 100) : '', reference: '', proofUrl: '', proofName: '' });

export default function OrderForm({ rules, products, canChangePower = false, onCreated, onQueued, onCancel }: { rules: PricingRule[]; products: Product[]; canChangePower?: boolean; onCreated: (id: string) => void; onQueued: () => void; onCancel: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState({ customerName: '', customerEmail: '', customerPhone: '', source: 'walk_in', salesperson: '', fulfilmentMethod: 'pickup', deliveryAddress: '', deliveryLandmark: '', requestedDate: '', customerNote: '' });
  const [lines, setLines] = useState<Line[]>([]);
  const [activeKey, setActiveKey] = useState('');
  const [mode, setMode] = useState<'' | 'now' | 'later'>('');
  const [rows, setRows] = useState<PayRow[]>([]);
  const [voucher, setVoucher] = useState('');
  const [staff, setStaff] = useState<{ email: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false);
  const [requestKey] = useState(key);
  const secretarial = useSecretarial();
  useEffect(() => {
    try { const saved = localStorage.getItem('staff:vouchers'); if (saved) setStaff(JSON.parse(saved)); } catch { /* no saved copy */ }
    api.productionAssignees<{ email: string; name: string }[]>().then((list) => { setStaff(list); try { localStorage.setItem('staff:vouchers', JSON.stringify(list)); } catch { /* storage full */ } }).catch(() => undefined);
  }, []);
  const [finishingRows, setFinishingRows] = useState<FinishingOptionRow[]>([]); const [pullups, setPullups] = useState<PullUpPriceRow[]>([]); const [dtf, setDtf] = useState<DtfRow[]>([]);
  // The price lists load in the background and are kept on the device, so pricing works at once and offline.
  useEffect(() => {
    const load = <T,>(name: string, fetch: () => Promise<T[]>, set: (rows: T[]) => void) => {
      try { const saved = localStorage.getItem(`prices:${name}`); if (saved) set(JSON.parse(saved)); } catch { /* no saved copy */ }
      fetch().then((rows) => { set(rows); try { localStorage.setItem(`prices:${name}`, JSON.stringify(rows)); } catch { /* storage full */ } }).catch(() => undefined);
    };
    load('finishing', () => api.finishingOptions<FinishingOptionRow[]>(), setFinishingRows);
    load('pullups', () => api.pullupPrices<PullUpPriceRow[]>(), setPullups);
    load('dtf', () => api.dtfPrices<DtfRow[]>(), setDtf);
  }, []);

  const printRules = useMemo(() => rules.filter((r) => !SERVICE_ONLY.includes(r.code)), [rules]);
  const cutRules = useMemo(() => rules.filter((r) => PRINT_CUT_MATERIALS.includes(r.code)), [rules]);
  const materialsFor = (k: Kind) => (k === 'print' ? printRules : k === 'print_cut' ? cutRules : []);

  const update = (k: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const setKind = (l: Line, kind: Kind) => {
    const service = kind === 'lamination' ? LAMINATION : kind === 'cutting' ? CUTTING : '';
    update(l.key, { kind, serviceCode: service, finishing: kind === 'print_cut' ? { ...noFinishing, cutting: true, cuttingMethod: 'machine' } : noFinishing });
  };

  const overrideRoll = (l: Line) => { const c = rollChoices(rules, l); return c && c.chosen.feet !== c.auto.feet ? c.chosen.feet : undefined; };
  const body = () => ({
    ...form, customerName: form.customerName || 'Customer', customerPhone: form.customerPhone || undefined, artworkOption: 'later', requestKey, deliveryFeePesewas: 0,
    items: lines.map((l) => {
      const base = { quantity: Number(l.quantity), ...(l.artworkUrl && !l.needsDesign && l.pullupLevel !== 'complete' ? { artworkUrl: l.artworkUrl, artworkName: l.artworkName } : {}) };
      if (priced(l.kind)) {
        const offered = offeredFinishing(finishingRows, l.serviceCode).filter((row) => (l.kind === 'print_cut' ? true : row.code !== 'cutting'));
        const finishing = l.kind === 'lamination' || l.kind === 'cutting' ? undefined : finishingBody(l.finishing, offered);
        return { type: 'large_format', ...base, serviceCode: l.serviceCode, width: Number(l.width), height: Number(l.height), unit: l.unit, needsDesign: l.needsDesign, designFeePesewas: l.needsDesign ? Math.round(Number(l.designFee) * 100) : undefined, finishing, ...(overrideRoll(l) ? { rollFeet: overrideRoll(l) } : {}) };
      }
      if (l.kind === 'dtf') return { type: 'dtf', ...base, dtfSize: l.dtfSize };
      if (l.kind === 'pullup') return { type: 'pullup', ...base, pullupMaterial: l.pullupMaterial, pullupLevel: l.pullupLevel, pullupSizeCm: Number(l.pullupSize) };
      if (l.kind === 'product') return { type: 'product', ...base, productId: l.productId };
      if (l.kind === 'secretarial') return { type: 'secretarial', ...base, secretarialCode: l.secretarialCode, description: l.description };
      return { type: l.kind, ...base, name: l.name, unitPricePesewas: l.unitPrice ? Math.round(Number(l.unitPrice) * 100) : undefined, description: l.description };
    }),
  });
  const lineReady = (l: Line) => {
    if (!(Number(l.quantity) >= 1)) return false;
    if (priced(l.kind)) return Boolean(l.serviceCode) && Number(l.width) > 0 && Number(l.height) > 0 && (!l.needsDesign || Number(l.designFee) >= 100);
    if (l.kind === 'dtf') return Boolean(l.dtfSize);
    if (l.kind === 'pullup') return Boolean(l.pullupMaterial && l.pullupLevel && l.pullupSize);
    if (l.kind === 'product') return Boolean(l.productId);
    if (l.kind === 'secretarial') return Boolean(l.secretarialCode);
    return l.name.trim().length >= 2;
  };
  const allReady = lines.length > 0 && lines.every(lineReady);
  const currentInput = JSON.stringify(body());
  // Priced here from the rates already loaded; the server prices it again when the order is saved.
  const local = useMemo<{ estimate: PricedOrder | null; error: string }>(() => {
    if (!allReady) return { estimate: null, error: '' };
    try { return { estimate: priceOrder(body() as unknown as OrderBody, { rules, finishing: finishingRows, pullups, dtf, products, secretarial: secretarial.data }), error: '' }; }
    catch (e) { return { estimate: null, error: errorText(e) }; }
  }, [currentInput, rules, finishingRows, pullups, dtf, products, secretarial.data]);
  const estimate = local.estimate;
  // A problem with the size or material shows as a toast once typing pauses.
  useEffect(() => {
    if (!local.error) return;
    const t = window.setTimeout(() => toast(local.error), 600);
    return () => window.clearTimeout(t);
  }, [local.error]);
  const validEstimate = estimate !== null;

  async function upload(file: File | undefined, done: (url: string, name: string) => void) {
    if (!file) return;
    setUploading(true);
    try { const r = await api.uploadArtwork(file); done(r.url, file.name); } catch (e) { toast(errorText(e)); } finally { setUploading(false); }
  }

  const baseTotal = validEstimate ? estimate!.totalPesewas : 0;
  const paidNow = rows.reduce((sum, r) => sum + Math.round((Number(r.amount) || 0) * 100), 0);
  const momoSolo = mode === 'now' && rows.length === 1 && rows[0].method === 'momo' && paidNow === baseTotal && baseTotal > 0;
  const total = baseTotal + (momoSolo ? wholeCedi(baseTotal * 0.01) : 0);
  const minimum = deposit(baseTotal);
  const balance = Math.max(0, baseTotal - paidNow);
  const lastTotal = useRef(0);
  useEffect(() => {
    const before = lastTotal.current; lastTotal.current = baseTotal;
    // A single full payment follows the order total as items change.
    setRows((list) => (mode === 'now' && list.length === 1 && Math.round(Number(list[0].amount) * 100) === before ? [{ ...list[0], amount: baseTotal > 0 ? String(baseTotal / 100) : '' }] : list));
  }, [baseTotal, mode]);
  const setRow = (k: string, patch: Partial<PayRow>) => setRows((list) => list.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  function chooseMode(next: 'now' | 'later') {
    const wrap = formRef.current?.querySelector('.ord-pay-method'); wrap?.removeAttribute('data-invalid'); wrap?.removeAttribute('data-error');
    setMode(next);
    setRows(next === 'now' ? [newRow(baseTotal)] : []);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!lines.length) { toast('Add at least one item first'); return; }
    const incomplete = lines.find((l) => !lineReady(l));
    if (incomplete) {
      // Show the unfinished item and mark its empty fields.
      setActiveKey(incomplete.key);
      window.requestAnimationFrame(() => formRef.current?.reportValidity());
      return;
    }
    if (!validEstimate) { toast(local.error || 'Complete the items to see the price, then create the order'); return; }
    if (form.customerName.trim().length < 2) { toast('Enter the customer name'); return; }
    if (!form.customerPhone.trim() && !form.customerEmail.trim()) { toast('Enter the customer phone number or email'); return; }
    if (form.source === 'salesperson' && !form.salesperson.trim()) { toast('Enter the marketer name'); return; }
    if (form.fulfilmentMethod === 'delivery' && !form.deliveryAddress.trim()) { toast('Enter the delivery address'); return; }
    if (mode === 'later' && !voucher) { toast('Choose the employee who is vouching for this customer'); return; }
    for (const r of rows) {
      const amount = Number(r.amount);
      if (!Number.isInteger(amount) || amount < 1) { toast('Enter each payment as a whole-cedi amount'); return; }
      if (r.method !== 'cash' && !r.reference.trim() && !r.proofUrl) { toast('Enter the transaction ID or upload a screenshot of the payment'); return; }
    }
    if (paidNow > baseTotal) { toast('The payments add up to more than the order total'); return; }
    if (mode === 'now' && paidNow < minimum) { toast(`At least ${money(minimum)} (70%) must be paid now`); return; }
    setBusy(true);
    try {
      const payments = rows.map((r) => ({ requestKey: r.key, method: r.method, amountPesewas: Math.round(Number(r.amount) * 100), externalReference: r.reference.trim() || undefined, proofUrl: r.proofUrl || undefined, occurredAt: new Date().toISOString() }));
      const r = await api.createOrder<{ id: string; paymentError?: string }>({ ...body(), payLater: mode === 'later' || undefined, voucherEmail: mode === 'later' ? voucher : undefined, payments: payments.length ? payments : undefined });
      if (isQueued(r)) { onQueued(); return; }
      if (r.paymentError) toast(`Order created, but the payment was not recorded: ${r.paymentError}`);
      onCreated(r.id);
    } catch (err) { toast(errorText(err)); } finally { setBusy(false); }
  }

  const summary = (l: Line) => {
    const kind = KINDS.find((k) => k.kind === l.kind)!.label;
    const material = rules.find((r) => r.code === l.serviceCode)?.name;
    if (priced(l.kind)) return { title: material || kind, sub: [l.width && l.height ? `${l.width} × ${l.height} ${l.unit}` : '', `qty ${l.quantity}`].filter(Boolean).join(' · ') };
    if (l.kind === 'dtf') return { title: `DTF ${l.dtfSize || ''}`.trim(), sub: `qty ${l.quantity}` };
    if (l.kind === 'pullup') return { title: 'Pull-up banner', sub: [l.pullupSize && `${l.pullupSize} cm`, `qty ${l.quantity}`].filter(Boolean).join(' · ') };
    if (l.kind === 'secretarial') return { title: secretarial.data?.services.find((s) => s.code === l.secretarialCode)?.name || kind, sub: `qty ${l.quantity}` };
    if (l.kind === 'product') return { title: products.find((p) => p.id === l.productId)?.name || 'Shop product', sub: `qty ${l.quantity}` };
    return { title: l.name || kind, sub: `qty ${l.quantity}` };
  };
  const addLine = (kind: Kind) => {
    const next = { ...blank(), kind, serviceCode: kind === 'lamination' ? LAMINATION : kind === 'cutting' ? CUTTING : '', finishing: kind === 'print_cut' ? { ...noFinishing, cutting: true, cuttingMethod: 'machine' as const } : noFinishing };
    setLines((ls) => [...ls, next]);
    setActiveKey(next.key);
  };
  const removeLine = (k: string) => { setLines((ls) => ls.filter((x) => x.key !== k)); if (activeKey === k) setActiveKey(''); };

  return (
    <form ref={formRef} className="ord ord-counter" onSubmit={create}>
      <div className="ord-head">
        <div><h2>New order</h2><p>Pick what the customer wants, then fill in the details.</p></div>
        <button type="button" className="button ghost" onClick={onCancel}>Cancel</button>
      </div>
      <fieldset disabled={busy} className="ord-cols">
        <div className="ord-main">
          {lines.length === 0 ? (
            <section className="ord-card">
              <h3>What does the customer want?</h3>
              <div className="ord-tiles">
                {KINDS.map((k) => <button key={k.kind} type="button" className="ord-tile" onClick={() => addLine(k.kind)}><strong>{k.label}</strong><span>{k.hint}</span></button>)}
              </div>
            </section>
          ) : (
            <div className="ord-types" aria-label="Add another item">
              <span className="ord-types-label">Add</span>
              {KINDS.map((k) => <button key={k.kind} type="button" title={k.hint} onClick={() => addLine(k.kind)}>+ {k.label}</button>)}
            </div>
          )}
          {lines.some((x) => x.key === activeKey) && (
        <section className="ord-card">
          <h3>{KINDS.find((k) => k.kind === (lines.find((x) => x.key === activeKey)?.kind))?.label || 'Item'}</h3>
          {lines.filter((x) => x.key === activeKey).map((l) => {
            const i = lines.findIndex((x) => x.key === l.key);
            const materials = materialsFor(l.kind);
            const locked = lockedSizes(rules, l.serviceCode);
            const offered = offeredFinishing(finishingRows, l.serviceCode).filter((row) => (l.kind === 'print_cut' ? true : row.code !== 'cutting'));
            const kindInfo = KINDS.find((k) => k.kind === l.kind)!;
            return (
              <article className="ord-line" key={l.key}>
                <div className="ord-line-head">
                  <strong>Item {i + 1}</strong>
                  <button type="button" className="button ghost" disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} aria-label={`Remove item ${i + 1}`}><Trash2 size={16} />Remove</button>
                </div>
                
                {(l.kind === 'print' || l.kind === 'print_cut') && (
                  <label>Material
                    <select required value={l.serviceCode} onChange={(e) => { const s = lockedSizes(rules, e.target.value)?.[0]; update(l.key, { serviceCode: e.target.value, finishing: l.kind === 'print_cut' ? { ...noFinishing, cutting: true, cuttingMethod: 'machine' } : noFinishing, ...(s ? { width: String(s.width), height: String(s.height), unit: s.unit } : locked ? { width: '', height: '' } : {}) }); }}>
                      <option value="">Choose material</option>
                      {materials.map((r) => <option key={r.id} value={r.code}>{r.name}</option>)}
                    </select>
                  </label>
                )}

                {priced(l.kind) && (locked ? (
                  <label>Size
                    <select required value={sizeKey(rules, l)} onChange={(e) => { const s = locked[Number(e.target.value)]; if (s) update(l.key, { width: String(s.width), height: String(s.height), unit: s.unit }); }}>
                      <option value="">Choose size</option>
                      {locked.map((s, idx) => <option key={s.label} value={idx}>{s.label} · {s.width} × {s.height} {s.unit}</option>)}
                    </select>
                    <small>This material comes in set sizes only.</small>
                  </label>
                ) : (
                  <div className="ord-size">
                    <label>Width<input required type="number" min="0.1" max="10000" step="any" value={l.width} onChange={(e) => update(l.key, { width: e.target.value })} /></label>
                    <label>Height<input required type="number" min="0.1" max="10000" step="any" value={l.height} onChange={(e) => update(l.key, { height: e.target.value })} /></label>
                    <label>Unit
                      <select value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value as Unit })}>
                        <option value="ft">Feet</option><option value="in">Inches</option><option value="m">Metres</option><option value="cm">Centimetres</option><option value="mm">Millimetres</option>
                      </select>
                    </label>
                  </div>
                ))}
                {priced(l.kind) && !locked && (() => {
                  const c = rollChoices(rules, l);
                  if (!c || c.options.length < 1) return null;
                  const auto = c.auto.feet === c.chosen.feet;
                  return (
                    <label>Roll to use
                      <select value={auto ? '' : String(c.chosen.feet)} onChange={(e) => update(l.key, { rollFeet: e.target.value })}>
                        {c.options.map((r) => r.feet === c.auto.feet
                          ? <option key={r.feet} value="">Automatic: {r.feet} ft roll ({r.inches} in)</option>
                          : <option key={r.feet} value={String(r.feet)}>{r.feet} ft roll ({r.inches} in)</option>)}
                      </select>
                      <small>{c.chosen.billAnyWidth ? `Priced on the real width of the roll used (${c.chosen.inches} in).` : 'Priced on the size entered.'}</small>
                    </label>
                  );
                })()}

                {l.kind === 'dtf' && (
                  <label>Size
                    <select required value={l.dtfSize} onChange={(e) => update(l.key, { dtfSize: e.target.value })}>
                      <option value="">Choose size</option>
                      {dtf.filter((d) => d.active).map((d) => <option key={d.size} value={d.size}>{d.label} · {money(d.pricePesewas)} each</option>)}
                    </select>
                  </label>
                )}
                {l.kind === 'pullup' && <PullUpFields prices={pullups} material={l.pullupMaterial} level={l.pullupLevel} size={l.pullupSize} onChange={(next) => update(l.key, next)} />}
                {l.kind === 'product' && (
                  <label>Product
                    <select required value={l.productId} onChange={(e) => update(l.key, { productId: e.target.value })}>
                      <option value="">Choose product</option>
                      {products.filter((p) => p.status === 'Active').map((p) => <option value={p.id} key={p.id} disabled={!p.stock}>{p.name} · {money(Math.round(p.price * 100))} · {p.stock} available</option>)}
                    </select>
                  </label>
                )}
                {l.kind === 'secretarial' && <SecretarialFields data={secretarial.data} code={l.secretarialCode} quantity={l.quantity} description={l.description} canChangePower={canChangePower} onChange={(patch) => update(l.key, patch)} onReload={secretarial.reload} />}
                {handPriced(l.kind) && (
                  <div style={{ display: 'grid', gap: 12 }}>
                    <label>Job name<input required minLength={2} value={l.name} onChange={(e) => update(l.key, { name: e.target.value })} /></label>
                    <div className="ord-grid">
                      <label>Agreed price for one <small>(GH₵) leave blank to quote later</small><input type="number" min="0.01" step="0.01" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} /></label>
                      <label>Details<textarea value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} placeholder="Size, material, colours and other instructions" /></label>
                    </div>
                  </div>
                )}

                <div className="ord-grid">
                  <label style={{ maxWidth: 200 }}>Quantity<input required type="number" min="1" max="100000" step="1" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} /></label>
                </div>

                {(l.kind === 'print' || l.kind === 'print_cut') && l.serviceCode && (
                  <>
                    <div className="ord-choice" role="group" aria-label="Artwork">
                      <button type="button" className={!l.needsDesign ? 'on' : ''} onClick={() => update(l.key, { needsDesign: false })}>Customer brings artwork</button>
                      <button type="button" className={l.needsDesign ? 'on' : ''} onClick={() => update(l.key, { needsDesign: true, artworkUrl: '', artworkName: '' })}>We design it</button>
                    </div>
                    {l.needsDesign && <div className="ord-grid"><label>Agreed design fee (GH₵)<input required type="number" min="100" step="0.01" value={l.designFee} onChange={(e) => update(l.key, { designFee: e.target.value })} /></label></div>}
                    <FinishingFields staff offered={offered} pick={l.finishing} onChange={(finishing) => update(l.key, { finishing })} />
                  </>
                )}

                {!['product', 'lamination', 'cutting'].includes(l.kind) && !(l.needsDesign && (l.kind === 'print' || l.kind === 'print_cut')) && !(l.kind === 'pullup' && l.pullupLevel === 'complete') && (
                  <FileDrop label="Artwork (optional)" hint="PDF, image, AI, EPS, PSD, CDR or ZIP, up to 50 MB" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.tif,.tiff,.svg,.ai,.eps,.psd,.cdr,.zip" uploading={uploading} value={l.artworkUrl ? { url: l.artworkUrl, name: l.artworkName } : null}
                    onFile={(file) => upload(file, (url, name) => update(l.key, { artworkUrl: url, artworkName: name }))} onClear={() => update(l.key, { artworkUrl: '', artworkName: '' })} />
                )}
              </article>
            );
          })}
        </section>
          )}
        </div>

        <aside className="ord-side">
          <section className="ord-card">
            <h3>Order</h3>
            {lines.length === 0 && <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>No items yet. Pick one on the left.</p>}
            <div className="ord-rows">
              {lines.map((l, i) => { const s = summary(l); const price = validEstimate ? estimate!.lines[i]?.totalPesewas : undefined; return (
                <div key={l.key} className={'ord-row' + (l.key === activeKey ? ' on' : '')}>
                  <button type="button" className="ord-row-main" onClick={() => setActiveKey(l.key)}><strong>{s.title}</strong><small>{s.sub}</small></button>
                  <span className="ord-row-price">{price !== undefined ? money(price) : lineReady(l) ? '…' : 'incomplete'}</span>
                  <button type="button" className="ord-row-x" aria-label="Remove item" onClick={() => removeLine(l.key)}><Trash2 size={14} /></button>
                </div>
              ); })}
            </div>
          </section>
        <section className="ord-card">
          <h3>Customer</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            <CustomerLookup onPick={(c) => setForm((f) => ({ ...f, customerName: c.name || f.customerName, customerPhone: c.phones[0] || '', customerEmail: c.email || '' }))} />
            <div className="ord-grid">
              <label>Name<input required minLength={2} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></label>
              <label>Phone<input type="tel" required={!form.customerEmail} value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} /></label>
              <label>Email <small>optional</small><input type="email" value={form.customerEmail} onChange={(e) => setForm({ ...form, customerEmail: e.target.value })} /></label>
            </div>
            <div className="ord-grid">
              <label>Customer type
                <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                  <option value="walk_in">Walk-in</option><option value="salesperson">Marketer</option><option value="affiliate">Affiliate (other printing press)</option>
                </select>
              </label>
              {form.source === 'salesperson' && <label>Marketer name<input required value={form.salesperson} onChange={(e) => setForm({ ...form, salesperson: e.target.value })} /></label>}
              <label>Needed by <small>optional</small><input type="date" value={form.requestedDate} onChange={(e) => setForm({ ...form, requestedDate: e.target.value })} /></label>
            </div>
          </div>
        </section>
        <section className="ord-card">
          <h3>Pickup or delivery</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="ord-choice">
              {(['pickup', 'delivery'] as const).map((m) => <button type="button" key={m} className={form.fulfilmentMethod === m ? 'on' : ''} onClick={() => setForm({ ...form, fulfilmentMethod: m })}>{m === 'pickup' ? 'Pickup' : 'Delivery'}</button>)}
            </div>
            {form.fulfilmentMethod === 'delivery' && (
              <div className="ord-grid">
                <label>Delivery address<input required value={form.deliveryAddress} onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })} /></label>
                <label>Landmark <small>optional</small><input value={form.deliveryLandmark} onChange={(e) => setForm({ ...form, deliveryLandmark: e.target.value })} /></label>
              </div>
            )}
            <label>Notes <small>optional</small><textarea value={form.customerNote} onChange={(e) => setForm({ ...form, customerNote: e.target.value })} /></label>
          </div>
        </section>
        <section className="ord-card">
          <h3>Payment</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="ord-pay-method" data-field>
              <input className="ord-proxy" tabIndex={-1} aria-hidden required data-msg="Choose how the customer is paying" value={mode} onChange={() => {}} />
              <div className="ord-choice">
                <button type="button" className={mode === 'now' ? 'on' : ''} onClick={() => chooseMode('now')}>Paying now</button>
                <button type="button" className={mode === 'later' ? 'on' : ''} onClick={() => chooseMode('later')}>Pay later</button>
              </div>
            </div>
            {mode === 'later' && (
              <>
                <label>Employee vouching for this customer
                  <select required value={voucher} onChange={(e) => setVoucher(e.target.value)}>
                    <option value="">Choose an employee</option>
                    {staff.map((u) => <option key={u.email} value={u.email}>{u.name || u.email}</option>)}
                  </select>
                </label>
                <p className="ord-hint">The vouching employee answers for the balance if the customer does not pay. Work can start now, but nothing is delivered until the order is paid in full.</p>
              </>
            )}
            {mode === 'now' && <p className="ord-hint">At least {money(minimum)} (70%) is paid now. The rest can be paid when the order is done. The customer can split it across several methods.</p>}
            {mode && rows.map((r, i) => (
              <div key={r.key} className="ord-pay-row" style={{ display: 'grid', gap: 10, padding: 12, border: '1px solid var(--color-line)', borderRadius: 12 }}>
                <div className="ord-choice">
                  {METHODS.map(([m, label]) => <button type="button" key={m} className={r.method === m ? 'on' : ''} onClick={() => setRow(r.key, { method: m })}>{label}</button>)}
                </div>
                <div className="ord-grid">
                  <label>Amount (GH₵)<input required type="number" min="1" step="1" inputMode="numeric" value={r.amount} onChange={(e) => setRow(r.key, { amount: e.target.value })} /></label>
                  {r.method !== 'cash' && <label>Transaction ID<input required={!r.proofUrl} data-msg="Enter the transaction ID or upload a screenshot" placeholder="Or upload a screenshot below" value={r.reference} maxLength={150} onChange={(e) => setRow(r.key, { reference: e.target.value })} /></label>}
                </div>
                {r.method !== 'cash' && (
                  <FileDrop label="Screenshot of the payment" hint="Image or PDF" accept="image/*,.pdf" maxMB={10} uploading={uploading} value={r.proofUrl ? { url: r.proofUrl, name: r.proofName } : null}
                    onFile={(file) => upload(file, (url, name) => setRow(r.key, { proofUrl: url, proofName: name }))} onClear={() => setRow(r.key, { proofUrl: '', proofName: '' })} />
                )}
                {(rows.length > 1 || mode === 'later') && <div className="btn-row"><button type="button" className="button" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}><Trash2 size={14} />Remove payment {i + 1}</button></div>}
              </div>
            ))}
            {mode && rows.length < 4 && baseTotal > 0 && (mode === 'later' || balance > 0) && (
              <div className="btn-row"><button type="button" className="button" onClick={() => setRows((list) => [...list, newRow(mode === 'now' ? balance : 0)])}><Plus size={14} />{rows.length ? 'Add another payment method' : 'Take a deposit now'}</button></div>
            )}
            {mode && baseTotal > 0 && (
              <p className="ord-hint">Paid now {money(paidNow)} · Balance after this order {money(Math.max(0, baseTotal - paidNow))}{momoSolo ? ` · Customer pays ${money(total)} with the mobile money fee` : ''}</p>
            )}
          </div>
        </section>
          <div className="ord-total">
            <div>
              <span>{validEstimate ? 'Order total' : local.error || 'Add and complete an item to see the price'}</span>
              <strong>{validEstimate ? money(total) : '-'}</strong>
                            {validEstimate && estimate!.requiresReview && <span>Provisional: custom pricing needs confirming before payment.</span>}
            </div>
            <div className="btn-row"><button className="button primary" type="submit" disabled={busy || uploading}>{busy ? 'Saving…' : 'Create order'}</button></div>
          </div>
        </aside>
      </fieldset>
    </form>
  );
}
