import { hasPermission } from '@vikipat/domain';
import type { ProductionStage } from './entities';

// TEMPORARY: minimal renamed-key version of the old flat machine, kept only
// compiling until Task 5 replaces this whole file with the real
// department-aware stage machines (STAGE_MACHINES, canLeaveProduceStage).
const NEXT_STAGES: Record<ProductionStage, readonly ProductionStage[]> = {
  intake: ['design', 'blocked', 'cancelled'],
  design: ['internal_review', 'client_review', 'blocked', 'cancelled'],
  internal_review: ['design', 'client_review', 'blocked', 'cancelled'],
  client_review: ['convert', 'design', 'blocked', 'cancelled'],
  convert: ['print', 'blocked', 'cancelled'],
  print: ['finishing', 'convert', 'blocked', 'cancelled'],
  finishing: ['deliver', 'print', 'blocked', 'cancelled'],
  deliver: [],
  produce: [],
  in_progress: [],
  blocked: ['design', 'cancelled'],
  cancelled: [],
};

export function allowedProductionStages(stage: ProductionStage): ProductionStage[] {
  return [stage, ...(NEXT_STAGES[stage] ?? [])];
}

export function permittedProductionStages(stage: ProductionStage, role: string): ProductionStage[] {
  if (!hasPermission(role, 'operations.read')) return [];
  return allowedProductionStages(stage).filter(next => {
    if (next === stage || role === 'admin') return true;
    if (next === 'cancelled') return false;
    if (['intake', 'design', 'internal_review'].includes(stage) || (stage === 'client_review' && next === 'design')) return hasPermission(role, 'jobs.design');
    if (['client_review', 'convert'].includes(stage)) return hasPermission(role, 'jobs.produce');
    if (stage === 'print') return hasPermission(role, 'jobs.note');
    if (stage === 'finishing') return hasPermission(role, 'jobs.deliver');
    return false;
  });
}
