import React, { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from './api';
import { PowerSwitch, POWER_LABEL, cedi2, discountText, useSecretarial, whenText, type SecretarialRow } from './secretarial';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');
const cedis = (pesewas: number | null) => (pesewas == null ? '' : (pesewas / 100).toFixed(2));
const toPesewas = (value: string) => Math.round(Number(value) * 100);

type Edit = { light: string; generator: string };

function DiscountCard({ notify }: { notify: (text: string) => void }) {
  const { data, reload } = useSecretarial();
  const d = data?.settings.discount;
  const [form, setForm] = useState({ active: true, minQuantity: '20', type: 'percent' as 'percent' | 'amount_per_unit', value: '10' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (d) setForm({ active: d.active, minQuantity: String(d.minQuantity), type: d.type, value: d.type === 'percent' ? String(d.value) : cedis(d.value) }); }, [d]);
  if (!data) return null;
  const value = form.type === 'percent' ? Math.round(Number(form.value)) : toPesewas(form.value);
  const valid = Number(form.minQuantity) >= 2 && value >= 1 && (form.type !== 'percent' || value <= 100);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.saveSecretarialDiscount({ active: form.active, minQuantity: Number(form.minQuantity), type: form.type, value }); notify('Discount saved'); await reload(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return (
    <section className="rate-editor">
      <div className="rate-editor-head"><div><h3>Quantity discount</h3><span className="muted">Applies to every secretarial line at or above the quantity. Change the quantity, or switch between a percentage and an amount off each.</span></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      <form className="sec-discount-form" onSubmit={save}>
        <label className="sandbox-check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Discount is on</label>
        <label>From quantity<input type="number" min="2" step="1" required value={form.minQuantity} onChange={(e) => setForm({ ...form, minQuantity: e.target.value })} /></label>
        <label>Type
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'percent' | 'amount_per_unit', value: '' })}>
            <option value="percent">Percentage off the line</option>
            <option value="amount_per_unit">Amount off each item</option>
          </select>
        </label>
        <label>{form.type === 'percent' ? 'Percentage (%)' : 'Amount off each (GH₵)'}<input type="number" required min={form.type === 'percent' ? 1 : 0.01} max={form.type === 'percent' ? 100 : undefined} step={form.type === 'percent' ? 1 : 0.01} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
        <button className="button primary" type="submit" disabled={busy || !valid}><Save />Save discount</button>
      </form>
      {d && <p className="ord-hint">In force now: {d.active ? discountText(d) : 'no discount'}.</p>}
    </section>
  );
}

function PowerHistory() {
  const { data, reload } = useSecretarial();
  if (!data) return null;
  const { settings } = data;
  return (
    <section className="rate-editor">
      <div className="rate-editor-head"><div><h3>Power source</h3><span className="muted">Light and generator have separate prices. Every change is recorded with who made it and when.</span></div></div>
      <PowerSwitch settings={settings} canChange onChanged={reload} />
      {settings.history.length > 0 && (
        <ul className="sec-history">
          {settings.history.slice(0, 8).map((h) => <li key={h.changedAt}><span>Changed to <strong>{POWER_LABEL[h.power].toLowerCase()}</strong></span><span className="muted">{h.changedBy} · {whenText(h.changedAt)}</span></li>)}
        </ul>
      )}
    </section>
  );
}

function PriceTable({ notify }: { notify: (text: string) => void }) {
  const { data, reload } = useSecretarial();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [open, setOpen] = useState<string>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => {
    const map = new Map<string, SecretarialRow[]>();
    for (const s of data?.services ?? []) map.set(s.category, [...(map.get(s.category) ?? []), s]);
    return [...map.entries()];
  }, [data]);
  if (!data) return null;
  const current = (s: SecretarialRow): Edit => edits[s.code] ?? { light: cedis(s.lightPesewas), generator: cedis(s.generatorPesewas) };
  const dirty = Object.keys(edits).length;
  const invalid = Object.entries(edits).some(([, e]) => !(toPesewas(e.light) >= 1) || (e.generator !== '' && !(toPesewas(e.generator) >= 1)));

  async function send(prices: { code: string; lightPesewas: number; generatorPesewas: number | null; active: boolean }[], message: string) {
    setBusy(true); setError('');
    try { await api.saveSecretarial({ prices }); notify(message); setEdits({}); await reload(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  const row = (s: SecretarialRow, active = s.active) => { const e = current(s); return { code: s.code, lightPesewas: toPesewas(e.light), generatorPesewas: e.generator === '' ? null : toPesewas(e.generator), active }; };

  return (
    <section className="rate-editor">
      <div className="rate-editor-head"><div><h3>Secretarial price list</h3><span className="muted">Staff pick from this list. They never type a price. Prices are per item, as on the printed Annex list.</span></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="sec-groups">
        {groups.map(([category, rows]) => {
          const expanded = open === category;
          return (
            <div className="sec-group" key={category}>
              <button type="button" className="sec-group-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : category)}>
                <strong>{category}</strong><span className="muted">{rows.length} services</span>
              </button>
              {expanded && (
                <div className="grid-table sec-grid">
                  <div className="grid-row grid-head"><span>Service</span><span className="num">Light (GH₵)</span><span className="num">Generator (GH₵)</span><span>Offered</span></div>
                  {rows.map((s) => {
                    const e = current(s);
                    return (
                      <div className="grid-row" key={s.code}>
                        <span><strong>{s.name}</strong><small className="muted"> per {s.unit}</small>{s.note && <small className="sec-note">{s.note}</small>}</span>
                        <span className="num"><input aria-label={`${s.name} light price`} type="number" min="0.01" step="0.01" value={e.light} onChange={(ev) => setEdits({ ...edits, [s.code]: { ...e, light: ev.target.value } })} /></span>
                        <span className="num"><input aria-label={`${s.name} generator price`} type="number" min="0.01" step="0.01" placeholder="Same" value={e.generator} onChange={(ev) => setEdits({ ...edits, [s.code]: { ...e, generator: ev.target.value } })} /></span>
                        <label className="sandbox-check"><input type="checkbox" aria-label={`${s.name} offered`} checked={s.active} disabled={busy} onChange={(ev) => send([row(s, ev.target.checked)], ev.target.checked ? 'Service switched on' : 'Service switched off')} /></label>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="pricing-actions">
        <span className="muted">{dirty ? `${dirty} unsaved ${dirty === 1 ? 'change' : 'changes'}` : `${data.services.length} services`}</span>
        <button type="button" className="button primary" disabled={!dirty || invalid || busy} onClick={() => send(data.services.filter((s) => edits[s.code]).map((s) => row(s)), 'Secretarial prices saved')}><Save />Save prices</button>
      </div>
    </section>
  );
}

export default function SecretarialStudio({ notify }: { notify: (text: string) => void }) {
  return <><PowerHistory /><DiscountCard notify={notify} /><PriceTable notify={notify} /></>;
}
