import { ObjectId, type Db } from 'mongodb';
import { CONSOLE_TENANT_SLUG } from '@sampledge/contracts';

/**
 * SampConnect Console accounts live in their own reserved tenant (docs/console-admin.md →
 * Console accounts): they sign in only at /console, can't open any workspace, and workspace
 * accounts can't sign in to the console.
 */
export async function ensureConsoleTenant(
  db: Db,
): Promise<{ tenantId: string; workspaceId: string }> {
  const tenants = db.collection<{ _id: string; slug: string; kind?: string }>('tenants');
  await tenants.updateOne(
    { slug: CONSOLE_TENANT_SLUG },
    {
      $setOnInsert: {
        _id: new ObjectId().toHexString(),
        slug: CONSOLE_TENANT_SLUG,
        name: 'SampConnect Console',
        status: 'active',
        plan: 'enterprise',
        branding: null,
        dataPlacement: 'shared',
        createdAt: new Date(),
      },
      $set: { kind: 'console' },
    },
    { upsert: true },
  );
  const tenant = (await tenants.findOne({ slug: CONSOLE_TENANT_SLUG }))!;
  const workspaces = db.collection<{ _id: string; tenantId: string; slug: string }>('workspaces');
  await workspaces.updateOne(
    { tenantId: tenant._id, slug: 'main' },
    {
      $setOnInsert: {
        _id: new ObjectId().toHexString(),
        tenantId: tenant._id,
        name: 'SampConnect Console',
        slug: 'main',
        isDefault: true,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  const ws = (await workspaces.findOne({ tenantId: tenant._id, slug: 'main' }))!;
  return { tenantId: tenant._id, workspaceId: ws._id };
}

/**
 * Creates (or updates the role of) a console account. `passwordHash` is an argon2 hash; when
 * `mustChangePassword` the person chooses a new password at their first console sign-in.
 */
export async function upsertConsoleAccount(
  db: Db,
  input: {
    name: string;
    email: string;
    role: 'owner' | 'admin' | 'billing' | 'support' | 'moderator';
    passwordHash: string;
    mustChangePassword: boolean;
    addedBy: string | null;
    bootstrap?: boolean;
  },
): Promise<{ tenantId: string; userId: string; adminId: string; created: boolean }> {
  const { tenantId, workspaceId } = await ensureConsoleTenant(db);
  const email = input.email.trim().toLowerCase();
  const users = db.collection<{ _id: string; tenantId: string; email: string }>('users');
  let user = await users.findOne({ tenantId, email });
  let created = false;
  if (!user) {
    const now = new Date();
    const _id = new ObjectId().toHexString();
    await users.insertOne({
      _id,
      tenantId,
      email,
      passwordHash: input.passwordHash,
      mustChangePassword: input.mustChangePassword,
      passwordChangedAt: null,
      displayName: input.name,
      title: 'SampConnect team',
      status: 'active',
      createdAt: now,
    } as never);
    await db.collection('memberships').insertOne({
      _id: new ObjectId().toHexString(),
      tenantId,
      userId: _id,
      workspaceId,
      role: 'member',
      createdAt: now,
    } as never);
    user = { _id, tenantId, email };
    created = true;
  }
  const admins = db.collection<{ _id: string; tenantId: string; userId: string }>(
    'platform_admins',
  );
  await admins.updateOne(
    { tenantId, userId: user._id },
    {
      $set: { role: input.role, email },
      $setOnInsert: {
        _id: new ObjectId().toHexString(),
        addedAt: new Date(),
        addedBy: input.addedBy,
        ...(input.bootstrap ? { bootstrap: true } : {}),
      },
    },
    { upsert: true },
  );
  const row = (await admins.findOne({ tenantId, userId: user._id }))!;
  return { tenantId, userId: user._id, adminId: row._id, created };
}
