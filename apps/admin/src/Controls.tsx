import React, { useEffect, useState } from 'react';
import { Plus, ShieldAlert } from 'lucide-react';
import { RollVisual } from './RollVisual';
import { api } from './api';
import { recordMaterialCount as recordVersionedCount, setMaterialStock } from './versionedActions';
import { Empty, money, when } from './main';
import { conflictSubject, listCommands } from './offline/queue';
import type { QueuedCommand } from './offline/queue';

type Tab = 'flags' | 'reconciliation';

const TAB_LABEL: Record<Tab, string> = { flags: 'Flags', reconciliation: 'Reconciliation' };

type MaterialItem = { version?: number;
  id: string; name: string; unit: string; stockQuantity: number; lowStockThreshold: number; lowStock: boolean;
  kind: 'roll' | 'count'; rollWidthMetres: number | null; rollWidthInches: number | null; serviceCode: string | null;
  rolls: RollRecord[]; usedUpRolls: number;
  createdAt: string; updatedAt: string;
};

type RollRecord = { id: string; label: string; widthInches: number; initialMetres: number; remainingMetres: number; receivedBy: string; createdAt: string };
type PricingRule = { id: string; code: string; name: string; rolls: { feet: number; inches: number }[]; rollLengthMetres: number };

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
  const [form, setForm] = useState({ name: '', unit: '', stockQuantity: '', lowStockThreshold: '', kind: 'count' as 'roll' | 'count', rollWidthValue: '', rollWidthUnit: 'ft' as 'ft'|'in'|'cm', serviceCode: '', tolerancePercent: '', rollInches: '', rollCount: '1', rollLength: '50' });
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [filter, setFilter] = useState<'all' | 'low' | 'roll' | 'count'>('all');
  const [selectedId, setSelectedId] = useState('');
  const [purchaseTick, setPurchaseTick] = useState(0);

  async function load() {
    setLoading(true);
    try { setMaterials(await api.materials<MaterialItem[]>()); setError(''); }
    catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); api.pricingRules<PricingRule[]>().then(setRules).catch(() => {}); }, []);
  useEffect(() => { if (addSignal) setAdding(true); }, [addSignal]);

  const emptyForm = { name: '', unit: '', stockQuantity: '', lowStockThreshold: '', kind: 'count' as 'roll' | 'count', rollWidthValue: '', rollWidthUnit: 'ft' as 'ft'|'in'|'cm', serviceCode: '', tolerancePercent: '', rollInches: '', rollCount: '1', rollLength: '50' };

  async function addMaterial(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await api.createMaterial<MaterialItem>(form.kind === 'roll' ? {
        name: form.name,
        unit: 'm',
        stockQuantity: 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        kind: 'roll',
        rollWidthValue: Number(form.rollInches),
        rollWidthUnit: 'in',
        serviceCode: form.serviceCode,
        rollCount: Number(form.rollCount) || 1,
        rollLengthMetres: Number(form.rollLength) || 50,
        ...(form.tolerancePercent ? { tolerancePercent: Number(form.tolerancePercent) } : {}),
      } : {
        name: form.name,
        unit: form.unit,
        stockQuantity: Number(form.stockQuantity) || 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        kind: 'count',
        ...(form.tolerancePercent ? { tolerancePercent: Number(form.tolerancePercent) } : {}),
      });
      setForm(emptyForm);
      setAdding(false);
      await load();
      setSelectedId(created.id);
    } catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  }

  async function receiveRolls(material: MaterialItem, count: number, lengthMetres: number, paid?: { costPesewas: number; purchasedOn: string; supplier: string }) {
    try { await api.receiveMaterialRolls(material.id, { count, lengthMetres, ...(paid || {}) }); await load(); setPurchaseTick((n) => n + 1); }
    catch (e) { setError(errText(e)); }
  }

  async function countRoll(roll: RollRecord) {
    const raw = prompt(`Metres left on ${roll.label} (it started at ${roll.initialMetres} m)`, String(roll.remainingMetres));
    if (raw === null) return;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > roll.initialMetres) { setError(`Enter a length from 0 to ${roll.initialMetres} m`); return; }
    const note = prompt('Note (optional)', '') || undefined;
    try { await api.countMaterialRoll(roll.id, { remainingMetres: value, note }); await load(); }
    catch (e) { setError(errText(e)); }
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
            <label>Kind<select value={form.kind} onChange={(e) => setForm({ ...emptyForm, kind: e.target.value as 'roll' | 'count' })}><option value="count">Count</option><option value="roll">Roll</option></select></label>
            {form.kind === 'count' ? <>
              <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>Unit<input required placeholder="sq ft, litre, sheet" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
              <label>Starting stock<input required type="number" min="0" step="0.01" value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} /></label>
              <label>Low stock at<input required type="number" min="0" step="0.01" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} /></label>
            </> : <>
              <label>Print service<select required value={form.serviceCode} onChange={(e) => { const r = rules.find((x) => x.code === e.target.value); setForm({ ...form, serviceCode: e.target.value, rollInches: '', rollLength: String(r?.rollLengthMetres || 50) }); }}><option value="">Select a service</option>{rules.filter((r) => r.rolls?.length).map((r) => <option key={r.id} value={r.code}>{r.name}</option>)}</select></label>
              <label>Roll width<select required value={form.rollInches} disabled={!form.serviceCode} onChange={(e) => { const roll = (rules.find((r) => r.code === form.serviceCode))?.rolls.find((x) => String(x.inches) === e.target.value); const svc = rules.find((r) => r.code === form.serviceCode); setForm({ ...form, rollInches: e.target.value, name: form.name || (svc && roll ? `${svc.name} ${roll.feet} ft` : '') }); }}><option value="">Select a width</option>{(rules.find((r) => r.code === form.serviceCode)?.rolls || []).map((r) => <option key={r.feet} value={r.inches}>{r.feet} ft ({r.inches} in)</option>)}</select></label>
              <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>Rolls received<input required type="number" min="1" max="200" step="1" value={form.rollCount} onChange={(e) => setForm({ ...form, rollCount: e.target.value })} /></label>
              <label>Length of each roll (m)<input required type="number" min="1" max="1000" step="0.5" value={form.rollLength} onChange={(e) => setForm({ ...form, rollLength: e.target.value })} /></label>
              <label>Low stock at (m)<input required type="number" min="0" step="0.5" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} /></label>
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
                <span className="roll-width-cell">{m.rollWidthInches ? <><span className="roll-thumb"><RollVisual id={m.id.replace(/\W/g, '')} code={m.serviceCode} name={m.name} widthInches={m.rollWidthInches} remaining={m.rolls.length ? Math.max(...m.rolls.map((r) => r.remainingMetres)) : 0} initial={50} label={m.name} mini /></span><b>{m.rollWidthInches} in</b></> : 'Not a roll'}</span>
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
              {selected.rollWidthInches && <div className="kv"><span>Roll width</span><span>{selected.rollWidthInches} in</span></div>}
              {selected.kind === 'roll' && <div className="kv"><span>Rolls in use</span><span>{selected.rolls.length}{selected.usedUpRolls ? ` · ${selected.usedUpRolls} used up` : ''}</span></div>}
              <div className="kv"><span>In stock</span><span className={selected.lowStock ? 'bad-text' : ''}>{selected.stockQuantity} {selected.unit}</span></div>
              <div className="kv"><span>Low stock at</span><span>{selected.lowStockThreshold} {selected.unit}</span></div>
              {selected.serviceCode && <div className="kv"><span>Print service</span><span>{rules.find((r) => r.code === selected.serviceCode)?.name || selected.serviceCode}</span></div>}
              <div className="kv"><span>Updated</span><span>{when(selected.updatedAt)}</span></div>
            </div>
            {selected.kind === 'count' ? <>
              <button className="button primary" onClick={() => recordCount(selected)}>Record physical count</button>
              <button className="button ghost" onClick={() => adjust(selected)}>Adjust stock</button>
            </> : <p className="muted">Count and restock roll by roll below.</p>}
          </aside>}
          {selected?.kind === 'roll' && <RollShelf material={selected} onReceive={receiveRolls} onCount={countRoll} rule={rules.find((r) => r.code === selected.serviceCode)} />}
        </div>
      ) : (
        <Empty icon={<ShieldAlert />} title="No materials yet" copy="Add the shop's consumables to track stock against production jobs." />
      )}
      {<PurchaseLog materials={materials} tick={purchaseTick} />}
    </div>
  );
}

type PurchaseRow = { id: string; materialName: string; quantity: number; unit: string; costPesewas: number; purchasedOn: string; supplier: string; recordedBy: string };

function PurchaseLog({ materials, tick }: { materials: MaterialItem[]; tick: number }) {
  const [data, setData] = useState<{ totalPesewas: number; byMonth: Record<string, number>; purchases: PurchaseRow[] } | null>(null);
  const [form, setForm] = useState({ materialId: '', quantity: '', paid: '', date: new Date().toISOString().slice(0, 10), supplier: '' });
  const [error, setError] = useState('');
  const load = () => api.materialPurchases<NonNullable<typeof data>>().then(setData).catch((e) => setError(e instanceof Error ? e.message : 'Could not load purchases'));
  useEffect(() => { load(); }, [tick]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setError('');
    try {
      await api.recordMaterialPurchase(form.materialId, { quantity: Number(form.quantity), costPesewas: Math.round(Number(form.paid) * 100), purchasedOn: form.date, supplier: form.supplier });
      setForm({ ...form, quantity: '', paid: '', supplier: '' }); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save'); }
  }
  if (error && !data) return null;
  const months = Object.entries(data?.byMonth || {}).sort((a, b) => b[0].localeCompare(a[0]));
  const picked = materials.find((m) => m.id === form.materialId);
  return (
    <section className="surface purchase-log" style={{ border: '1px solid var(--line, #E1E4EA)', borderRadius: 12, padding: 16, marginTop: 16 }}>
      <div className="section-title"><div><h2>Material purchases</h2><p>What each purchase cost and when it was bought.</p></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      <form className="staff-add-grid" onSubmit={save}>
        <label>Material<select required value={form.materialId} onChange={(e) => setForm({ ...form, materialId: e.target.value })}><option value="">Choose</option>{materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label>Quantity bought{picked ? ` (${picked.unit})` : ''}<input required type="number" min="0.01" step="0.01" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
        <label>Total paid (GH₵)<input required type="number" min="0.01" step="0.01" value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} /></label>
        <label>Bought on<input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <label>Supplier<input value={form.supplier} maxLength={120} onChange={(e) => setForm({ ...form, supplier: e.target.value })} /></label>
        <button className="button primary" type="submit"><Plus />Record purchase</button>
      </form>
      <p className="muted">Recording a purchase only logs the cost. To add stock, receive rolls or adjust stock. Receiving rolls with "Total paid" filled in logs the purchase for you.</p>
      {months.length > 0 && <div className="kvs">{months.map(([month, total]) => <div className="kv" key={month}><span>{month}</span><span>{money(total)}</span></div>)}</div>}
      {data?.purchases.length ? (
        <div className="grid-table">
          <div className="grid-row grid-head"><span>Bought</span><span>Material</span><span>Quantity</span><span>Paid</span><span>Supplier</span></div>
          {data.purchases.slice(0, 50).map((p) => <div className="grid-row" key={p.id}><span>{p.purchasedOn}</span><span>{p.materialName}</span><span>{p.quantity} {p.unit}</span><span>{money(p.costPesewas)}</span><span className="muted">{p.supplier || '-'}</span></div>)}
        </div>
      ) : <p className="muted">No purchases recorded yet.</p>}
    </section>
  );
}

function RollShelf({ material, onReceive, onCount, rule }: { material: MaterialItem; onReceive: (m: MaterialItem, count: number, lengthMetres: number, paid?: { costPesewas: number; purchasedOn: string; supplier: string }) => Promise<void>; onCount: (r: RollRecord) => void; rule?: PricingRule }) {
  const defaultLength = rule?.rollLengthMetres || 50;
  const [count, setCount] = useState('1');
  const [length, setLength] = useState(String(defaultLength));
  useEffect(() => { setLength(String(defaultLength)); }, [material.id, defaultLength]);
  const [paid, setPaid] = useState('');
  const [boughtOn, setBoughtOn] = useState(new Date().toISOString().slice(0, 10));
  const [supplier, setSupplier] = useState('');
  const valid = Number(count) >= 1 && Number(length) >= 1;
  return (
    <section className="roll-shelf surface">
      <div className="section-title">
        <div><h2>Rolls of {material.name}</h2><p>{material.rolls.length ? `${material.rolls.length} in use · ${material.stockQuantity} m in total` : 'No rolls in stock'}{material.usedUpRolls ? ` · ${material.usedUpRolls} used up` : ''}</p></div>
        <form className="roll-receive" onSubmit={(e) => { e.preventDefault(); if (valid) onReceive(material, Number(count), Number(length), Number(paid) > 0 ? { costPesewas: Math.round(Number(paid) * 100), purchasedOn: boughtOn, supplier } : undefined); }}>
          <label>Rolls<input type="number" min="1" max="200" step="1" value={count} onChange={(e) => setCount(e.target.value)} /></label>
          <label>Metres each<input type="number" min="1" max="1000" step="0.5" value={length} onChange={(e) => setLength(e.target.value)} /></label>
          <label>Total paid (GH₵)<input type="number" min="0" step="0.01" placeholder="optional" value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
          <label>Bought on<input type="date" value={boughtOn} onChange={(e) => setBoughtOn(e.target.value)} /></label>
          <label>Supplier<input value={supplier} maxLength={120} onChange={(e) => setSupplier(e.target.value)} /></label>
          <button className="button primary" type="submit" disabled={!valid}><Plus />Receive rolls</button>
        </form>
      </div>
      {material.rolls.length ? (
        <div className="roll-cards">
          {material.rolls.map((roll) => {
            const percent = Math.round((roll.remainingMetres / roll.initialMetres) * 100);
            const feet = rule?.rolls.find((r) => Math.abs(r.inches - roll.widthInches) < 0.5)?.feet;
            const tone = percent <= 10 ? ' low' : percent <= 30 ? ' warn' : '';
            return (
              <article key={roll.id} className={'roll-card' + tone}>
                <div className="roll-stage"><RollVisual id={roll.id.replace(/\W/g, '')} code={material.serviceCode} name={material.name} widthInches={roll.widthInches} feet={feet} remaining={roll.remainingMetres} initial={roll.initialMetres} label={roll.label} /></div>
                <div className="roll-meta">
                  <strong>{roll.label}</strong>
                  <span className="roll-left">{roll.remainingMetres} m <small>of {roll.initialMetres} m</small></span>
                  <div className="roll-bar"><i style={{ width: `${Math.max(percent, 2)}%` }} /></div>
                  <span className="muted">{percent >= 100 ? 'Full roll' : percent <= 10 ? `Nearly finished · ${percent}% left` : `${percent}% left`}</span>
                </div>
                <button className="button ghost" onClick={() => onCount(roll)}>Count</button>
              </article>
            );
          })}
        </div>
      ) : <p className="muted">Receive rolls to start tracking this width.</p>}
    </section>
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
