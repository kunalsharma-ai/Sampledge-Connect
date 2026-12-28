import { Injectable } from '@nestjs/common';
import {
  DEFAULT_SECURITY_POLICY,
  SecurityPolicySchema,
  WorkspaceSecurityPolicySchema,
  effectivePolicy,
  type SecurityPolicy,
  type WorkspaceSecurityPolicy,
} from '@sampledge/contracts';
import { TenantDb } from '../database/tenant-db.js';
import { securityStore } from './store.js';

const CACHE_MS = 5000;

/** The platform's security policy, and what each workspace made stricter (docs/security.md). */
@Injectable()
export class SecuritySettings {
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  constructor(private readonly db: TenantDb) {}

  private get col() {
    return securityStore(this.db).settings;
  }

  private async read<T>(id: string, make: (raw: unknown) => T): Promise<T> {
    const hit = this.cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
    const value = make((await this.col.findOne({ _id: id }))?.policy ?? {});
    this.cache.set(id, { at: Date.now(), value });
    return value;
  }

  platform(): Promise<SecurityPolicy> {
    return this.read('platform', (raw) => {
      const r = SecurityPolicySchema.safeParse(raw);
      return r.success ? r.data : DEFAULT_SECURITY_POLICY;
    });
  }
  workspace(tenantId: string): Promise<WorkspaceSecurityPolicy> {
    return this.read(tenantId, (raw) => {
      const r = WorkspaceSecurityPolicySchema.safeParse(raw);
      return r.success ? r.data : WorkspaceSecurityPolicySchema.parse({});
    });
  }
  async for(tenantId: string | null): Promise<SecurityPolicy> {
    const p = await this.platform();
    return tenantId ? effectivePolicy(p, await this.workspace(tenantId)) : p;
  }

  async save(id: string, policy: SecurityPolicy | WorkspaceSecurityPolicy, by: string) {
    await this.col.updateOne(
      { _id: id },
      { $set: { policy, updatedAt: new Date(), updatedBy: by } },
      { upsert: true },
    );
    this.cache.clear();
  }
}
