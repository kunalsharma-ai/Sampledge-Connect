import { z } from 'zod';
import { AvatarSpecSchema, type AvatarShot, type AvatarSpec } from './avatar.js';
import { CharacterSchema, type Character } from './character.js';
import { NOTIFICATION_TONES } from './notification-prefs.js';

/**
 * Avatars people show to others (docs/avatar-cover-studio.md → Showing your avatars). An avatar
 * is sent as the list of its parts and never as a picture, so nothing but our own artwork can
 * appear; the only words are its name.
 */
export const SHOWN_AVATARS_MAX = 24;
/** On a profile. */
export const SHOWCASE_MAX = 8;
export const AVATAR_NAME_MAX = 40;
export const AVATAR_CODE = /^[A-Za-z0-9_-]{16}$/;
export const GALLERY_PAGE = 24;

const tone = z.enum(NOTIFICATION_TONES.map((t) => t.id) as [string, ...string[]]);
const choices = {
  name: z.string().trim().min(1).max(AVATAR_NAME_MAX),
  /** On your profile, for whoever may see your avatar. */
  showcase: z.boolean(),
  /** In the community gallery, for every member. */
  gallery: z.boolean(),
  /** Your name under it. */
  credit: z.boolean(),
  /** Others may start their own avatar from it. */
  remix: z.boolean(),
  /** A public page for anyone with its address. */
  link: z.boolean(),
  /** What it "says" when somebody taps it. Never by itself. */
  sound: tone.nullable(),
};
/** What a 3D avatar is: the nameplate stays at home, words are only ever the name. */
const Spec3dSchema = AvatarSpecSchema.refine(
  (s) => !!s.body3d,
  'This is not a 3D avatar',
).transform((s) => ({ ...s, nameplate: null }));
const part = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('2d'), look: CharacterSchema }),
  z.object({ kind: z.literal('3d'), spec: Spec3dSchema }),
]);
export const ShowAvatarSchema = z.intersection(
  part,
  z.object({
    name: choices.name,
    showcase: choices.showcase.default(false),
    gallery: choices.gallery.default(false),
    credit: choices.credit.default(true),
    remix: choices.remix.default(false),
    link: choices.link.default(false),
    sound: choices.sound.default(null),
  }),
);
export const UpdateShownAvatarSchema = z.object(choices).partial();
export const GalleryQuerySchema = z.object({
  sort: z.enum(['new', 'liked']).default('new'),
  kind: z.enum(['2d', '3d']).optional(),
  /** The ones you liked. */
  liked: z.enum(['1']).optional(),
  page: z.coerce.number().int().min(0).max(200).default(0),
});

export type AvatarParts = { kind: '2d'; look: Character } | { kind: '3d'; spec: AvatarSpec };
/** An avatar as others see it. */
export type ShownAvatar = AvatarParts & {
  id: string;
  name: string;
  by: { userId: string; name: string } | null;
  sound: string | null;
  remix: boolean;
  likes: number;
  liked: boolean;
  mine: boolean;
};
/** One of your own, with who sees it. */
export type MyShownAvatar = ShownAvatar & {
  showcase: boolean;
  gallery: boolean;
  credit: boolean;
  /** Address of its public page, when that is on. */
  url: string | null;
  /** A moderator took it out of the gallery. */
  removed: boolean;
};
export interface GalleryPage {
  items: ShownAvatar[];
  more: boolean;
}
/** GET /v1/avatar-share/:code. For anyone with the link; `by` is a first name, if any. */
export type PublicShownAvatar = AvatarParts & { name: string; by: string | null };

/** The whole 3D person on a see-through picture, in the middle of the chosen move. */
export const fullShot = (spec: AvatarSpec): AvatarShot => ({
  spec: spec.body3d!,
  pose: spec.pose,
  expression: spec.expression,
  motion: 'none',
  view: 'full',
  hat: null,
});

/** An avatar saved as a file, to keep or to open on another account. */
export const AVATAR_FILE_MAX = 64 * 1024;
export const AvatarFileSchema = z.intersection(
  z.object({ app: z.literal('sampconnect-avatar'), version: z.literal(1), name: choices.name }),
  part,
);
export type AvatarFile = z.infer<typeof AvatarFileSchema>;
export const avatarFile = (name: string, parts: AvatarParts): AvatarFile =>
  ({
    app: 'sampconnect-avatar',
    version: 1,
    name,
    ...(parts.kind === '2d'
      ? { kind: '2d', look: parts.look }
      : { kind: '3d', spec: { ...parts.spec, nameplate: null } }),
  }) as AvatarFile;
