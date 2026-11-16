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

export function allowedProductionStages(department: DepartmentCode, stage: ProductionStage): ProductionStage[] {
  return [stage, ...(STAGE_MACHINES[department][stage] ?? [])];
}

// internal_review and client_review are approval gates: whoever resolves one
// (approve forward, or reject back to design) is the same person regardless
// of direction — the designer for internal_review, the secretary for
// client_review. Every other stage is gated by whoever enters it next.
const APPROVAL_GATES = new Set<ProductionStage>(['internal_review', 'client_review']);

const STAGE_ENTRY_PERMISSION: Partial<Record<ProductionStage, Parameters<typeof hasPermission>[1]>> = {
  design: 'jobs.design',
  internal_review: 'jobs.review_internal',
  client_review: 'jobs.review_client',
  convert: 'jobs.produce',
  print: 'jobs.produce',
  finishing: 'jobs.finish',
  produce: 'jobs.produce',
  in_progress: 'jobs.produce',
  deliver: 'jobs.deliver',
};

function resolverStage(stage: ProductionStage, next: ProductionStage): ProductionStage {
  if (APPROVAL_GATES.has(next)) return next;
  if (APPROVAL_GATES.has(stage)) return stage;
  return next;
}

export function permittedProductionStages(department: DepartmentCode, stage: ProductionStage, role: string): ProductionStage[] {
  if (!hasPermission(role, 'operations.read')) return [];
  return allowedProductionStages(department, stage).filter(next => {
    if (next === stage) return true;
    if (role === 'admin') return true;
    if (next === 'cancelled' || next === 'blocked') return hasPermission(role, 'jobs.assign');
    const permission = STAGE_ENTRY_PERMISSION[resolverStage(stage, next)];
    return permission ? hasPermission(role, permission) : false;
  });
}

export function canLeaveProduceStage(checklist: Record<string, boolean>): boolean {
  const entries = Object.values(checklist ?? {});
  return entries.length > 0 && entries.every(Boolean);
}
