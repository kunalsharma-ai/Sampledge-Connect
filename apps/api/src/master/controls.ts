import { z } from 'zod';

/** The Master Console's contract for switches (docs/master-console.md → Switches), as far as SampConnect needs it. */
export const controlKey = z
  .string()
  .max(120)
  .regex(/^([a-z][a-z-]{0,39}|(module|feature|integration)\.[A-Za-z0-9][A-Za-z0-9_.:-]{0,99})$/);

/** In the manifest. Left out by an application without these switches. */
export const controlsOfferSchema = z.object({
  /** A read scope of the area "settings". */
  readScope: z.string().max(64),
  /** A write scope of the area "settings". */
  writeScope: z.string().max(64),
});

export const controlSchema = z.object({
  key: controlKey,
  /** Needed for modules, features and integrations. The shared ones have their own label. */
  label: z.string().min(1).max(120).optional(),
  description: z.string().max(400).optional(),
  /** For `maintenance`, true means that maintenance is on. For all others, true means that people can use it. */
  on: z.boolean(),
  /** Why it cannot be changed now, such as "Every plan needs it". */
  locked: z.string().max(300).nullable().default(null),
  /** More about the present state, such as "Until 3 January, 06:00". */
  note: z.string().max(300).nullable().default(null),
});
export type Control = z.infer<typeof controlSchema>;

export const controlsStatusSchema = z
  .object({
    /** Changes whenever a switch changes. */
    version: z.string().min(1).max(200),
    /** Only what the application really enforces on its server. What it does not have is left out. */
    controls: z.array(controlSchema).max(400),
  })
  .refine(
    (s) => new Set(s.controls.map((c) => c.key)).size === s.controls.length,
    'A switch is listed twice',
  );
export type ControlsStatus = z.infer<typeof controlsStatusSchema>;

/** Sets one switch to a state. Asking for the state it already has is no mistake and answers `applied`. */
export const controlChangeSchema = z.object({
  key: controlKey,
  on: z.boolean(),
  /** The version the person saw. Null in an emergency: then it is set whatever happened meanwhile. */
  baseVersion: z.string().min(1).max(200).nullable(),
  reason: z.string().trim().max(500).default(''),
  /** What people read while the application is closed or under maintenance. Empty: the application's own words. */
  message: z.string().trim().max(500).default(''),
});
export type ControlChange = z.infer<typeof controlChangeSchema>;
export const controlResultSchema = z.object({
  outcome: z.enum(['applied', 'refused', 'conflict']),
  message: z.string().max(1000).optional(),
  status: controlsStatusSchema,
});
export type ControlResult = z.infer<typeof controlResultSchema>;
