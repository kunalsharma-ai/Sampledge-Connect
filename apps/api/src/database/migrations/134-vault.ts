import type { Migration } from './runner.js';

/** Vault (docs/vault.md): folders, per-person file marks, activity and backup preferences. */
export const vaultMigration: Migration = {
  id: '134-vault',
  async up(db) {
    await db
      .collection('vault_folders')
      .createIndexes([{ key: { tenantId: 1, userId: 1, parentId: 1 }, name: 'by_parent' }]);
    await db.collection('vault_marks').createIndexes([
      { key: { tenantId: 1, userId: 1, attachmentId: 1 }, name: 'mark', unique: true },
      { key: { tenantId: 1, userId: 1, folderId: 1 }, name: 'by_folder' },
      { key: { tenantId: 1, userId: 1, openedAt: -1 }, name: 'opened' },
      // Expiry reminders across workspaces.
      {
        key: { expiresOn: 1 },
        name: 'expiry',
        partialFilterExpression: { expiresOn: { $type: 'string' } },
      },
    ]);
    await db
      .collection('vault_activity')
      .createIndexes([
        { key: { tenantId: 1, userId: 1, attachmentId: 1, createdAt: -1 }, name: 'by_file' },
      ]);
    await db.collection('vault_prefs').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'person', unique: true },
      { key: { everyDays: 1 }, name: 'backup_reminders' },
    ]);
    // A person's own uploads across chats and Vault, newest first.
    await db
      .collection('attachments')
      .createIndexes([
        { key: { tenantId: 1, uploaderId: 1, createdAt: -1 }, name: 'by_uploader_recent' },
      ]);
  },
};
