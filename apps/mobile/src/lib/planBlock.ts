import { isPlanBlock, type PlanBlockDetails } from '@sampledge/contracts';
import { Emitter } from './emitter';

/**
 * The server refused something because of the person's plan (docs/entitlements.md). The
 * transport reports it here and <PlanBlockAlert> shows the upgrade prompt.
 */
export const planBlocks = new Emitter<{ block: { message: string; details: PlanBlockDetails } }>();

export function reportPlanBlock(message: string, details: unknown): void {
  if (isPlanBlock(details)) planBlocks.emit('block', { message, details });
}
