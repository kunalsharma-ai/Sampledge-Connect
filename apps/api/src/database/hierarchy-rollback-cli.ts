/**
 * Puts the hierarchy back as it was before migration 151 (docs/hierarchy.md → Going back):
 *
 *   node dist/database/hierarchy-rollback-cli.js --yes
 *   (docker: docker compose run --rm api node dist/database/hierarchy-rollback-cli.js --yes)
 *
 * Stop the API first, run this, then start the version from before the update. It doesn't run
 * the migrations, so nothing is applied again.
 */
import { MongoClient } from 'mongodb';
import { loadConfig } from '../config/config.js';
import { rollbackHierarchy } from './migrations/151-universal-hierarchy.js';

if (!process.argv.includes('--yes')) {
  console.error('Stop the API, then run again with --yes to put the old limits and roles back.');
  process.exit(1);
}
const cfg = loadConfig();
const client = await MongoClient.connect(cfg.MONGO_URL);
try {
  const r = await rollbackHierarchy(client.db(cfg.MONGO_DB));
  console.log(
    `Done: ${r.restored} records put back, ${r.closed} archived organizations stay closed.`,
  );
} finally {
  await client.close();
}
