import React, { useEffect, useState } from 'react';
import { Pencil, RefreshCw, Search, Users, X } from 'lucide-react';
import { api } from './api';

type Customer = {
  id: string; email: string; name: string; company: string; phones: string[];
  orderCount: number; lifetimeValuePesewas: number; averageOrderPesewas: number;
  firstOrderAt: string | null; lastOrderAt: string | null;
};
type CustomerDetail = Customer & {
  orders: { id: string; orderNumber: string; source: string; status: string; paymentStatus: string; totalPesewas: number; refundedPesewas: number; createdAt: string }[];
};
type CustomerEdit = { id: string; field: string; oldValue: string; newValue: string; editedBy: string; editedAt: string };

const money = (p: number) => 'GH₵ ' + (p / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (v: string | null) => (v ? new Intl.DateTimeFormat('en-GH', { dateStyle: 'medium' }).format(new Date(v)) : '—');
const whenExact = (v: string) => new Intl.DateTimeFormat('en-GH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));
const fieldLabel: Record<string, string> = { name: 'Name', company: 'Company', phones: 'Phone numbers' };

/** Edits a customer's name, company and phones without losing the prior value: every save writes a new row to the edit history instead of overwriting the field. */
function EditCustomerModal({ customer, onClose, onSaved }: { customer: CustomerDetail; onClose: () => void; onSaved: (c: CustomerDetail) => void }) {
  const [name, setName] = useState(customer.name);
  const [company, setCompany] = useState(customer.company);
  const [phones, setPhones] = useState(customer.phones.join(', '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const saved = await api.updateCustomer<CustomerDetail>(customer.id, {
        name, company,
        phones: phones.split(',').map(p => p.trim()).filter(Boolean),
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes');
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="product-modal" onSubmit={submit} style={{ maxWidth: 440 }}>
        <header><div><span>CUSTOMER</span><h2>Edit {customer.name || customer.email}</h2></div><button type="button" onClick={onClose} aria-label="Close editor"><X /></button></header>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="modal-fields" style={{ padding: 20 }}>
          <label>Name<input value={name} onChange={e => setName(e.target.value)} autoFocus /></label>
          <label>Company<input value={company} onChange={e => setCompany(e.target.value)} /></label>
          <label>Phone numbers<input value={phones} onChange={e => setPhones(e.target.value)} placeholder="Comma separated" /></label>
          <div className="alert" style={{ background: 'var(--color-blue-soft)', color: 'var(--color-ink)', border: '1px solid var(--color-line)' }}>
            Saving keeps the old values. Nothing here gets overwritten, it becomes a version in this customer's edit history.
          </div>
        </div>
        <footer><button type="button" className="button ghost" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></footer>
      </form>
    </div>
  );
}

/**
 * Checkout stays guest-only; these profiles are derived from the orders
 * themselves, keyed on email, so repeat buyers are visible without anyone
 * having to create an account.
 */
export default function Customers() {
  const [rows, setRows] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<CustomerDetail | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<CustomerEdit[] | null>(null);

  async function openHistory() {
    if (!selected) return;
    setHistory(await api.customerHistory<CustomerEdit[]>(selected.id));
  }

  async function load(q = search) {
    setLoading(true); setError('');
    try { setRows(await api.customers<Customer[]>(q)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load customers'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(''); }, []);

  if (loading && !rows.length) return <div className="loading"><RefreshCw className="spin" /><strong>Loading customers</strong></div>;

  return (
    <div className="view-enter">
      {error && <div className="alert" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <section className="surface" style={{ marginBottom: 16 }}>
        <div className="section-title">
          <div><h2>Customers</h2><p>Built from guest orders. Repeat buyers are matched on email, and every phone number they have used is kept.</p></div>
          <form style={{ display: 'flex', gap: 8 }} onSubmit={e => { e.preventDefault(); load(); }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email, name or phone" />
            <button className="button ghost"><Search />Search</button>
          </form>
        </div>

        {rows.length ? (
          <div className="data-table"><table>
            <thead><tr><th>Customer</th><th>Phones</th><th>Orders</th><th>Lifetime value</th><th>Average</th><th>Last order</th><th /></tr></thead>
            <tbody>{rows.map(c => (
              <tr key={c.id}>
                <td><strong>{c.name || '—'}</strong><small>{c.email}{c.company ? ` · ${c.company}` : ''}</small></td>
                <td>{c.phones.length ? c.phones.join(', ') : <em>none recorded</em>}</td>
                <td className="number">{c.orderCount}{c.orderCount > 1 && <small>repeat</small>}</td>
                <td className="number"><strong>{money(c.lifetimeValuePesewas)}</strong></td>
                <td className="number">{money(c.averageOrderPesewas)}</td>
                <td>{when(c.lastOrderAt)}</td>
                <td><button className="button ghost" onClick={async () => setSelected(await api.customer<CustomerDetail>(c.id))}>History</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : (
          <div className="empty" style={{ padding: 40, textAlign: 'center' }}>
            <Users /><h3>No customers yet</h3>
            <p className="muted">Profiles appear automatically as orders come in, online or over the counter.</p>
          </div>
        )}
      </section>

      {selected && (
        <section className="surface">
          <div className="section-title">
            <div>
              <h2>{selected.name || selected.email}</h2>
              <p>{selected.email}{selected.phones.length ? ` · ${selected.phones.join(', ')}` : ''} · first order {when(selected.firstOrderAt)}</p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="button ghost" onClick={() => setEditing(true)}><Pencil />Edit</button>
              <button className="button ghost" onClick={openHistory}>Edit history</button>
              <button className="button ghost" onClick={() => { setSelected(null); setHistory(null); }}>Close</button>
            </div>
          </div>

          {history && (
            <div className="data-table" style={{ marginBottom: 16 }}>
              {history.length ? (
                <table>
                  <thead><tr><th>Field</th><th>Old value</th><th>New value</th><th>Changed by</th><th>When</th></tr></thead>
                  <tbody>{history.map(h => (
                    <tr key={h.id}>
                      <td><strong>{fieldLabel[h.field] || h.field}</strong></td>
                      <td>{h.oldValue || '—'}</td>
                      <td>{h.newValue || '—'}</td>
                      <td>{h.editedBy}</td>
                      <td>{whenExact(h.editedAt)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : <p className="muted" style={{ padding: 12 }}>No manual edits yet, every value here still comes from the orders themselves.</p>}
            </div>
          )}

          <div className="data-table"><table>
            <thead><tr><th>Order</th><th>Date</th><th>Source</th><th>Status</th><th>Payment</th><th>Total</th><th>Refunded</th></tr></thead>
            <tbody>{selected.orders.map(o => (
              <tr key={o.id}>
                <td><strong>{o.orderNumber}</strong></td>
                <td>{when(o.createdAt)}</td>
                <td><span className="category-chip">{o.source.replace('_', ' ')}</span></td>
                <td>{o.status.replaceAll('_', ' ')}</td>
                <td><span className={o.paymentStatus === 'paid' ? 'status active' : 'status draft'}><i />{o.paymentStatus.replace('_', ' ')}</span></td>
                <td className="number">{money(o.totalPesewas)}</td>
                <td className="number">{o.refundedPesewas ? money(o.refundedPesewas) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {editing && selected && (
        <EditCustomerModal
          customer={selected}
          onClose={() => setEditing(false)}
          onSaved={async (saved) => {
            setSelected(saved);
            setEditing(false);
            setHistory(null);
            load();
          }}
        />
      )}
    </div>
  );
}
