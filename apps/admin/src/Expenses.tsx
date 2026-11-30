import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, FileText, History, Paperclip, Pencil, Plus, Receipt, Upload, Wallet, X } from 'lucide-react';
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
const shortDate = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const isLink = (url: string) => /^https?:\/\//i.test(url);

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
  const [uploading, setUploading] = useState(false);
  const [history, setHistory] = useState<{ expense: Expense; revisions: Revision[] } | null>(null);
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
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
  const closeDrawer = () => { setOpen(false); setEditing(null); };

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    try { const r = await api.uploadArtwork(file); setForm((f) => ({ ...f, receiptUrl: r.url, receiptName: file.name })); } catch (e) { setError(errorText(e)); } finally { setUploading(false); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const body = { expenseDate: form.expenseDate, category: form.category, amountPesewas: Math.round(Number(form.amount) * 100), paidTo: form.paidTo, method: form.method, reference: form.reference, description: form.description, receiptUrl: form.receiptUrl };
    try {
      if (editing) { await api.updateExpense(editing.id, { ...body, reason }); notify('Expense updated. The old values are kept in its history'); }
      else { await api.createExpense(body); notify('Expense recorded'); }
      closeDrawer(); await load();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  async function confirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voiding) return;
    setBusy(true);
    try { await api.voidExpense(voiding.id, { reason: voidReason.trim() }); notify('Expense voided. It stays on record'); setVoiding(null); setVoidReason(''); await load(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  async function showHistory(e: Expense) {
    try { setHistory({ expense: e, revisions: await api.expenseHistory<Revision[]>(e.id) }); } catch (err) { setError(errorText(err)); }
  }

  const spent = summary?.totalPesewas ?? 0;
  const peak = Math.max(...(summary?.byCategory.map((c) => c.totalPesewas) ?? [1]), 1);
  const shown = rows.filter((r) => r.status === 'recorded');
  const shownTotal = shown.reduce((sum, r) => sum + r.amountPesewas, 0);
  const collected = summary ? summary.collectedPesewas - summary.refundedPesewas : 0;

  return (
    <div className="expenses view-enter">
      {error && <div className="alert" role="alert">{error}</div>}

      <header className="expense-head">
        <div className="expense-filters">
          <div className="pills" role="group" aria-label="Period">{(Object.keys(PERIODS) as Period[]).map((p) => <button key={p} className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>{PERIODS[p]}</button>)}</div>
          {period === 'custom' && (
            <div className="expense-range">
              <input type="date" aria-label="From" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <span className="muted">to</span>
              <input type="date" aria-label="To" value={custom.to} min={custom.from} max={today()} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </div>
          )}
          <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {meta.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <button className="button primary" onClick={startAdd}><Plus />Add expense</button>
      </header>

      {summary && (
        <section className="expense-summary" aria-label="Summary">
          <article className="surface expense-card">
            <span className="expense-card-label"><Wallet />Spent</span>
            <strong>{money(summary.totalPesewas)}</strong>
            <small>{summary.count} {summary.count === 1 ? 'expense' : 'expenses'} · {shortDate(from)} to {shortDate(to)}</small>
          </article>
          <article className="surface expense-card">
            <span className="expense-card-label"><Receipt />Collected from customers</span>
            <strong>{money(collected)}</strong>
            <small>After {money(summary.refundedPesewas)} refunded</small>
          </article>
          <article className={'surface expense-card' + (summary.netPesewas < 0 ? ' bad' : '')}>
            <span className="expense-card-label"><CalendarDays />Left after expenses</span>
            <strong>{money(summary.netPesewas)}</strong>
            <small>Before staff pay and stock purchases</small>
          </article>
        </section>
      )}

      {summary && summary.byCategory.length > 0 && (
        <section className="surface expense-breakdown">
          <div className="expense-section-head"><h3>Where the money went</h3>{category && <button className="link-button" onClick={() => setCategory('')}>Show all categories</button>}</div>
          <ul>
            {summary.byCategory.map((c) => (
              <li key={c.category}>
                <button type="button" className={category === c.category ? 'active' : ''} aria-pressed={category === c.category} onClick={() => setCategory(category === c.category ? '' : c.category)}>
                  <span className="expense-cat-name">{c.category}<small>{c.count} {c.count === 1 ? 'entry' : 'entries'}</small></span>
                  <span className="expense-track"><i style={{ width: `${Math.max((c.totalPesewas / peak) * 100, 1.5)}%` }} /></span>
                  <span className="expense-cat-total"><b>{money(c.totalPesewas)}</b><small>{spent ? Math.round((c.totalPesewas / spent) * 100) : 0}%</small></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="surface expense-table-card">
        <div className="expense-section-head">
          <h3>{category ? `${category} expenses` : 'All expenses'}</h3>
          <span className="muted">{shown.length} {shown.length === 1 ? 'entry' : 'entries'} · {money(shownTotal)}</span>
        </div>
        {loading ? <p className="muted expense-pad" role="status">Loading expenses…</p> : rows.length ? (
          <div className="expense-scroll">
            <table className="expense-table">
              <thead>
                <tr><th>Date</th><th>Category</th><th>Details</th><th>Payment</th><th className="num">Amount</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className={e.status === 'voided' ? 'voided' : ''}>
                    <td data-label="Date" className="expense-date">{shortDate(e.expenseDate)}</td>
                    <td data-label="Category"><span className="chip">{e.category}</span></td>
                    <td data-label="Details" className="expense-details">
                      <strong>{e.description || e.category}</strong>
                      <small>{[e.paidTo && `Paid to ${e.paidTo}`, `Recorded by ${e.recordedBy}`].filter(Boolean).join(' · ')}</small>
                      {e.status === 'voided' && <small className="bad-text">Voided: {e.voidReason} ({e.voidedBy})</small>}
                    </td>
                    <td data-label="Payment">{methodLabel[e.method] ?? e.method}{e.reference ? <small>{e.reference}</small> : null}</td>
                    <td data-label="Amount" className="num expense-amount">{money(e.amountPesewas)}{e.status === 'voided' && <span className="chip void-chip">Voided</span>}</td>
                    <td className="expense-actions">
                      <span className="row-actions">
                        {isLink(e.receiptUrl) && <a href={e.receiptUrl} target="_blank" rel="noreferrer" aria-label="Open receipt" title="Open receipt"><FileText /></a>}
                        {e.version > 1 && <button onClick={() => showHistory(e)} aria-label="Edit history" title="Edit history"><History /></button>}
                        {e.status === 'recorded' && <button onClick={() => startEdit(e)} aria-label="Edit expense" title="Edit"><Pencil /></button>}
                        {e.status === 'recorded' && <button className="danger" onClick={() => { setVoiding(e); setVoidReason(''); }} aria-label="Void expense" title="Void"><X /></button>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>Total of recorded expenses shown</td><td className="num">{money(shownTotal)}</td><td /></tr></tfoot>
            </table>
          </div>
        ) : <Empty icon={<Receipt />} title="No expenses in this period" copy="Record bills, repairs, transport and everything else that is not stock, so you see what is really left." />}
      </section>

      {open && createPortal(
        <div className="drawer-backdrop" onClick={closeDrawer}>
          <form className="drawer" role="dialog" aria-modal="true" aria-label={editing ? 'Edit expense' : 'Record an expense'} onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <header className="drawer-head">
              <div><h3>{editing ? 'Edit expense' : 'Record an expense'}</h3><small>{editing ? 'The old values stay in its history.' : 'Money the business spent that is not stock.'}</small></div>
              <button type="button" className="icon-close" onClick={closeDrawer} aria-label="Close"><X /></button>
            </header>
            <div className="drawer-body">
              <label className="amount-field"><span>Amount</span>
                <span className="amount-input"><b>GH₵</b><input required autoFocus type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></span>
              </label>
              <div className="form-grid two">
                <label>Date<input required type="date" max={today()} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></label>
                <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{meta.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              </div>
              <label><span>What it was for{form.category === 'Other' ? '' : <em> · optional</em>}</span><input required={form.category === 'Other'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="For example, generator fuel for the week" /></label>
              <div className="form-grid two">
                <label>Paid to<input value={form.paidTo} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} placeholder="ECG, plumber, driver" /></label>
                <label>How it was paid<select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{meta.methods.map((m) => <option key={m} value={m}>{methodLabel[m] ?? m}</option>)}</select></label>
              </div>
              <label><span>Reference<em> · optional</em></span><input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Receipt or transaction number" /></label>

              <div className="receipt-field">
                <span>Receipt<em> · optional</em></span>
                <input ref={fileInput} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => upload(e.target.files?.[0])} />
                {form.receiptUrl ? (
                  <div className="receipt-attached">
                    <Paperclip />
                    {isLink(form.receiptUrl) ? <a href={form.receiptUrl} target="_blank" rel="noreferrer">{form.receiptName}</a> : <span>{form.receiptName}</span>}
                    <button type="button" onClick={() => fileInput.current?.click()}>Replace</button>
                  </div>
                ) : (
                  <button type="button" className="receipt-drop" onClick={() => fileInput.current?.click()} disabled={uploading}>
                    <Upload />{uploading ? 'Uploading…' : 'Attach a photo or PDF of the receipt'}
                    <small>PNG, JPG, WEBP or PDF</small>
                  </button>
                )}
              </div>

              {editing && <label>Why are you changing it?<input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Kept with the old values" /></label>}
            </div>
            <footer className="drawer-foot">
              <button type="button" className="button ghost" onClick={closeDrawer}>Cancel</button>
              <button className="button primary" disabled={busy || uploading || (Boolean(editing) && reason.trim().length < 3)} type="submit">{busy ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}</button>
            </footer>
          </form>
        </div>,
        document.body,
      )}

      {voiding && createPortal(
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Void expense" onClick={() => setVoiding(null)}>
          <form className="modal surface expense-modal" onClick={(e) => e.stopPropagation()} onSubmit={confirmVoid}>
            <h3>Void this expense?</h3>
            <p className="muted">{money(voiding.amountPesewas)} · {voiding.category}{voiding.description ? ` · ${voiding.description}` : ''}. It stays on record, marked voided, and no longer counts toward your total.</p>
            <label>Reason<input required autoFocus minLength={3} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="For example, entered twice" /></label>
            <div className="action-row"><button type="button" className="button ghost" onClick={() => setVoiding(null)}>Keep it</button><button className="button primary" disabled={busy || voidReason.trim().length < 3} type="submit">{busy ? 'Voiding…' : 'Void expense'}</button></div>
          </form>
        </div>,
        document.body,
      )}

      {history && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit history" onClick={() => setHistory(null)}>
          <div className="modal surface expense-modal" onClick={(e) => e.stopPropagation()}>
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
