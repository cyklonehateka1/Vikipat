import React, { useEffect, useState } from 'react';
import { Plus, ShieldAlert } from 'lucide-react';
import { api } from './api';
import { recordMaterialCount as recordVersionedCount, setMaterialStock } from './versionedActions';
import { Empty, money, when } from './main';
import { conflictSubject, listCommands } from './offline/queue';
import type { QueuedCommand } from './offline/queue';

type Tab = 'flags' | 'reconciliation';

const TAB_LABEL: Record<Tab, string> = { flags: 'Flags', reconciliation: 'Reconciliation' };

type MaterialItem = { version?: number;
  id: string; name: string; unit: string; stockQuantity: number; lowStockThreshold: number; lowStock: boolean;
  kind: 'roll' | 'count'; rollWidthMetres: number | null; serviceCode: string | null;
  createdAt: string; updatedAt: string;
};

type PricingRule = { id: string; code: string; name: string };

type CustomPricedItem = {
  orderId: string; orderNumber: string; customerName: string; name: string;
  quantity: number; unitPricePesewas: number; totalPesewas: number; createdAt: string;
};
type LateCancellation = {
  orderId: string; orderNumber: string; customerName: string;
  cancelledOrRefundedAt: string; reachedStage: string; reachedAt: string;
};
type UnattendedJob = { jobId: string; jobNumber: string; orderNumber: string; occurredAt: string; note: string };
type MaterialShortfall = {
  targetKind: 'material_item' | 'product'; targetId: string; targetName: string;
  accountedForPercent: number; measuredQuantity: number; expectedQuantity: number;
  recordedBy: string; recordedAt: string;
};

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

function FlagsTab() {
  const [range, setRange] = useState({ from: daysAgo(7), to: today() });
  const [date, setDate] = useState(today());
  const [customPriced, setCustomPriced] = useState<CustomPricedItem[]>([]);
  const [lateCancellations, setLateCancellations] = useState<LateCancellation[]>([]);
  const [unattended, setUnattended] = useState<UnattendedJob[]>([]);
  const [shortfalls, setShortfalls] = useState<MaterialShortfall[]>([]);
  const [conflicts, setConflicts] = useState<QueuedCommand[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [cp, lc, uj, sf, cf] = await Promise.all([
        api.flagCustomPriced<CustomPricedItem[]>(range),
        api.flagLateCancellations<LateCancellation[]>(range),
        api.flagUnattendedJobs<UnattendedJob[]>(date),
        api.flagMaterialShortfalls<MaterialShortfall[]>(range.from, range.to),
        listCommands(),
      ]);
      setCustomPriced(cp); setLateCancellations(lc); setUnattended(uj); setShortfalls(sf); setConflicts(cf.filter((c) => c.status === 'conflict' || c.status === 'failed')); setError('');
    } catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      {error && <div className="alert" role="alert">{error}</div>}

      <section className="surface control-block">
        <div className="section-title">
          <div><h2>Custom-priced items</h2><p>Manual quote lines, the only place someone types in a price by hand.</p></div>
        </div>
        <div className="form-grid three" style={{ marginBottom: 12 }}>
          <label>From<input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label>To<input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          <button className="button ghost" disabled={loading} onClick={load} style={{ alignSelf: 'end' }}>{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
        {customPriced.length ? (
          <div className="data-table"><table>
            <thead><tr><th>Order</th><th>Customer</th><th>Item</th><th>Qty</th><th>Price</th><th>Date</th></tr></thead>
            <tbody>{customPriced.map((i) => (
              <tr key={i.orderId + i.name}>
                <td><strong>{i.orderNumber}</strong></td><td>{i.customerName}</td><td>{i.name}</td>
                <td>{i.quantity}</td><td>{money(i.totalPesewas)}</td><td>{when(i.createdAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No custom-priced items in this range.</p>}
      </section>

      <section className="surface control-block">
        <div className="section-title">
          <div><h2>Late cancellations and refunds</h2><p>Orders cancelled or refunded after they had already reached production.</p></div>
        </div>
        {lateCancellations.length ? (
          <div className="data-table"><table>
            <thead><tr><th>Order</th><th>Customer</th><th>Reached</th><th>Cancelled/refunded</th></tr></thead>
            <tbody>{lateCancellations.map((c) => (
              <tr key={c.orderId}>
                <td><strong>{c.orderNumber}</strong></td><td>{c.customerName}</td>
                <td>{c.reachedStage.replaceAll('_', ' ')} · {when(c.reachedAt)}</td>
                <td>{when(c.cancelledOrRefundedAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No late cancellations or refunds in this range.</p>}
      </section>

      <section className="surface control-block">
        <div className="section-title">
          <div><h2>Unattended production jobs</h2><p>Stage changes made while nobody was clocked in.</p></div>
        </div>
        <div className="form-grid three" style={{ marginBottom: 12 }}>
          <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button className="button ghost" disabled={loading} onClick={load} style={{ alignSelf: 'end' }}>{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
        {unattended.length ? (
          <div className="data-table"><table>
            <thead><tr><th>Job</th><th>Order</th><th>When</th><th>Note</th></tr></thead>
            <tbody>{unattended.map((j) => (
              <tr key={j.jobId + j.occurredAt}>
                <td><strong>{j.jobNumber}</strong></td><td>{j.orderNumber}</td><td>{when(j.occurredAt)}</td><td>{j.note || 'No note'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No unattended stage changes on this date.</p>}
      </section>

      <section className="surface control-block">
        <div className="section-title">
          <div><h2>Material shortfalls</h2><p>Physical counts that came in below the item's tolerance.</p></div>
        </div>
        {shortfalls.length ? (
          <div className="data-table"><table>
            <thead><tr><th>Item</th><th>Measured</th><th>Expected</th><th>Accounted for</th><th>Recorded</th></tr></thead>
            <tbody>{shortfalls.map((s) => (
              <tr key={s.targetKind + s.targetId + s.recordedAt}>
                <td><strong>{s.targetName}</strong></td>
                <td>{s.measuredQuantity}</td>
                <td>{s.expectedQuantity}</td>
                <td style={{ color: 'var(--color-red)' }}><strong>{s.accountedForPercent}%</strong></td>
                <td>{s.recordedBy} · {when(s.recordedAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No shortfalls recorded in this range.</p>}
      </section>

      <section className="surface control-block">
        <div className="section-title">
          <div><h2>Sync conflicts</h2><p>Changes saved on this device that the server rejected when they synced.</p></div>
        </div>
        {conflicts.length ? (
          <div className="data-table"><table>
            <thead><tr><th>What</th><th>Queued</th><th>Device sent</th><th>Server has</th></tr></thead>
            <tbody>{conflicts.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.type}</strong>{c.status === 'failed' && <> · <span className="status draft"><i />Failed, retrying</span></>}<br /><span className="muted">{conflictSubject(c)}</span></td>
                <td>{when(c.createdAt)}</td>
                <td><pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(c.payload, null, 2)}</pre></td>
                <td>{c.status === 'failed' ? c.lastError : <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(c.conflictState ?? {}, null, 2)}</pre>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No sync conflicts.</p>}
      </section>
    </div>
  );
}

export function Materials({ addSignal = 0 }: { addSignal?: number }) {
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', unit: '', stockQuantity: '', lowStockThreshold: '', kind: 'count' as 'roll' | 'count', rollWidthValue: '', rollWidthUnit: 'ft' as 'ft'|'in'|'cm', serviceCode: '', tolerancePercent: '' });
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [filter, setFilter] = useState<'all' | 'low' | 'roll' | 'count'>('all');
  const [selectedId, setSelectedId] = useState('');

  async function load() {
    setLoading(true);
    try { setMaterials(await api.materials<MaterialItem[]>()); setError(''); }
    catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); api.pricingRules<PricingRule[]>().then(setRules).catch(() => {}); }, []);
  useEffect(() => { if (addSignal) setAdding(true); }, [addSignal]);

  async function addMaterial(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createMaterial({
        name: form.name,
        unit: form.unit,
        stockQuantity: Number(form.stockQuantity) || 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        kind: form.kind,
        ...(form.kind === 'roll' ? { rollWidthValue: Number(form.rollWidthValue) || 0, rollWidthUnit: form.rollWidthUnit, serviceCode: form.serviceCode } : {}),
        ...(form.tolerancePercent ? { tolerancePercent: Number(form.tolerancePercent) } : {}),
      });
      setForm({ name: '', unit: '', stockQuantity: '', lowStockThreshold: '', kind: 'count', rollWidthValue: '', rollWidthUnit: 'ft', serviceCode: '', tolerancePercent: '' });
      setAdding(false);
      await load();
    } catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  }

  async function adjust(material: MaterialItem) {
    const raw = prompt(`New stock quantity for ${material.name} (${material.unit})`, String(material.stockQuantity));
    if (raw === null) return;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) { setError('Enter a quantity of zero or more'); return; }
    const reason = prompt('Reason for adjustment', 'Physical count');
    if (!reason) return;
    try { await setMaterialStock(material, value, reason); await load(); }
    catch (e) { setError(errText(e)); }
  }

  async function recordCount(material: MaterialItem) {
    const raw = prompt(`Measured quantity for ${material.name} (${material.unit})`, String(material.stockQuantity));
    if (raw === null) return;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) { setError('Enter a quantity of zero or more'); return; }
    const note = prompt('Note (optional)', '') || undefined;
    try { await recordVersionedCount(material, value, note); await load(); }
    catch (e) { setError(errText(e)); }
  }

  if (loading) return <p className="muted" role="status">Loading materials…</p>;

  const counts = { all: materials.length, low: materials.filter((m) => m.lowStock).length, roll: materials.filter((m) => m.kind === 'roll').length, count: materials.filter((m) => m.kind === 'count').length };
  const shown = materials.filter((m) => filter === 'all' || (filter === 'low' ? m.lowStock : m.kind === filter));
  const selected = materials.find((m) => m.id === selectedId) || shown[0] || null;
  const capacity = (m: MaterialItem) => Math.max(m.stockQuantity, m.lowStockThreshold * 4, 1);
  const updated = (v: string) => new Intl.DateTimeFormat('en-GH', { day: 'numeric', month: 'short' }).format(new Date(v));

  return (
    <div className="materials view-enter">
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="toolbar">
        <div className="pills">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All · {counts.all}</button>
          <button className={(filter === 'low' ? 'active ' : '') + 'tone-bad'} onClick={() => setFilter('low')}>Low stock · {counts.low}</button>
          <button className={filter === 'roll' ? 'active' : ''} onClick={() => setFilter('roll')}>Roll · {counts.roll}</button>
          <button className={filter === 'count' ? 'active' : ''} onClick={() => setFilter('count')}>Count · {counts.count}</button>
        </div>
        <button className="button primary" onClick={() => setAdding(!adding)}><Plus />{adding ? 'Close' : 'Add material'}</button>
      </div>
      {adding && (
        <form className="staff-add" onSubmit={addMaterial}>
          <h3>Add a material</h3>
          <div className="staff-add-grid">
            <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Unit<input required placeholder="sq ft, m, litre, sheet" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
            <label>Starting stock<input required type="number" min="0" step="0.01" value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} /></label>
            <label>Low stock at<input required type="number" min="0" step="0.01" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} /></label>
            <label>Kind<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'roll' | 'count' })}><option value="count">Count</option><option value="roll">Roll</option></select></label>
            {form.kind === 'roll' && <>
              <label>Roll width<input required type="number" min="0.01" step="0.01" value={form.rollWidthValue} onChange={(e) => setForm({ ...form, rollWidthValue: e.target.value })} /></label>
              <label>Width unit<select value={form.rollWidthUnit} onChange={(e) => setForm({ ...form, rollWidthUnit: e.target.value as 'ft' | 'in' | 'cm' })}><option value="ft">ft</option><option value="in">in</option><option value="cm">cm</option></select></label>
              <label>Print service<select required value={form.serviceCode} onChange={(e) => setForm({ ...form, serviceCode: e.target.value })}><option value="">Select a service</option>{rules.map((r) => <option key={r.id} value={r.code}>{r.name}</option>)}</select></label>
            </>}
            <label>Accounted-for tolerance, %<input type="number" min="0" max="100" step="0.01" placeholder="90" value={form.tolerancePercent} onChange={(e) => setForm({ ...form, tolerancePercent: e.target.value })} /></label>
          </div>
          <button className="button primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save material'}</button>
        </form>
      )}
      {materials.length ? (
        <div className="materials-layout">
          <div className="grid-table materials-grid">
            <div className="grid-row grid-head"><span>Material</span><span>Width</span><span>Stock</span><span>Updated</span></div>
            {shown.map((m) => (
              <div key={m.id} className={'grid-row clickable' + (selected?.id === m.id ? ' selected' : '')} onClick={() => setSelectedId(m.id)}>
                <strong className="cell-strong">{m.name}</strong>
                <span>{m.rollWidthMetres ? `${m.rollWidthMetres.toFixed(2)} m` : 'Not a roll'}</span>
                <div className="stock-cell"><div className="stock-bar"><i style={{ width: `${Math.min(m.stockQuantity / capacity(m), 1) * 100}%`, background: m.lowStock ? '#B42318' : '#14703F' }} /></div><span className={m.lowStock ? 'bad-text' : ''}>{m.stockQuantity} {m.unit}{m.lowStock ? ', low' : ''}</span></div>
                <span className="muted">{updated(m.updatedAt)}</span>
              </div>
            ))}
          </div>
          {selected && <aside className="side-panel material-panel">
            <span className="muted">Selected material</span>
            <strong className="panel-title">{selected.name}</strong>
            <div className="kvs">
              <div className="kv"><span>Kind</span><span>{selected.kind === 'roll' ? 'Roll' : 'Count'}</span></div>
              {selected.rollWidthMetres && <div className="kv"><span>Roll width</span><span>{selected.rollWidthMetres.toFixed(2)} m</span></div>}
              <div className="kv"><span>In stock</span><span className={selected.lowStock ? 'bad-text' : ''}>{selected.stockQuantity} {selected.unit}</span></div>
              <div className="kv"><span>Low stock at</span><span>{selected.lowStockThreshold} {selected.unit}</span></div>
              {selected.serviceCode && <div className="kv"><span>Print service</span><span>{rules.find((r) => r.code === selected.serviceCode)?.name || selected.serviceCode}</span></div>}
              <div className="kv"><span>Updated</span><span>{when(selected.updatedAt)}</span></div>
            </div>
            <button className="button primary" onClick={() => recordCount(selected)}>Record physical count</button>
            <button className="button ghost" onClick={() => adjust(selected)}>Adjust stock</button>
          </aside>}
        </div>
      ) : (
        <Empty icon={<ShieldAlert />} title="No materials yet" copy="Add the shop's consumables to track stock against production jobs." />
      )}
    </div>
  );
}

type BilledLine = { serviceCode: string; serviceName: string; totalAreaSqFt: number };
type LoggedLine = { materialName: string; totalQuantity: number; unit: string };

function ReconciliationTab() {
  const [range, setRange] = useState({ from: daysAgo(30), to: today() });
  const [billed, setBilled] = useState<BilledLine[]>([]);
  const [logged, setLogged] = useState<LoggedLine[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await api.materialReconciliation<{ billedByServiceCode: BilledLine[]; loggedByMaterial: LoggedLine[] }>(range.from, range.to);
      setBilled(result.billedByServiceCode); setLogged(result.loggedByMaterial); setError('');
    } catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      {error && <div className="alert" role="alert">{error}</div>}
      <section className="surface control-block">
        <div className="form-grid three">
          <label>From<input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label>To<input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          <button className="button ghost" disabled={loading} onClick={load} style={{ alignSelf: 'end' }}>{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>Area billed and material logged are two separate numbers. Compare them by eye.</p>
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <section className="surface">
          <div className="section-title"><div><h2>Billed by service code</h2><p>Area invoiced on released large-format jobs</p></div></div>
          {billed.length ? (
            <div className="data-table"><table>
              <thead><tr><th>Service</th><th>Sq ft</th></tr></thead>
              <tbody>{billed.map((b) => <tr key={b.serviceCode}><td><strong>{b.serviceName}</strong></td><td>{b.totalAreaSqFt}</td></tr>)}</tbody>
            </table></div>
          ) : <p className="muted">No billed area in this range.</p>}
        </section>
        <section className="surface">
          <div className="section-title"><div><h2>Logged by material</h2><p>Consumption staff recorded against jobs</p></div></div>
          {logged.length ? (
            <div className="data-table"><table>
              <thead><tr><th>Material</th><th>Quantity</th></tr></thead>
              <tbody>{logged.map((l) => <tr key={l.materialName}><td><strong>{l.materialName}</strong></td><td>{l.totalQuantity} {l.unit}</td></tr>)}</tbody>
            </table></div>
          ) : <p className="muted">No consumption logged in this range.</p>}
        </section>
      </div>
    </div>
  );
}

/**
 * Owner-only review surface: payment-override log and the material/billed-area
 * reconciliation report.
 */
export default function Controls() {
  const [tab, setTab] = useState<Tab>('flags');

  return (
    <div className="view-enter">
      <div className="pills" style={{ marginBottom: 20 }}>
        {(['flags', 'reconciliation'] as const).map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
        ))}
      </div>

      {tab === 'flags' && <FlagsTab />}

      {tab === 'reconciliation' && <ReconciliationTab />}
    </div>
  );
}
