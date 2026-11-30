import React, { useEffect, useState } from 'react';
import { History, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { api } from './api';
import { Empty, money, when } from './main';

type Expense = {
  id: string; expenseDate: string; category: string; description: string; amountPesewas: number; paidTo: string; method: string;
  reference: string; receiptUrl: string; recordedBy: string; status: 'recorded' | 'voided'; voidReason: string; voidedBy: string; version: number;
};
type Summary = { totalPesewas: number; count: number; byCategory: { category: string; totalPesewas: number; count: number }[]; collectedPesewas: number; refundedPesewas: number; netPesewas: number };
type Revision = { id: string; version: number; snapshot: Record<string, string | number>; changedBy: string; reason: string; createdAt: string };
type Meta = { categories: string[]; methods: string[] };

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');
const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = () => iso(new Date());
const methodLabel: Record<string, string> = { cash: 'Cash', momo: 'Mobile money', bank_transfer: 'Bank transfer', cheque: 'Cheque', card: 'Card' };
const cedis = (pesewas: number) => (pesewas / 100).toFixed(2);

const PERIODS = {
  month: 'This month', last: 'Last month', year: 'This year', custom: 'Custom',
} as const;
type Period = keyof typeof PERIODS;

function rangeFor(period: Period, custom: { from: string; to: string }) {
  const now = new Date();
  if (period === 'month') return { from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), to: today() };
  if (period === 'last') return { from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))), to: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))) };
  if (period === 'year') return { from: `${now.getUTCFullYear()}-01-01`, to: today() };
  return custom;
}

const emptyForm = (category: string) => ({ expenseDate: today(), category, amount: '', paidTo: '', method: 'cash', reference: '', description: '', receiptUrl: '', receiptName: '' });

export default function Expenses({ notify }: { notify: (text: string) => void }) {
  const [meta, setMeta] = useState<Meta>({ categories: [], methods: [] });
  const [period, setPeriod] = useState<Period>('month');
  const [custom, setCustom] = useState({ from: today(), to: today() });
  const [category, setCategory] = useState('');
  const [rows, setRows] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm('Electricity'));
  const [editing, setEditing] = useState<Expense | null>(null);
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ expense: Expense; revisions: Revision[] } | null>(null);
  const { from, to } = rangeFor(period, custom);

  useEffect(() => { api.expenseMeta<Meta>().then((m) => { setMeta(m); setForm((f) => emptyForm(m.categories[0] ?? f.category)); }).catch((e) => setError(errorText(e))); }, []);

  async function load() {
    if (!from || !to || from > to) return;
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([api.expenses<Expense[]>(from, to, category), api.expenseSummary<Summary>(from, to)]);
      setRows(list); setSummary(sum); setError('');
    } catch (e) { setError(errorText(e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [from, to, category]); // eslint-disable-line react-hooks/exhaustive-deps

  function startAdd() { setEditing(null); setReason(''); setForm(emptyForm(meta.categories[0] ?? 'Other')); setOpen(true); }
  function startEdit(e: Expense) {
    setEditing(e); setReason(''); setOpen(true);
    setForm({ expenseDate: e.expenseDate, category: e.category, amount: cedis(e.amountPesewas), paidTo: e.paidTo, method: e.method, reference: e.reference, description: e.description, receiptUrl: e.receiptUrl, receiptName: e.receiptUrl ? 'Receipt attached' : '' });
  }

  async function upload(file?: File) {
    if (!file) return;
    try { const r = await api.uploadArtwork(file); setForm((f) => ({ ...f, receiptUrl: r.url, receiptName: file.name })); } catch (e) { setError(errorText(e)); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const body = { expenseDate: form.expenseDate, category: form.category, amountPesewas: Math.round(Number(form.amount) * 100), paidTo: form.paidTo, method: form.method, reference: form.reference, description: form.description, receiptUrl: form.receiptUrl };
    try {
      if (editing) { await api.updateExpense(editing.id, { ...body, reason }); notify('Expense updated. The old values are kept in its history'); }
      else { await api.createExpense(body); notify('Expense recorded'); }
      setOpen(false); setEditing(null); await load();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  async function voidRow(e: Expense) {
    const why = window.prompt(`Why is this ${money(e.amountPesewas)} ${e.category.toLowerCase()} expense being voided?`);
    if (!why || why.trim().length < 3) return;
    try { await api.voidExpense(e.id, { reason: why.trim() }); notify('Expense voided. It stays on record'); await load(); } catch (err) { setError(errorText(err)); }
  }

  async function showHistory(e: Expense) {
    try { setHistory({ expense: e, revisions: await api.expenseHistory<Revision[]>(e.id) }); } catch (err) { setError(errorText(err)); }
  }

  const peak = Math.max(...(summary?.byCategory.map((c) => c.totalPesewas) ?? [1]), 1);

  return (
    <div className="expenses view-enter">
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="toolbar">
        <div className="pills">{(Object.keys(PERIODS) as Period[]).map((p) => <button key={p} className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>{PERIODS[p]}</button>)}</div>
        <button className="button primary" onClick={() => (open && !editing ? setOpen(false) : startAdd())}><Plus />{open && !editing ? 'Close' : 'Add expense'}</button>
      </div>
      {period === 'custom' && (
        <div className="form-grid three expense-range"><label>From<input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label><label>To<input type="date" value={custom.to} min={custom.from} max={today()} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label></div>
      )}

      {summary && (
        <section className="expense-summary">
          <div className="expense-cards">
            <div className="surface expense-card"><span className="muted">Spent</span><strong>{money(summary.totalPesewas)}</strong><small>{summary.count} {summary.count === 1 ? 'expense' : 'expenses'}</small></div>
            <div className="surface expense-card"><span className="muted">Collected from customers</span><strong>{money(summary.collectedPesewas - summary.refundedPesewas)}</strong><small>after {money(summary.refundedPesewas)} refunded</small></div>
            <div className={'surface expense-card' + (summary.netPesewas < 0 ? ' bad' : '')}><span className="muted">Left after expenses</span><strong>{money(summary.netPesewas)}</strong><small>Before staff pay and stock purchases</small></div>
          </div>
          {summary.byCategory.length > 0 && (
            <div className="surface expense-bars">
              <h3>Where the money went</h3>
              {summary.byCategory.map((c) => (
                <button type="button" key={c.category} className={'expense-bar' + (category === c.category ? ' active' : '')} onClick={() => setCategory(category === c.category ? '' : c.category)}>
                  <span>{c.category}</span><i style={{ width: `${(c.totalPesewas / peak) * 100}%` }} /><b>{money(c.totalPesewas)}</b>
                </button>
              ))}
              {category && <small className="muted">Showing {category} only. Press it again to see everything.</small>}
            </div>
          )}
        </section>
      )}

      {open && (
        <form className="surface counter-section expense-form" onSubmit={save}>
          <h3>{editing ? 'Edit expense' : 'Record an expense'}</h3>
          <div className="form-grid three">
            <label>Date<input required type="date" max={today()} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></label>
            <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{meta.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>Amount (GH₵)<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
            <label>Paid to<input value={form.paidTo} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} placeholder="ECG, plumber, driver" /></label>
            <label>How it was paid<select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{meta.methods.map((m) => <option key={m} value={m}>{methodLabel[m] ?? m}</option>)}</select></label>
            <label>Reference<input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Receipt or transaction number" /></label>
          </div>
          <label>What it was for{form.category === 'Other' ? '' : ' · optional'}<input required={form.category === 'Other'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label>Receipt · optional<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => upload(e.target.files?.[0])} />{/^https?:\/\//i.test(form.receiptUrl) && <a href={form.receiptUrl} target="_blank" rel="noreferrer">{form.receiptName}</a>}</label>
          {editing && <label>Why are you changing it?<input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The old values are kept with this reason" /></label>}
          <div className="action-row"><button className="button primary" disabled={busy || (Boolean(editing) && reason.trim().length < 3)} type="submit">{busy ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}</button><button type="button" className="button ghost" onClick={() => { setOpen(false); setEditing(null); }}>Cancel</button></div>
        </form>
      )}

      {loading ? <p className="muted" role="status">Loading expenses…</p> : rows.length ? (
        <div className="grid-table expenses-grid">
          <div className="grid-row grid-head"><span>Date</span><span>Category</span><span>Details</span><span>Paid</span><span className="num">Amount</span><span /></div>
          {rows.map((e) => (
            <div className={'grid-row' + (e.status === 'voided' ? ' voided' : '')} key={e.id}>
              <span>{e.expenseDate}</span>
              <strong>{e.category}</strong>
              <span className="expense-details">{e.description || '—'}{e.paidTo ? <small>{e.paidTo}</small> : null}{e.status === 'voided' ? <small className="bad-text">Voided: {e.voidReason} ({e.voidedBy})</small> : <small>Recorded by {e.recordedBy}</small>}</span>
              <span>{methodLabel[e.method] ?? e.method}{e.reference ? <small>{e.reference}</small> : null}</span>
              <span className="num">{money(e.amountPesewas)}</span>
              <span className="row-actions">
                {/^https?:\/\//i.test(e.receiptUrl) && <a href={e.receiptUrl} target="_blank" rel="noreferrer" aria-label="Open receipt"><Receipt /></a>}
                {e.version > 1 && <button onClick={() => showHistory(e)} aria-label="Edit history" title="Edit history"><History /></button>}
                {e.status === 'recorded' && <button onClick={() => startEdit(e)} aria-label="Edit expense" title="Edit"><Pencil /></button>}
                {e.status === 'recorded' && <button className="danger" onClick={() => voidRow(e)} aria-label="Void expense" title="Void"><Trash2 /></button>}
              </span>
            </div>
          ))}
        </div>
      ) : <Empty icon={<Receipt />} title="No expenses in this period" copy="Record bills, repairs, transport and everything else that is not stock, so you see what is really left." />}

      {history && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit history" onClick={() => setHistory(null)}>
          <div className="modal surface" onClick={(e) => e.stopPropagation()}>
            <h3>History of this {history.expense.category.toLowerCase()} expense</h3>
            {history.revisions.map((r) => (
              <article key={r.id} className="expense-revision">
                <strong>Before version {r.version + 1}</strong>
                <small>{r.changedBy} · {when(r.createdAt)} · {r.reason}</small>
                <p>{String(r.snapshot.expenseDate)} · {String(r.snapshot.category)} · {money(Number(r.snapshot.amountPesewas))} · {String(r.snapshot.paidTo || 'no payee')}</p>
              </article>
            ))}
            <button className="button ghost" onClick={() => setHistory(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
