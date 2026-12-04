import { cedisFromPesewas } from '../../lib/format';
import { freeEyelets } from '../../lib/finishing';
import { PrintMaterial } from '../../types/pricing';
import { Stepper } from '../Primitives';

export type FinishingPick = { lamination: boolean; cutting: boolean; eyelets: number };
export const noFinishing: FinishingPick = { lamination: false, cutting: false, eyelets: 0 };

/** Optional extras for the chosen material: lamination, cutting and eyelets. */
export function FinishingGroup({
  material,
  pick,
  setPick,
  areaPerPiece,
}: {
  material?: PrintMaterial;
  pick: FinishingPick;
  setPick: (next: FinishingPick) => void;
  areaPerPiece: number | null;
}) {
  const rules = material?.finishing;
  if (!rules || !(rules.lamination || rules.cutting || rules.eyelets)) return null;
  const minFree = rules.eyelets ? Math.min(...rules.eyelets.freeBands.map((band) => band.free)) : 0;
  const free = rules.eyelets && areaPerPiece !== null ? freeEyelets(rules, areaPerPiece) : minFree;

  return (
    <fieldset className="print-fieldset print-group">
      <legend className="print-group-title">Finishing</legend>
      <div className="print-presets finishing-list">
        {rules.lamination && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.lamination} onChange={(e) => setPick({ ...pick, lamination: e.target.checked })} />
            <span className="print-preset-name">Lamination</span>
            <span className="print-preset-dims">{cedisFromPesewas(rules.lamination.ratePesewasPerSqFt)} per sq ft</span>
          </label>
        )}
        {rules.eyelets && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.eyelets > 0} onChange={(e) => setPick({ ...pick, eyelets: e.target.checked ? Math.max(free, 1) : 0 })} />
            <span className="print-preset-name">Eyelets</span>
            <span className="print-preset-dims">{minFree} free, then {cedisFromPesewas(rules.eyelets.extraPesewasEach)} each</span>
          </label>
        )}
        {rules.eyelets && pick.eyelets > 0 && (
          <div className="print-qty">
            <span className="print-qty-label">
              Eyelets on each piece
              <span className="print-qty-note">
                {free} free{areaPerPiece === null ? ' (more on bigger sizes)' : ' at this size'}, then {cedisFromPesewas(rules.eyelets.extraPesewasEach)} each
              </span>
            </span>
            <Stepper
              value={pick.eyelets}
              max={500}
              label="eyelets"
              onStep={(delta) => setPick({ ...pick, eyelets: Math.min(500, Math.max(1, pick.eyelets + delta)) })}
              onSet={(value) => setPick({ ...pick, eyelets: Math.min(500, Math.max(1, value)) })}
            />
          </div>
        )}
        {rules.cutting && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.cutting} onChange={(e) => setPick({ ...pick, cutting: e.target.checked })} />
            <span className="print-preset-name">Cutting</span>
            <span className="print-preset-dims">{cedisFromPesewas(rules.cutting.ratePesewasPerSqFt)} per sq ft</span>
          </label>
        )}
      </div>
    </fieldset>
  );
}
