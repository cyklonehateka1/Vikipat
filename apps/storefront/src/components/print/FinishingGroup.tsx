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
  const free = rules.eyelets && areaPerPiece !== null ? freeEyelets(rules, areaPerPiece) : 0;

  return (
    <fieldset className="print-fieldset print-group">
      <legend className="print-group-title">Finishing</legend>
      <div className="print-presets">
        {rules.lamination && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.lamination} onChange={(e) => setPick({ ...pick, lamination: e.target.checked })} />
            <span className="print-preset-name">Lamination</span>
            <span className="print-preset-dims">A protective film over the print</span>
          </label>
        )}
        {rules.cutting && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.cutting} onChange={(e) => setPick({ ...pick, cutting: e.target.checked })} />
            <span className="print-preset-name">Cutting</span>
            <span className="print-preset-dims">We cut it to shape for you</span>
          </label>
        )}
        {rules.eyelets && (
          <label className="print-preset">
            <input type="checkbox" checked={pick.eyelets > 0} onChange={(e) => setPick({ ...pick, eyelets: e.target.checked ? Math.max(free, 1) : 0 })} />
            <span className="print-preset-name">Eyelets</span>
            <span className="print-preset-dims">Metal rings for hanging</span>
          </label>
        )}
      </div>
      {rules.eyelets && pick.eyelets > 0 && (
        <div className="print-qty">
          <span className="print-qty-label">
            Eyelets on each piece
            <span className="print-qty-note">
              {free} free at this size, then {cedisFromPesewas(rules.eyelets.extraPesewasEach)} each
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
    </fieldset>
  );
}
