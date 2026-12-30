import { describe, expect, it } from 'vitest';
import {
  AVATAR_STARTERS,
  AvatarFileSchema,
  DEFAULT_CHARACTER,
  ShowAvatarSchema,
  avatar3dFrom2d,
  avatarFile,
  withBody3d,
} from './index.js';

const spec = AVATAR_STARTERS[0]!.spec;
const solid = { ...withBody3d(spec, avatar3dFrom2d(spec)), nameplate: 'My words' };

describe('avatars on show', () => {
  it('starts hidden and carries no words but the name', () => {
    const v = ShowAvatarSchema.parse({ kind: '3d', spec: solid, name: ' Me ' });
    expect(v).toMatchObject({ name: 'Me', gallery: false, showcase: false, link: false });
    expect(v.kind === '3d' && v.spec.nameplate).toBe(null);
  });

  it('comes back from its file, and only from its own kind of file', () => {
    for (const parts of [
      { kind: '2d', look: DEFAULT_CHARACTER } as const,
      { kind: '3d', spec: { ...solid, nameplate: null } } as const,
    ])
      expect(
        AvatarFileSchema.parse(JSON.parse(JSON.stringify(avatarFile('Me', parts)))),
      ).toMatchObject(parts);
    expect(AvatarFileSchema.safeParse({ asset: { version: '2.0' } }).success).toBe(false);
  });
});
