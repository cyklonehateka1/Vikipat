import { hasPermission } from '@vikipat/domain';
import type { ProductionStage } from './entities';

export type DepartmentCode = 'large_format' | 'customization_branding' | 'secretarial';

// Approval gates (internal_review, client_review) only ever move forward on
// approval; rejection is handled by the caller resetting stage to 'design'
// and that gate's status to 'pending' — this table only says what's reachable.
const STAGE_MACHINES: Record<DepartmentCode, Partial<Record<ProductionStage, readonly ProductionStage[]>>> = {
  large_format: {
    intake: ['design', 'blocked', 'cancelled'],
    design: ['internal_review', 'blocked', 'cancelled'],
    internal_review: ['client_review', 'design', 'blocked', 'cancelled'],
    client_review: ['convert', 'design', 'blocked', 'cancelled'],
    convert: ['print', 'blocked', 'cancelled'],
    print: ['finishing', 'deliver', 'blocked', 'cancelled'],
    finishing: ['deliver', 'blocked', 'cancelled'],
    deliver: [],
    blocked: ['design', 'cancelled'],
    cancelled: [],
  },
  customization_branding: {
    intake: ['design', 'blocked', 'cancelled'],
    design: ['internal_review', 'blocked', 'cancelled'],
    internal_review: ['client_review', 'design', 'blocked', 'cancelled'],
    client_review: ['produce', 'design', 'blocked', 'cancelled'],
    produce: ['deliver', 'blocked', 'cancelled'],
    deliver: [],
    blocked: ['design', 'cancelled'],
    cancelled: [],
  },
  secretarial: {
    intake: ['in_progress', 'cancelled'],
    in_progress: ['deliver', 'cancelled'],
    deliver: [],
    cancelled: [],
  },
};

const STAGE_ORDER: readonly ProductionStage[] = ['intake', 'design', 'internal_review', 'client_review', 'convert', 'print', 'finishing', 'produce', 'in_progress', 'deliver'];

// The stages one job will actually pass through, decided when it is released.
export function buildStagePlan(department: DepartmentCode, spec: { needsDesign?: boolean; finishing?: Record<string, unknown> | null }): ProductionStage[] {
  if (department === 'secretarial') return ['in_progress', 'deliver'];
  const plan: ProductionStage[] = spec.needsDesign ? ['design', 'internal_review', 'client_review'] : [];
  if (department === 'large_format') {
    plan.push('convert', 'print');
    if (Object.keys(spec.finishing ?? {}).some(key => key !== 'cuttingMethod')) plan.push('finishing');
  } else plan.push('produce');
  plan.push('deliver');
  return plan;
}

export function allowedProductionStages(department: DepartmentCode, stage: ProductionStage, plan?: readonly ProductionStage[]): ProductionStage[] {
  const targets = STAGE_MACHINES[department][stage] ?? [];
  if (!plan?.length) return [stage, ...targets];
  const keep = (s: ProductionStage) => s === 'blocked' || s === 'cancelled';
  const rank = (s: ProductionStage) => STAGE_ORDER.indexOf(s);
  const out: ProductionStage[] = [];
  for (const next of targets) {
    let resolved: ProductionStage | undefined = next;
    if (stage === 'blocked' && !keep(next)) resolved = plan[0];
    else if (!keep(next) && !plan.includes(next)) resolved = rank(next) > rank(stage) ? plan.find(p => rank(p) > rank(next)) : undefined;
    if (resolved && resolved !== stage && !out.includes(resolved)) out.push(resolved);
  }
  return [stage, ...out];
}

export function permittedProductionStages(department: DepartmentCode, stage: ProductionStage, role: string, plan?: readonly ProductionStage[]): ProductionStage[] {
  if (!hasPermission(role, 'operations.read')) return [];
  return allowedProductionStages(department, stage, plan).filter(next => next !== 'cancelled' || role === 'admin' || hasPermission(role, 'jobs.assign'));
}

// Simplified per-technique templates (no conditional branching on who presses
// transfers/handles finishing — left to the builder per the design doc).
const CHECKLIST_TEMPLATE: Record<string, readonly string[]> = {
  dome: ['print', 'dieCut', 'applyDomeGel'],
  engraving: ['finishing'],
  sublimation: ['printSublimationPaper', 'heatPressTransfer', 'finishing'],
  direct_uv: ['printOnProduct', 'finishing'],
  uvdtf: ['printOnSticker', 'laminate', 'finishing'],
  embroidery: ['digitizeDesign', 'embroider'],
  dtf: ['convertDesign', 'print', 'pressOntoFabric', 'finishing'],
};
export const TECHNIQUES = Object.keys(CHECKLIST_TEMPLATE) as readonly string[];

export function canLeaveProduceStage(technique: string, checklist: Record<string, boolean>): boolean {
  const required = CHECKLIST_TEMPLATE[technique];
  if (!required || required.length === 0) return false;
  return required.every(item => checklist?.[item] === true);
}

export function parsePlan(raw: string): ProductionStage[] | undefined {
  try {
    const plan = JSON.parse(raw || '[]');
    return Array.isArray(plan) && plan.length ? plan : undefined;
  } catch { return undefined; }
}
