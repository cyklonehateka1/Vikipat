import React from 'react';

export type FinishingOptionRow = {
  code: 'lamination' | 'cutting' | 'eyelets';
  name: string;
  active: boolean;
  version?: number;
  serviceCodes: string[];
  ratePesewasPerSqFt?: number;
  extraPesewasEach?: number;
  freeBands?: { upToSqFt: number; free: number }[];
};
export type PullUpPriceRow = { id: string; material: 'flexy' | 'pvc'; level: 'complete' | 'print_fix' | 'machine_only'; sizeCm: number; pricePesewas: number; active: boolean };
export type FinishingPick = { lamination: boolean; cutting: boolean; cuttingMethod: '' | 'manual' | 'machine'; eyelets: string };

export const noFinishing: FinishingPick = { lamination: false, cutting: false, cuttingMethod: '', eyelets: '' };
export const PULLUP_MATERIALS = { flexy: 'Flexy', pvc: 'PVC / Ashback' } as const;
export const PULLUP_LEVELS = { complete: 'Complete (we design, machine and fix)', print_fix: 'Printing and fixing (own design)', machine_only: 'Machine only' } as const;

const cedis = (pesewas: number) => 'GH₵ ' + (pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const offeredFinishing = (rows: FinishingOptionRow[], serviceCode: string) =>
  rows.filter((row) => row.active && (!row.serviceCodes.length || row.serviceCodes.includes(serviceCode)));

/** The finishing part of an order line, or nothing when none is ticked. */
export function finishingBody(pick: FinishingPick, offered: FinishingOptionRow[]) {
  const has = (code: FinishingOptionRow['code']) => offered.some((row) => row.code === code);
  const body = {
    ...(pick.lamination && has('lamination') ? { lamination: true } : {}),
    ...(pick.cutting && has('cutting') ? { cutting: true, ...(pick.cuttingMethod ? { cuttingMethod: pick.cuttingMethod } : {}) } : {}),
    ...(Number(pick.eyelets) >= 1 && has('eyelets') ? { eyelets: Math.floor(Number(pick.eyelets)) } : {}),
  };
  return Object.keys(body).length ? body : undefined;
}

type Saved = {
  lamination?: { pesewas: number };
  cutting?: { pesewas: number };
  cuttingMethod?: string;
  eyelets?: { requested: number; free: number; extra: number; pesewas: number };
};

/** One line of words for a saved line's finishing, for receipts and the job panel. */
export function describeFinishing(saved: Saved | undefined) {
  if (!saved) return '';
  const parts: string[] = [];
  if (saved.lamination) parts.push('Lamination');
  if (saved.cutting) parts.push(`Cutting${saved.cuttingMethod ? ` (${saved.cuttingMethod})` : ' (method not chosen)'}`);
  if (saved.eyelets) parts.push(`${saved.eyelets.requested} eyelets${saved.eyelets.extra ? `, ${saved.eyelets.extra} extra each` : `, all free`}`);
  return parts.join(' · ');
}

export function FinishingFields({ offered, pick, onChange, staff }: { offered: FinishingOptionRow[]; pick: FinishingPick; onChange: (next: FinishingPick) => void; staff: boolean }) {
  if (!offered.length) return null;
  const find = (code: FinishingOptionRow['code']) => offered.find((row) => row.code === code);
  const lamination = find('lamination');
  const cutting = find('cutting');
  const eyelets = find('eyelets');
  return (
    <fieldset className="finishing-fields">
      <legend>Finishing</legend>
      <div className="finishing-grid">
        {lamination && (
          <label className="check-label"><input type="checkbox" checked={pick.lamination} onChange={(e) => onChange({ ...pick, lamination: e.target.checked })} /><span className="check-text">Lamination<small>{cedis(lamination.ratePesewasPerSqFt ?? 0)} per sq ft</small></span></label>
        )}
        {cutting && (
          <div className="finishing-item">
            <label className="check-label"><input type="checkbox" checked={pick.cutting} onChange={(e) => onChange({ ...pick, cutting: e.target.checked, cuttingMethod: e.target.checked ? pick.cuttingMethod : '' })} /><span className="check-text">Cutting<small>{cedis(cutting.ratePesewasPerSqFt ?? 0)} per sq ft</small></span></label>
            {staff && pick.cutting && (
              <label>Cutting method<select value={pick.cuttingMethod} onChange={(e) => onChange({ ...pick, cuttingMethod: e.target.value as FinishingPick['cuttingMethod'] })}><option value="">Choose later</option><option value="manual">Manual cut</option><option value="machine">Machine cut</option></select></label>
            )}
          </div>
        )}
        {eyelets && (
          <div className="finishing-item">
            <label className="check-label"><input type="checkbox" checked={pick.eyelets !== ''} onChange={(e) => onChange({ ...pick, eyelets: e.target.checked ? '4' : '' })} /><span className="check-text">Eyelets<small>Extra eyelets {cedis(eyelets.extraPesewasEach ?? 0)} each</small></span></label>
            {pick.eyelets !== '' && (
              <label>Eyelets on each piece<input type="number" min="1" max="500" step="1" value={pick.eyelets} onChange={(e) => onChange({ ...pick, eyelets: e.target.value })} />
                <small>Free by size: {(eyelets.freeBands ?? []).map((band) => `up to ${band.upToSqFt} sq ft ${band.free}`).join(', ')}</small>
              </label>
            )}
          </div>
        )}
      </div>
    </fieldset>
  );
}

/** Material, service level and size for a pull-up banner, from the active prices. */
export function PullUpFields({ prices, material, level, size, onChange }: { prices: PullUpPriceRow[]; material: string; level: string; size: string; onChange: (next: { pullupMaterial: string; pullupLevel: string; pullupSize: string }) => void }) {
  const active = prices.filter((p) => p.active);
  const materials = [...new Set(active.map((p) => p.material))];
  const levels = [...new Set(active.filter((p) => p.material === material).map((p) => p.level))];
  const sizes = active.filter((p) => p.material === material && p.level === level);
  const set = (patch: Partial<{ pullupMaterial: string; pullupLevel: string; pullupSize: string }>) => onChange({ pullupMaterial: material, pullupLevel: level, pullupSize: size, ...patch });
  return (
    <div className="form-grid three">
      <label>Material<select required value={material} onChange={(e) => set({ pullupMaterial: e.target.value, pullupLevel: '', pullupSize: '' })}><option value="">Choose material</option>{materials.map((m) => <option key={m} value={m}>{PULLUP_MATERIALS[m]}</option>)}</select></label>
      <label>Service<select required value={level} disabled={!material} onChange={(e) => set({ pullupLevel: e.target.value, pullupSize: '' })}><option value="">Choose service</option>{levels.map((l) => <option key={l} value={l}>{PULLUP_LEVELS[l]}</option>)}</select></label>
      <label>Size<select required value={size} disabled={!level} onChange={(e) => set({ pullupSize: e.target.value })}><option value="">Choose size</option>{sizes.map((p) => <option key={p.id} value={p.sizeCm}>{p.sizeCm} cm · {cedis(p.pricePesewas)}</option>)}</select></label>
    </div>
  );
}
