import {
  DEFAULT_PASSWORD_POLICY,
  passwordProblem,
  type PasswordPolicy,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantDb } from '../database/tenant-db.js';

/** SampConnect's password rules for every organization (Console → Security). */
export async function passwordPolicy(db: TenantDb): Promise<PasswordPolicy> {
  const d = await db.platformSettings.findOne({ _id: 'password_policy' });
  return { ...DEFAULT_PASSWORD_POLICY, ...(d?.passwordPolicy ?? {}) };
}

/** Wherever someone chooses a password: refuses one the rules don't allow. */
export async function assertPasswordAllowed(db: TenantDb, password: string): Promise<void> {
  const problem = passwordProblem(password, await passwordPolicy(db));
  if (problem) throw new AppError('VALIDATION_FAILED', problem, { reason: 'password_policy' });
}
