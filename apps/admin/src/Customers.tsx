import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, UserPlus, Users, X } from 'lucide-react';
import { api, isQueued } from './api';
import { updateCustomer } from './versionedActions';
import { listCommands, subjectSyncStatus } from './offline/queue';
import type { QueuedCommand } from './offline/queue';
import { SyncStatusBadge } from './offline/SyncStatusBadge';

type Customer = {
  id: string; email: string; name: string; company: string; phones: string[];
  orderCount: number; lifetimeValuePesewas: number; averageOrderPesewas: number;
  firstOrderAt: string | null; lastOrderAt: string | null; version?: number;
};
type CustomerDetail = Customer & {
  orders: { id: string; orderNumber: string; source: string; status: string; paymentStatus: string; totalPesewas: number; refundedPesewas: number; createdAt: string }[];
};

const money = (p: number) => 'GH₵ ' + (p / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (v: string | null) => (v ? new Intl.DateTimeFormat('en-GH', { dateStyle: 'medium' }).format(new Date(v)) : 'Never');

type AuditEntry = { id: string; action: string; actorEmail: string; createdAt: string; details: { before?: Record<string, string>; after?: Record<string, string>; [key: string]: unknown } };
const FIELD_LABEL: Record<string, string> = { name: 'Name', email: 'Email', phone: 'Phone', company: 'Company' };
const stamp = (v: string) => new Intl.DateTimeFormat('en-GH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));

type CustomerForm = { name: string; email: string; phone: string; company: string };

/**
 * One form for both create and edit. Editing never overwrites a field in
 * place: the server keeps the prior value and actor in the audit log,
 * rendered below as this customer's History.
 */
function CustomerModal({ customer, onClose, onSave }: { customer?: Customer; onClose: () => void; onSave: (data: CustomerForm) => Promise<void> }) {
  const [form, setForm] = useState<CustomerForm>({ name: customer?.name || '', email: customer?.email || '', phone: customer?.phones[0] || '', company: customer?.company || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof CustomerForm, value: string) => setForm({ ...form, [key]: value });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSave(form); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save customer'); setBusy(false); }
  }
  return (
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="product-modal" onSubmit={submit}>
        <header><div><span>CUSTOMERS</span><h2>{customer ? 'Edit customer' : 'Add customer'}</h2></div><button type="button" onClick={onClose} aria-label="Close editor"><X /></button></header>
        {error && <div className="alert" role="alert">{error}</div>}
        {customer && <div className="alert" style={{ background: 'var(--color-blue-soft)', color: 'var(--color-ink)', border: '1px solid var(--color-line)' }}>Saving keeps the old values. Nothing here gets overwritten, it becomes an entry in this customer's history below.</div>}
        <div className="modal-fields">
          <label>Name<input value={form.name} onChange={e => set('name', e.target.value)} required minLength={2} maxLength={120} autoFocus /></label>
          <div className="form-grid">
            <label>Email · optional<input type="email" value={form.email} onChange={e => set('email', e.target.value)} /></label>
            <label>Phone · optional<input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} /></label>
          </div>
          <label>Company · optional<input value={form.company} onChange={e => set('company', e.target.value)} maxLength={120} /></label>
        </div>
        <footer><button type="button" className="button ghost" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save customer'}</button></footer>
      </form>
    </div>
  );
}

const payload = (f: CustomerForm) => ({ name: f.name.trim(), email: f.email.trim() || undefined, phone: f.phone.trim() || undefined, company: f.company.trim() });

/**
 * Checkout stays guest-only; these profiles are derived from the orders
 * themselves, keyed on email, so repeat buyers are visible without anyone
 * having to create an account.
 */
export default function Customers({ notify, canCreate = true, canEdit = true }: { notify?: (text: string) => void; canCreate?: boolean; canEdit?: boolean }) {
  const [rows, setRows] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<CustomerDetail | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [commands, setCommands] = useState<QueuedCommand[]>([]);
  const [error, setError] = useState('');

  async function open(id: string) {
    const [detail, entries] = await Promise.all([api.customer<CustomerDetail>(id), api.activity<AuditEntry[]>('customer', id).catch(() => [])]);
    setSelected(detail); setHistory(entries);
  }

  async function load(q = search) {
    setLoading(true); setError('');
    try { setRows(await api.customers<Customer[]>(q)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load customers'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(''); }, []);
  useEffect(() => { listCommands().then(setCommands).catch(() => setCommands([])); }, [rows]);

  if (loading && !rows.length) return <div className="loading"><RefreshCw className="spin" /><strong>Loading customers</strong></div>;

  const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const short = (v: string | null) => (v ? new Intl.DateTimeFormat('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(v)) : 'Never');
  const open_ = selected ? selected.orders.filter(o => !['completed', 'cancelled'].includes(o.status)) : [];
  return (
    <div className="customers view-enter">
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="toolbar">
        <form className="search-box" onSubmit={e => { e.preventDefault(); load(); }}><Search size={14} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, email or phone" /></form>
        {canCreate && <button type="button" className="button primary" onClick={() => setAdding(true)}><UserPlus />Add customer</button>}
      </div>
      {rows.length ? (
        <div className="customers-layout">
          <div className="grid-table customers-grid">
            <div className="grid-row grid-head"><span>Customer</span><span>Last order</span><span className="num">Orders</span><span className="num">Lifetime spend</span></div>
            {rows.map(c => (
              <div key={c.id} className={'grid-row clickable' + (selected?.id === c.id ? ' selected' : '')} onClick={() => open(c.id)}>
                <div className="person"><strong>{c.name || c.email || c.phones[0]}</strong><small>{[c.phones[0], c.company].filter(Boolean).join(' · ') || c.email}</small><SyncStatusBadge status={subjectSyncStatus(commands, 'customerId', c.id)} /></div>
                <span>{when(c.lastOrderAt)}</span>
                <span className="num rate">{c.orderCount}{c.orderCount > 1 ? ' · repeat' : ''}</span>
                <span className="num">{money(c.lifetimeValuePesewas)}</span>
              </div>
            ))}
          </div>
          {selected && <aside className="side-panel customer-panel">
            <div className="customer-head"><span className="avatar lg">{initials(selected.name || selected.email || '?')}</span><div><strong>{selected.name || selected.email}</strong><span>Customer since {short(selected.firstOrderAt)}</span></div>{canEdit && <button className="button ghost" onClick={() => setEditing(true)}>Edit</button>}</div>
            <SyncStatusBadge status={subjectSyncStatus(commands, 'customerId', selected.id)} />
            <div className="kvs"><div className="kv"><span>Email</span><span>{selected.email || 'Not given'}</span></div><div className="kv"><span>Phone</span><span>{selected.phones.join(', ') || 'Not given'}</span></div>{selected.company && <div className="kv"><span>Company</span><span>{selected.company}</span></div>}</div>
            <div className="mini-tiles"><div><span>Lifetime</span><strong>{money(selected.lifetimeValuePesewas)}</strong></div><div><span>Orders</span><strong>{selected.orderCount}</strong></div></div>
            <div><span className="panel-label">Open right now</span>{open_.length ? open_.map(o => <div className="open-order" key={o.id}><i /><div><strong>{o.orderNumber}</strong><span>{o.status.replaceAll('_', ' ')} · {o.paymentStatus.replaceAll('_', ' ')}</span></div></div>) : <p className="muted">Nothing open.</p>}</div>
            <div><span className="panel-label">Order history</span>{selected.orders.map(o => <div className="kv" key={o.id}><span>{o.orderNumber}{o.refundedPesewas ? `, refunded ${money(o.refundedPesewas)}` : ''}</span><span>{money(o.totalPesewas)} · {short(o.createdAt)}</span></div>)}</div>
            <div><span className="panel-label">Edit history</span>{history.length ? history.map(h => <div className="edit-entry" key={h.id}><strong>{h.action === 'customer_created' ? 'Created' : h.action === 'customer_updated' ? 'Edited' : h.action.replaceAll('_', ' ')}</strong>{h.details.after && Object.keys(h.details.after).map(field => <span key={field}>{FIELD_LABEL[field] || field}: {h.details.before?.[field] || '(blank)'} → {h.details.after![field] || '(blank)'}</span>)}<small>{h.actorEmail} · {stamp(h.createdAt)}</small></div>) : <p className="muted">No edits recorded.</p>}</div>
          </aside>}
        </div>
      ) : (
        <div className="empty"><Users /><h3>No customers yet</h3><p>Profiles appear automatically as orders come in, online or at the counter.</p></div>
      )}

      {adding && <CustomerModal onClose={() => setAdding(false)} onSave={async data => { const created = await api.createCustomer<Customer>(payload(data)); setAdding(false); await load(); if (isQueued(created)) notify?.('Customer saved on this device, will sync when back online'); else await open(created.id); }} />}
      {editing && selected && <CustomerModal customer={selected} onClose={() => setEditing(false)} onSave={async data => { const updated = await updateCustomer(selected, payload(data)); setEditing(false); await load(); if (isQueued(updated)) notify?.('Changes saved on this device, will sync when back online'); else await open(selected.id); }} />}
    </div>
  );
}
