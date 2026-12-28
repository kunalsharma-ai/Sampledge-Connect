import { z } from 'zod';

/**
 * Face filters for the camera, in video calls and Vibe Live (docs/camera-filters.md). They follow
 * the face, unlike a look (`CALL_LOOK_FILTERS`), which only changes the colours of the whole
 * picture. Everything is drawn on the person's own device.
 *
 * One filter of each slot can be worn at a time, so glasses, a hat, face paint and an effect
 * combine. On the web they are 3D models; the phone app uses pictures of the same models, made by
 * `apps/web/scripts/render-filter-art.mjs`.
 */
export const FILTER_SLOTS = [
  { id: 'glasses', name: 'Glasses' },
  { id: 'head', name: 'Hats and ears' },
  { id: 'face', name: 'Masks and make-up' },
  { id: 'scene', name: 'Animated' },
  { id: 'morph', name: 'Face shapes' },
] as const;
export type FilterSlot = (typeof FILTER_SLOTS)[number]['id'];

export const FACE_FILTERS = [
  { id: 'aviator', name: 'Aviator', slot: 'glasses' },
  { id: 'classic-shades', name: 'Classic shades', slot: 'glasses' },
  { id: 'reading', name: 'Reading glasses', slot: 'glasses' },
  { id: 'round-gold', name: 'Round gold', slot: 'glasses' },
  { id: 'tortoise', name: 'Tortoise', slot: 'glasses' },
  { id: 'cat-eye', name: 'Cat eye', slot: 'glasses' },
  { id: 'rose-tint', name: 'Rose tint', slot: 'glasses' },
  { id: 'hearts', name: 'Heart shades', slot: 'glasses' },
  { id: 'stars', name: 'Star shades', slot: 'glasses' },
  { id: 'pixel', name: 'Pixel shades', slot: 'glasses' },
  { id: 'neon', name: 'Neon', slot: 'glasses' },
  { id: 'visor', name: 'Cyber visor', slot: 'glasses' },
  { id: 'ski', name: 'Ski goggles', slot: 'glasses' },

  { id: 'cap', name: 'Baseball cap', slot: 'head' },
  { id: 'cap-red', name: 'Red cap', slot: 'head' },
  { id: 'beanie', name: 'Beanie', slot: 'head' },
  { id: 'cowboy', name: 'Cowboy hat', slot: 'head' },
  { id: 'fedora', name: 'Fedora', slot: 'head' },
  { id: 'top-hat', name: 'Top hat', slot: 'head' },
  { id: 'graduate', name: 'Graduate', slot: 'head' },
  { id: 'chef', name: 'Chef', slot: 'head' },
  { id: 'crown', name: 'Crown', slot: 'head' },
  { id: 'flower-crown', name: 'Flower crown', slot: 'head' },
  { id: 'safa', name: 'Wedding safa', slot: 'head' },
  { id: 'party-hat', name: 'Party hat', slot: 'head' },
  { id: 'santa', name: 'Santa hat', slot: 'head' },
  { id: 'wizard', name: 'Wizard', slot: 'head' },
  { id: 'viking', name: 'Viking', slot: 'head' },
  { id: 'headphones', name: 'Headphones', slot: 'head' },
  { id: 'cat', name: 'Cat', slot: 'head' },
  { id: 'dog', name: 'Dog', slot: 'head' },
  { id: 'bunny', name: 'Bunny', slot: 'head' },
  { id: 'bear', name: 'Bear', slot: 'head' },
  { id: 'reindeer', name: 'Reindeer', slot: 'head' },
  { id: 'unicorn', name: 'Unicorn', slot: 'head' },
  { id: 'devil', name: 'Little devil', slot: 'head' },
  { id: 'halo', name: 'Halo', slot: 'head' },

  { id: 'natural-makeup', name: 'Natural make-up', slot: 'face' },
  { id: 'red-lips', name: 'Red lips', slot: 'face' },
  { id: 'evening', name: 'Evening make-up', slot: 'face' },
  { id: 'freckles', name: 'Freckles', slot: 'face' },
  { id: 'moustache', name: 'Moustache', slot: 'face' },
  { id: 'beard', name: 'Full beard', slot: 'face' },
  { id: 'clown-nose', name: 'Clown nose', slot: 'face' },
  { id: 'hero', name: 'Hero mask', slot: 'face' },
  { id: 'carnival', name: 'Carnival mask', slot: 'face' },
  { id: 'butterfly', name: 'Butterfly', slot: 'face' },
  { id: 'tricolour', name: 'Tricolour', slot: 'face' },
  { id: 'holi', name: 'Holi colours', slot: 'face' },
  { id: 'tiger', name: 'Tiger', slot: 'face' },
  { id: 'panda', name: 'Panda', slot: 'face' },
  { id: 'fox', name: 'Fox', slot: 'face' },
  { id: 'skull', name: 'Skull', slot: 'face' },
  { id: 'cyborg', name: 'Cyborg', slot: 'face' },
  { id: 'gold', name: 'Golden face', slot: 'face' },

  { id: 'floating-hearts', name: 'Floating hearts', slot: 'scene' },
  { id: 'butterflies', name: 'Butterflies', slot: 'scene' },
  { id: 'sparkles', name: 'Sparkles', slot: 'scene' },
  { id: 'orbit-stars', name: 'Circling stars', slot: 'scene' },
  { id: 'confetti', name: 'Confetti', slot: 'scene' },
  { id: 'snow', name: 'Snow', slot: 'scene' },
  { id: 'petals', name: 'Rose petals', slot: 'scene' },
  { id: 'bubbles', name: 'Bubbles', slot: 'scene' },
  { id: 'fireflies', name: 'Fireflies', slot: 'scene' },
  { id: 'planets', name: 'Little planets', slot: 'scene' },

  { id: 'big-eyes', name: 'Big eyes', slot: 'morph' },
  { id: 'big-mouth', name: 'Big mouth', slot: 'morph' },
  { id: 'big-nose', name: 'Big nose', slot: 'morph' },
  { id: 'tiny-face', name: 'Tiny face', slot: 'morph' },
  { id: 'round-face', name: 'Round face', slot: 'morph' },
  { id: 'alien', name: 'Alien', slot: 'morph' },
] as const satisfies readonly { id: string; name: string; slot: FilterSlot }[];
export type FaceFilterId = (typeof FACE_FILTERS)[number]['id'];
export type FaceFilter = (typeof FACE_FILTERS)[number];

const BY_ID = new Map<string, FaceFilter>(FACE_FILTERS.map((f) => [f.id, f]));
export const faceFilter = (id: string): FaceFilter | null => BY_ID.get(id) ?? null;

/** What is worn now: at most one filter per slot. */
export type WornFilters = Partial<Record<FilterSlot, FaceFilterId>>;
export const NO_FILTERS: WornFilters = {};
export const wearsFilters = (w: WornFilters): boolean => Object.values(w).some(Boolean);

/** Puts a filter on, or takes it off when it is worn already. */
export function toggleFilter(w: WornFilters, id: FaceFilterId): WornFilters {
  const { slot } = BY_ID.get(id)!;
  const next = { ...w };
  if (w[slot] === id) delete next[slot];
  else next[slot] = id;
  return next;
}

/** Favourites are saved to the account; what is worn never is, so no call starts with a mask on. */
export const FILTER_FAVOURITES_MAX = 40;
export const FilterFavouritesSchema = z
  .array(z.string().max(40))
  .max(200)
  // Filters this version doesn't know (a newer app, one that was taken out) are left out.
  .transform((ids) =>
    [...new Set(ids)]
      .filter((id): id is FaceFilterId => BY_ID.has(id))
      .slice(0, FILTER_FAVOURITES_MAX),
  );

/** PUT /v1/me/camera-filters/favourites */
export const SetFilterFavouritesSchema = z.object({ favourites: FilterFavouritesSchema });

// ---------- face shapes ----------

/** A round part of the face made bigger (`k` > 0) or smaller; `r` in face widths. */
export interface FaceBulge {
  at: 'leftEye' | 'rightEye' | 'mouth' | 'nose' | 'face' | 'chin';
  r: number;
  k: number;
}
/** At most this many per shape: the camera shaders on web and phone have room for four. */
export const MAX_BULGES = 4;
export const FACE_MORPHS: Record<Extract<FaceFilter, { slot: 'morph' }>['id'], FaceBulge[]> = {
  'big-eyes': [
    { at: 'leftEye', r: 0.3, k: 0.5 },
    { at: 'rightEye', r: 0.3, k: 0.5 },
  ],
  'big-mouth': [{ at: 'mouth', r: 0.46, k: 0.55 }],
  'big-nose': [{ at: 'nose', r: 0.34, k: 0.6 }],
  'tiny-face': [{ at: 'face', r: 0.72, k: -0.55 }],
  'round-face': [{ at: 'face', r: 0.95, k: 0.42 }],
  alien: [
    { at: 'leftEye', r: 0.32, k: 0.58 },
    { at: 'rightEye', r: 0.32, k: 0.58 },
    { at: 'mouth', r: 0.36, k: -0.6 },
    { at: 'chin', r: 0.4, k: -0.5 },
  ],
};
export const faceMorph = (w: WornFilters): FaceBulge[] =>
  (w.morph && FACE_MORPHS[w.morph as keyof typeof FACE_MORPHS]) || [];

// ---------- the picture frame of the phone's filters ----------

/**
 * The phone's pictures show a square of the face's own plane, seen from the front: `size` cm wide
 * around `centre`, in the coordinates of MediaPipe's canonical face (cm, y up, between the eyes is
 * about 0, 2.6). `points` are the landmarks the phone fits that plane to. An animated filter is a
 * sheet of `cells` x `cells` frames that loops every `loopMs`.
 */
export const FILTER_ART = {
  size: 44,
  centre: [0, 7],
  cells: 5,
  loopMs: 2500,
  points: {
    33: [-4.446, 2.664],
    133: [-1.856, 2.585],
    362: [1.856, 2.585],
    263: [4.446, 2.664],
    234: [-7.664, 0.673],
    454: [7.664, 0.673],
    152: [0, -9.403],
  },
} as const;
/** Order the pictures are stacked in, back to front. */
export const FILTER_ART_ORDER = [
  'face',
  'glasses',
  'head',
] as const satisfies readonly FilterSlot[];
