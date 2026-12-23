import { describe, expect, it } from 'vitest';
import {
  CreateVaultFolderSchema,
  VaultFilesQuerySchema,
  vaultExpiryState,
  vaultPath,
} from './vault.js';

describe('Vault (docs/vault.md)', () => {
  it('says where a document stands against its end date', () => {
    expect(vaultExpiryState(null, '2026-12-23')).toBe('none');
    expect(vaultExpiryState('2026-12-22', '2026-12-23')).toBe('expired');
    expect(vaultExpiryState('2026-12-23', '2026-12-23')).toBe('soon');
    expect(vaultExpiryState('2026-12-30', '2026-12-23')).toBe('soon');
    expect(vaultExpiryState('2026-12-31', '2026-12-23')).toBe('ok');
  });

  it('builds a folder path and survives a loop', () => {
    const f = [
      { folderId: 'a', parentId: null, name: 'Clients' },
      { folderId: 'b', parentId: 'a', name: 'Acme' },
      { folderId: 'x', parentId: 'y', name: 'X' },
      { folderId: 'y', parentId: 'x', name: 'Y' },
    ];
    expect(vaultPath('b', f)).toEqual(['Clients', 'Acme']);
    expect(vaultPath('x', f)).toEqual(['Y', 'X']);
    expect(vaultPath(null, f)).toEqual([]);
  });

  it('refuses names that would escape a backup ZIP', () => {
    for (const name of ['..', 'a/b', 'a\\b', '  '])
      expect(CreateVaultFolderSchema.safeParse({ name }).success, name).toBe(false);
    expect(CreateVaultFolderSchema.parse({ name: ' Tax 2026 ' }).name).toBe('Tax 2026');
  });

  it('checks list filters', () => {
    expect(VaultFilesQuerySchema.parse({})).toMatchObject({ view: 'all', sort: 'newest' });
    expect(VaultFilesQuerySchema.safeParse({ since: '2026-13-01' }).success).toBe(false);
  });
});
