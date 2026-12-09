import { useEffect, useState } from 'react';
import { ApiError, api } from './api';

type Roll = { id: string; label: string; remainingMetres: number };
type Material = { id: string; name: string; unit: string; kind: 'roll' | 'count'; serviceCode?: string | null; rollWidthInches?: number | null; stockQuantity: number; rolls?: Roll[] };
type Line = { id: string; materialName: string; quantity: number; wastedQuantity: number; wasteReason: string; wasteNote: string; unit: string; recordedBy: string; createdAt: string; fitWarning?: string; fitBypassed?: boolean };

export const WASTE_LABELS: Record<string, string> = { misprint: 'Misprint', cutting_error: 'Cutting error', machine_fault: 'Machine fault', damaged_roll: 'Damaged roll', other: 'Other' };
const blank = { materialId: '', rollId: '', quantity: '', wasted: '', reason: '', note: '' };
const SHARED_STOCK: Record<string, string> = { 'cutting-sav': 'sav-sticker', 'cutting-tsav': 'transparent-sav' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function JobMaterials({ jobId, serviceCode, jobTitle, materials, canRecord, onChange }: { jobId: string; serviceCode: string; jobTitle: string; materials: Material[]; canRecord: boolean; onChange: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fitIssue, setFitIssue] = useState('');
  const load = () => api.jobConsumption<Line[]>(jobId).then(setLines).catch(() => setLines([]));
  useEffect(() => { setForm(blank); setError(''); setFitIssue(''); load(); }, [jobId]);

  // The material was chosen on the order, so staff only choose which roll to cut from.
  const stockLines = materials.filter((m) => m.kind === 'roll' && m.serviceCode === (SHARED_STOCK[serviceCode] ?? serviceCode));
  const rollChoices = stockLines.flatMap((m) => (m.rolls || []).map((r) => ({ ...r, material: m }))).sort((a, b) => (a.material.rollWidthInches || 0) - (b.material.rollWidthInches || 0) || a.label.localeCompare(b.label));
  const rolled = stockLines.length > 0;
  const choice = rollChoices.find((r) => r.id === form.rollId);
  const material = rolled ? choice?.material : materials.find((m) => m.id === form.materialId);
  const wasted = Number(form.wasted) || 0;

  const save = async (bypassFit = false) => {
    if (!material || busy) return;
    setBusy(true); setError('');
    try {
      await api.logJobConsumption(jobId, { materialItemId: material.id, ...(form.rollId ? { rollId: form.rollId } : {}), quantity: Number(form.quantity), unit: material.unit, ...(wasted > 0 ? { wastedQuantity: wasted, wasteReason: form.reason, wasteNote: form.note } : {}), ...(bypassFit ? { bypassFit: true } : {}) });
      setForm(blank); setFitIssue(''); await load(); onChange();
    } catch (err) {
      const body = err instanceof ApiError ? (err.body as { fitWarning?: string } | undefined) : undefined;
      if (body?.fitWarning) setFitIssue(err instanceof Error ? err.message : 'This roll does not suit the job'); else setError(err instanceof Error ? err.message : 'Could not save');
    } finally { setBusy(false); }
  };
  return <div className="job-note-box job-materials">
    <h3>Materials used</h3>
    {rolled && <p className="muted">Printed on {jobTitle}. Choose the roll you cut this job from.</p>}
    {lines.length ? <ul>{lines.map((l) => <li key={l.id}>{l.materialName}: {l.quantity} {l.unit} used{l.wastedQuantity > 0 ? `, ${l.wastedQuantity} ${l.unit} wasted (${WASTE_LABELS[l.wasteReason] || l.wasteReason}${l.wasteNote ? `: ${l.wasteNote}` : ''})` : ''}. Chosen by {l.recordedBy}, {when(l.createdAt)}{l.fitBypassed ? ` (warning ignored: roll ${l.fitWarning === 'too_small' ? 'too narrow' : 'wider than needed'})` : ''}</li>)}</ul> : <p className="muted">Nothing recorded yet. The job cannot leave production until the materials used are recorded.</p>}
    {error && <div className="alert" role="alert">{error}</div>}
    {fitIssue && <div className="alert" role="alert">{fitIssue} <button type="button" className="button ghost" disabled={busy} onClick={() => save(true)}>Use this roll anyway</button></div>}
    {canRecord && <form onSubmit={(e) => { e.preventDefault(); save(false); }}>
      {rolled
        ? <label>Roll<select required data-msg="Choose the roll used" value={form.rollId} onChange={(e) => { setForm({ ...form, rollId: e.target.value }); setFitIssue(''); }}><option value="">Choose roll</option>{rollChoices.map((r) => <option key={r.id} value={r.id}>{r.material.rollWidthInches} in wide · {r.label} · {r.remainingMetres} m left</option>)}</select></label>
        : <label>Material<select required data-msg="Choose the material used" value={form.materialId} onChange={(e) => setForm({ ...blank, materialId: e.target.value })}><option value="">Choose material</option>{materials.filter((m) => m.kind === 'count').map((m) => <option key={m.id} value={m.id}>{m.name} ({m.stockQuantity} {m.unit} left)</option>)}</select></label>}
      <label>Quantity used{material ? ` (${material.unit})` : ''}<input required type="number" min="0.01" step="0.01" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
      <label>Quantity wasted<input type="number" min="0" step="0.01" placeholder="0" value={form.wasted} onChange={(e) => setForm({ ...form, wasted: e.target.value })} /></label>
      {wasted > 0 && <>
        <label>Reason for wastage<select required data-msg="Choose why it was wasted" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}><option value="">Choose reason</option>{Object.entries(WASTE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Note (optional)<input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
      </>}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Record materials'}</button>
    </form>}
  </div>;
}
