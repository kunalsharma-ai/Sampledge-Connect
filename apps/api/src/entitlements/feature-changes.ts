import { ruleWords, type AllocationChange } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import type { FeatureChangeDoc } from '../database/documents.js';
import { newId, type TenantDb } from '../database/tenant-db.js';

/** One feature's change, before the who and when are filled in. */
export type FeatureChangeInput = Pick<
  FeatureChangeDoc,
  'feature' | 'scope' | 'scopeId' | 'scopeName' | 'changes'
> & { note?: string };

/**
 * Keeps who changed which feature, where and when (docs/feature-control.md → History), so the
 * Feature Management dashboard can answer it per feature. The platform audit log keeps its own,
 * tamper-evident record of the same actions.
 */
export async function logFeatureChanges(
  db: TenantDb,
  ctx: TenantContext,
  list: FeatureChangeInput[],
): Promise<void> {
  const rows = list.filter((c) => c.changes.length);
  if (!rows.length) return;
  const me = await db
    .for(ctx.tenantId)
    .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
  const at = new Date();
  await db.featureChanges.insertMany(
    rows.map((c) => ({
      ...c,
      _id: newId(),
      note: c.note ?? '',
      at,
      byId: ctx.userId,
      byName: me?.displayName ?? null,
    })),
  );
}

/** Rule changes of a plan, client or person as history entries, one per feature. */
export const ruleChanges = (
  changes: AllocationChange[],
  where: Pick<FeatureChangeInput, 'scope' | 'scopeId' | 'scopeName' | 'note'>,
): FeatureChangeInput[] =>
  changes.map((c) => ({
    ...where,
    feature: c.feature,
    changes: [{ field: 'Access', before: ruleWords(c.before), after: ruleWords(c.after) }],
  }));

const ACCESS = { on: 'On', locked: 'Locked', off: 'Off' } as const;
const ROLLOUT = {
  live: 'Live',
  beta: 'Beta',
  locked: 'Locked everywhere',
  off: 'Off everywhere',
} as const;

export interface FeatureSettings {
  label: string;
  description: string;
  rollout: keyof typeof ROLLOUT;
  defaultAccess?: keyof typeof ACCESS | null;
  hidden?: boolean;
  mandatory?: boolean;
  order?: number | null;
  addOnPrice: number | null;
}

/** What changed in a feature's own settings, in words. */
export function settingChanges(
  before: FeatureSettings,
  after: Partial<FeatureSettings>,
): FeatureChangeDoc['changes'] {
  const yes = (v: unknown) => (v ? 'Yes' : 'No');
  const rows: [string, string, string | undefined][] = [
    ['Name', before.label, after.label],
    ['Description', before.description || 'None', after.description ?? undefined],
    ['Status', ROLLOUT[before.rollout], after.rollout && ROLLOUT[after.rollout]],
    [
      'When a plan doesn’t mention it',
      ACCESS[before.defaultAccess ?? 'on'],
      after.defaultAccess === undefined ? undefined : ACCESS[after.defaultAccess ?? 'on'],
    ],
    ['Hidden', yes(before.hidden), after.hidden === undefined ? undefined : yes(after.hidden)],
    [
      'Mandatory',
      yes(before.mandatory),
      after.mandatory === undefined ? undefined : yes(after.mandatory),
    ],
    [
      'Add-on price',
      price(before.addOnPrice),
      after.addOnPrice === undefined ? undefined : price(after.addOnPrice),
    ],
    [
      'Place in its module',
      place(before.order),
      after.order === undefined ? undefined : place(after.order),
    ],
  ];
  return rows
    .filter(([, b, a]) => a !== undefined && a !== b && !(b === 'None' && a === ''))
    .map(([field, b, a]) => ({ field, before: b, after: a! || 'None' }));
}
const price = (v: number | null) => (v === null ? 'Not sold alone' : (v / 100).toFixed(2));
const place = (v: number | null | undefined) =>
  v === null || v === undefined ? 'Usual place' : String(v + 1);
