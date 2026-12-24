/**
 * First SampConnect Console admin (docs/console-admin.md → First console admin):
 *
 *   node dist/platform/console-admin-cli.js --email you@company.com --name "Your Name"
 *   (docker: docker compose exec api node dist/platform/console-admin-cli.js --email … --name …)
 *
 * Creates (or promotes) a console account with the Console Admin role and prints a one-time
 * temporary password. Sign in at /console, choose a new password and set up 2-step
 * verification. Add everyone else from the console (Users & identity → Console Admins).
 */
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { MongoClient } from 'mongodb';
import { loadConfig } from '../config/config.js';
import { runMigrations } from '../database/migrations/runner.js';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import { upsertConsoleAccount } from './console-tenant.js';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const email = arg('email');
const name = arg('name') ?? email?.split('@')[0];
const role = (arg('role') ?? 'owner') as 'owner';
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error(
    'Usage: console-admin-cli --email you@company.com --name "Your Name" [--role owner]',
  );
  process.exit(1);
}

const cfg = loadConfig();
const client = await MongoClient.connect(cfg.MONGO_URL);
try {
  const db = client.db(cfg.MONGO_DB);
  await runMigrations(db, () => undefined);
  const temporary = randomBytes(12).toString('base64url');
  const r = await upsertConsoleAccount(db, {
    name: name!,
    email,
    role,
    passwordHash: await argon2.hash(temporary, ARGON2_OPTIONS),
    mustChangePassword: true,
    addedBy: null,
    bootstrap: true,
  });
  if (!r.created) {
    // Existing account: reset its password (and 2-step, for a lost phone) so the person can get
    // back in. Only someone with access to the server can run this.
    await db.collection('users').updateOne({ _id: r.userId, tenantId: r.tenantId } as never, {
      $set: {
        passwordHash: await argon2.hash(temporary, ARGON2_OPTIONS),
        mustChangePassword: true,
        status: 'active',
        mfa: null,
      },
    });
  }
  console.log(
    `\nSampConnect Console account ${r.created ? 'created' : 'updated'} for ${email} (role: ${role}).\n` +
      `Temporary password (shown once): ${temporary}\n\n` +
      `Sign in at <your SampConnect address>/console, choose a new password and set up 2-step verification.\n`,
  );
} finally {
  await client.close();
}
