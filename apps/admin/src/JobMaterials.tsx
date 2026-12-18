import { useEffect, useState } from 'react';
import { convertQuantity, sameUnit, unitChoices } from '@vikipat/domain';
import { ApiError, api } from './api';

type Roll = { id: string; label: string; remainingMetres: number };
type Material = { id: string; name: string; unit: string; kind: 'roll' | 'count'; category?: string; serviceCode?: string | null; rollWidthInches?: number | null; stockQuantity: number; rolls?: Roll[] };
type Line = { id: string; materialName: string; quantity: number; wastedQuantity: number; wasteReason: string; wasteNote: string; unit: string; enteredUnit?: string | null; enteredQuantity?: number | null; enteredWastedQuantity?: number | null; recordedBy: string; createdAt: string; fitWarning?: string; fitBypassed?: boolean };

export const WASTE_LABELS: Record<string, string> = { misprint: 'Misprint', cutting_error: 'Cutting error', machine_fault: 'Machine fault', damaged_roll: 'Damaged roll', other: 'Other' };
const blank = { materialId: '', rollId: '', quantity: '', unit: '', wasted: '', reason: '', note: '' };
const SHARED_STOCK: Record<string, string> = { 'cutting-sav': 'sav-sticker', 'cutting-tsav': 'transparent-sav' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Printed length of one DTF piece in inches; A4 and A3 go on the 30 cm film, A2 and A1 on the 60 cm.
const DTF_LENGTH: Record<string, number> = { A4: 11.3, A3: 16, A2: 22.7, A1: 32.5 };
export const dtfFilm = (size: string | undefined, quantity: number) => (size && DTF_LENGTH[size] && quantity > 0 ? Math.round(DTF_LENGTH[size] * 0.0254 * quantity * 100) / 100 : null);

export function JobMaterials({ jobId, serviceCode, jobTitle, materials, canRecord, onChange, dtfSize, quantity, locked }: { jobId: string; serviceCode: string; jobTitle: string; materials: Material[]; canRecord: boolean; onChange: () => void; dtfSize?: string; quantity?: number; locked?: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fitIssue, setFitIssue] = useState('');
  const [removing, setRemoving] = useState('');
  const load = () => api.jobConsumption<Line[]>(jobId).then(setLines).catch(() => setLines([]));
  useEffect(() => { setForm(blank); setError(''); setFitIssue(''); load(); }, [jobId]);

  // The material was chosen on the order, so staff only choose which roll to cut from.
  const stockLines = materials.filter((m) => m.kind === 'roll' && m.serviceCode === (SHARED_STOCK[serviceCode] ?? serviceCode));
  const rollChoices = stockLines.flatMap((m) => (m.rolls || []).map((r) => ({ ...r, material: m }))).sort((a, b) => (a.material.rollWidthInches || 0) - (b.material.rollWidthInches || 0) || a.label.localeCompare(b.label));
  const rolled = stockLines.length > 0;
  const choice = rollChoices.find((r) => r.id === form.rollId);
  const material = rolled ? choice?.material : materials.find((m) => m.id === form.materialId);
  const unit = material ? (unitChoices(material.unit).includes(form.unit) ? form.unit : material.unit) : '';
  const inStock = (value: string) => (material && Number(value) > 0 ? convertQuantity(Number(value), unit, material.unit) : null);
  const usedInStock = inStock(form.quantity);
  const wasted = Number(form.wasted) || 0;
  const filmMetres = serviceCode === 'dtf' ? dtfFilm(dtfSize, quantity || 0) : null;
  const wideRoll = dtfSize === 'A2' || dtfSize === 'A1';
  useEffect(() => {
    if (filmMetres == null) return;
    const suited = rollChoices.find((r) => (r.material.rollWidthInches || 0) > 15 === wideRoll);
    setForm((f) => ({ ...f, quantity: f.quantity || String(filmMetres), rollId: f.rollId || suited?.id || '' }));
  }, [jobId, filmMetres, rollChoices.length]);

  const remove = async (id: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await api.removeJobConsumption(jobId, id); setRemoving(''); await load(); onChange(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove'); } finally { setBusy(false); }
  };
  const save = async (bypassFit = false) => {
    if (!material || busy) return;
    setBusy(true); setError('');
    try {
      await api.logJobConsumption(jobId, { materialItemId: material.id, ...(form.rollId ? { rollId: form.rollId } : {}), quantity: Number(form.quantity), unit, ...(wasted > 0 ? { wastedQuantity: wasted, wasteReason: form.reason, wasteNote: form.note } : {}), ...(bypassFit ? { bypassFit: true } : {}) });
      setForm(blank); setFitIssue(''); await load(); onChange();
    } catch (err) {
      const body = err instanceof ApiError ? (err.body as { fitWarning?: string } | undefined) : undefined;
      if (body?.fitWarning) setFitIssue(err instanceof Error ? err.message : 'This roll does not suit the job'); else setError(err instanceof Error ? err.message : 'Could not save');
    } finally { setBusy(false); }
  };
  return <div className="job-note-box job-materials">
    <h3>Materials used</h3>
    {rolled && <p className="muted">Printed on {jobTitle}. Choose the roll you cut this job from.{filmMetres != null && ` This job needs about ${filmMetres} m of film.`}</p>}
    {lines.length ? <ul>{lines.map((l) => <li key={l.id}>{l.materialName}: {l.enteredUnit && l.enteredQuantity != null ? `${l.enteredQuantity} ${l.enteredUnit} (${l.quantity} ${l.unit})` : `${l.quantity} ${l.unit}`} used{l.wastedQuantity > 0 ? `, ${l.enteredUnit && l.enteredWastedQuantity != null ? `${l.enteredWastedQuantity} ${l.enteredUnit} (${l.wastedQuantity} ${l.unit})` : `${l.wastedQuantity} ${l.unit}`} wasted (${WASTE_LABELS[l.wasteReason] || l.wasteReason}${l.wasteNote ? `: ${l.wasteNote}` : ''})` : ''}. Chosen by {l.recordedBy}, {when(l.createdAt)}{l.fitBypassed ? ` (warning ignored: roll ${l.fitWarning === 'too_small' ? 'too narrow' : 'wider than needed'})` : ''}{canRecord && !locked && (removing === l.id
      ? <> <button type="button" className="button ghost" disabled={busy} onClick={() => remove(l.id)}>Remove for good</button> <button type="button" className="button ghost" onClick={() => setRemoving('')}>Keep</button></>
      : <> <button type="button" className="button ghost" onClick={() => setRemoving(l.id)}>Remove</button></>)}</li>)}</ul> : <p className="muted">Nothing recorded yet. The job cannot leave production until the materials used are recorded.</p>}
    {error && <div className="alert" role="alert">{error}</div>}
    {fitIssue && <div className="alert" role="alert">{fitIssue} <button type="button" className="button ghost" disabled={busy} onClick={() => save(true)}>Use this roll anyway</button></div>}
    {canRecord && <form onSubmit={(e) => { e.preventDefault(); save(false); }}>
      {rolled
        ? <label>Roll<select required data-msg="Choose the roll used" value={form.rollId} onChange={(e) => { setForm({ ...form, rollId: e.target.value }); setFitIssue(''); }}><option value="">Choose roll</option>{rollChoices.map((r) => <option key={r.id} value={r.id}>{r.material.rollWidthInches} in wide · {r.label} · {r.remainingMetres} m left</option>)}</select></label>
        : <label>Material<select required data-msg="Choose the material used" value={form.materialId} onChange={(e) => setForm({ ...blank, materialId: e.target.value })}><option value="">Choose material</option>{materials.filter((m) => m.kind === 'count' && m.category !== 'ink' && m.category !== 'machine').map((m) => <option key={m.id} value={m.id}>{m.name} ({m.stockQuantity} {m.unit} left)</option>)}</select></label>}
      <div className="qty-row">
        <label>Quantity used<input required type="number" min="0.01" step="0.01" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
        <label>Unit<select disabled={!material} aria-label="Unit" value={unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>{material ? unitChoices(material.unit).map((u) => <option key={u} value={u}>{u}</option>) : <option value="">Choose material</option>}</select></label>
      </div>
      <label>Quantity wasted{unit ? ` (${unit})` : ''}<input type="number" min="0" step="0.01" placeholder="0" value={form.wasted} onChange={(e) => setForm({ ...form, wasted: e.target.value })} /></label>
      {material && !sameUnit(unit, material.unit) && usedInStock != null && <p className="muted">Taken from stock as {Math.round(usedInStock * 100) / 100} {material.unit}{wasted > 0 ? ` plus ${Math.round((inStock(form.wasted) ?? 0) * 100) / 100} ${material.unit} wasted` : ''}.</p>}
      {wasted > 0 && <>
        <label>Reason for wastage<select required data-msg="Choose why it was wasted" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}><option value="">Choose reason</option>{Object.entries(WASTE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Note (optional)<input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
      </>}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Record materials'}</button>
    </form>}
  </div>;
}
