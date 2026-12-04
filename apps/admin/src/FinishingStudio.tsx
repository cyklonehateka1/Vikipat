import React, { useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { api } from './api';
import { PULLUP_LEVELS, PULLUP_MATERIALS } from './FinishingFields';
import type { FinishingOptionRow, PullUpPriceRow } from './FinishingFields';

type Rule = { code: string; name: string };
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');
const cedis = (pesewas: number) => (pesewas / 100).toFixed(2);
const pesewas = (value: string) => Math.round(Number(value) * 100);

function FinishingRow({ row, rules, onSaved, notify }: { row: FinishingOptionRow; rules: Rule[]; onSaved: () => void; notify: (text: string) => void }) {
  const [active, setActive] = useState(row.active);
  const [codes, setCodes] = useState<string[]>(row.serviceCodes);
  const [rate, setRate] = useState(cedis(row.ratePesewasPerSqFt ?? 0));
  const [extra, setExtra] = useState(cedis(row.extraPesewasEach ?? 0));
  const [bands, setBands] = useState((row.freeBands ?? []).map((b) => ({ upTo: String(b.upToSqFt), free: String(b.free) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isEyelets = row.code === 'eyelets';
  const toggle = (code: string) => setCodes((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]));
  const valid = isEyelets ? bands.length > 0 && bands.every((b) => Number(b.upTo) > 0 && Number(b.free) >= 0) && Number(extra) >= 0 : Number(rate) >= 0;
  async function save() {
    setBusy(true); setError('');
    try {
      await api.saveFinishing(row.code, {
        active, serviceCodes: codes,
        ...(isEyelets ? { extraPesewasEach: pesewas(extra), freeBands: bands.map((b) => ({ upToSqFt: Number(b.upTo), free: Math.floor(Number(b.free)) })) } : { ratePesewasPerSqFt: pesewas(rate) }),
      });
      notify(`${row.name} saved`); onSaved();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <article className="finishing-card">
      <div className="finishing-card-head"><h4>{row.name}</h4><label className="sandbox-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Offered</label></div>
      {error && <div className="alert" role="alert">{error}</div>}
      {isEyelets ? (
        <>
          <label>Price of each extra eyelet (GH₵)<input type="number" min="0" step="0.01" value={extra} onChange={(e) => setExtra(e.target.value)} /></label>
          <div className="finishing-bands">
            <span className="muted">Free eyelets by banner size</span>
            {bands.map((band, i) => (
              <div className="finishing-band" key={i}>
                <label>Up to (sq ft)<input type="number" min="0.1" step="0.1" value={band.upTo} onChange={(e) => setBands(bands.map((b, j) => (j === i ? { ...b, upTo: e.target.value } : b)))} /></label>
                <label>Free eyelets<input type="number" min="0" max="500" step="1" value={band.free} onChange={(e) => setBands(bands.map((b, j) => (j === i ? { ...b, free: e.target.value } : b)))} /></label>
                <button type="button" className="button ghost" disabled={bands.length === 1} onClick={() => setBands(bands.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            {bands.length < 12 && <button type="button" className="button ghost" onClick={() => setBands([...bands, { upTo: '', free: '' }])}><Plus />Add a size</button>}
            <small className="muted">Banners bigger than the last size get the last size's free eyelets.</small>
          </div>
        </>
      ) : (
        <p className="muted">Priced per square foot for each customer type under {row.code === 'lamination' ? '"Lamination only"' : '"Plotter Cutting Only"'} in the material list above.</p>
      )}
      <div className="finishing-materials">
        <span className="muted">Offered on (none ticked means every material)</span>
        <div className="finishing-checks">{rules.map((rule) => <label key={rule.code} className="check-label"><input type="checkbox" checked={codes.includes(rule.code)} onChange={() => toggle(rule.code)} />{rule.name}</label>)}</div>
      </div>
      <div className="pricing-actions"><button type="button" className="button primary" disabled={busy || !valid} onClick={save}><Save />{busy ? 'Saving…' : 'Save'}</button></div>
    </article>
  );
}

function PullUpTable({ notify }: { notify: (text: string) => void }) {
  const [rows, setRows] = useState<PullUpPriceRow[]>([]);
  const [draft, setDraft] = useState({ material: 'flexy', level: 'complete', size: '', price: '' });
  const [error, setError] = useState('');
  const load = () => api.pullupPrices<PullUpPriceRow[]>().then(setRows).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  async function save(row: { material: string; level: string; sizeCm: number; pricePesewas: number; active: boolean }) {
    setError('');
    try { await api.savePullupPrice(row); notify('Pull-up price saved'); await load(); } catch (e) { setError(errorText(e)); }
  }
  const [edits, setEdits] = useState<Record<string, string>>({});
  return (
    <section className="rate-editor finishing-studio">
      <div className="rate-editor-head"><div><h3>Pull-up banners</h3><span className="muted">Fixed prices by material, service and size. Add any size or material that is missing.</span></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="grid-table pullup-grid">
        <div className="grid-row grid-head"><span>Material</span><span>Service</span><span className="num">Size</span><span className="num">Price (GH₵)</span><span>Offered</span><span /></div>
        {rows.map((row) => {
          const value = edits[row.id] ?? cedis(row.pricePesewas);
          const dirty = pesewas(value) !== row.pricePesewas;
          return (
            <div className="grid-row" key={row.id}>
              <span>{PULLUP_MATERIALS[row.material]}</span><span>{PULLUP_LEVELS[row.level]}</span><span className="num">{row.sizeCm} cm</span>
              <span className="num"><input type="number" min="1" step="0.01" value={value} onChange={(e) => setEdits({ ...edits, [row.id]: e.target.value })} /></span>
              <label className="sandbox-check"><input type="checkbox" checked={row.active} onChange={(e) => save({ ...row, active: e.target.checked })} /></label>
              <button type="button" className="button ghost" disabled={!dirty || !(Number(value) >= 1)} onClick={() => save({ ...row, pricePesewas: pesewas(value) })}>Save</button>
            </div>
          );
        })}
      </div>
      <form className="pullup-add" onSubmit={(e) => { e.preventDefault(); save({ material: draft.material, level: draft.level, sizeCm: Number(draft.size), pricePesewas: pesewas(draft.price), active: true }).then(() => setDraft({ ...draft, size: '', price: '' })); }}>
        <label>Material<select value={draft.material} onChange={(e) => setDraft({ ...draft, material: e.target.value })}>{Object.entries(PULLUP_MATERIALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Service<select value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value })}>{Object.entries(PULLUP_LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Size (cm)<input required type="number" min="20" max="300" step="1" value={draft.size} onChange={(e) => setDraft({ ...draft, size: e.target.value })} /></label>
        <label>Price (GH₵)<input required type="number" min="1" step="0.01" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></label>
        <button className="button ghost" type="submit"><Plus />Add price</button>
      </form>
    </section>
  );
}

type DtfRow = { size: string; label: string; pricePesewas: number; active: boolean };

function DtfTable({ notify }: { notify: (text: string) => void }) {
  const [rows, setRows] = useState<DtfRow[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const load = () => api.dtfPrices<DtfRow[]>().then(setRows).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  async function save(next: DtfRow[]) {
    setError('');
    try { await api.saveDtfPrices({ prices: next.map(({ size, pricePesewas, active }) => ({ size, pricePesewas, active })) }); notify('DTF prices saved'); setEdits({}); await load(); } catch (e) { setError(errorText(e)); }
  }
  const merged = rows.map((r) => ({ ...r, pricePesewas: edits[r.size] !== undefined ? pesewas(edits[r.size]) : r.pricePesewas }));
  return (
    <section className="rate-editor finishing-studio">
      <div className="rate-editor-head"><div><h3>DTF printing</h3><span className="muted">Price per printed piece. Rolls are 30 cm (A3) or 60 cm (A2) wide, 100 m long.</span></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="grid-table pullup-grid">
        <div className="grid-row grid-head"><span>Size</span><span className="num">Price (GH₵)</span><span>Offered</span></div>
        {merged.map((row) => (
          <div className="grid-row" key={row.size}>
            <span>{row.label}</span>
            <span className="num"><input type="number" min="1" step="0.01" value={edits[row.size] ?? cedis(row.pricePesewas)} onChange={(e) => setEdits({ ...edits, [row.size]: e.target.value })} /></span>
            <label className="sandbox-check"><input type="checkbox" checked={row.active} onChange={(e) => save(merged.map((r) => (r.size === row.size ? { ...r, active: e.target.checked } : r)))} /></label>
          </div>
        ))}
      </div>
      <div className="pricing-actions"><button type="button" className="button primary" disabled={!Object.keys(edits).length || merged.some((r) => !(r.pricePesewas >= 1))} onClick={() => save(merged)}><Save />Save prices</button></div>
    </section>
  );
}

export default function FinishingStudio({ rules, notify }: { rules: Rule[]; notify: (text: string) => void }) {
  const [rows, setRows] = useState<FinishingOptionRow[]>([]);
  const [error, setError] = useState('');
  const load = () => api.finishingOptions<FinishingOptionRow[]>().then(setRows).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  return (
    <>
      <section className="rate-editor finishing-studio">
        <div className="rate-editor-head"><div><h3>Finishing</h3><span className="muted">Extras customers and staff can add to a print. Changes apply to new orders straight away.</span></div></div>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="finishing-cards">{rows.map((row) => <FinishingRow key={`${row.code}-${row.version}`} row={row} rules={rules} onSaved={load} notify={notify} />)}</div>
      </section>
      <PullUpTable notify={notify} />
      <DtfTable notify={notify} />
    </>
  );
}
