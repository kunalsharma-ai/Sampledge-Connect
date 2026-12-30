import { z } from 'zod';
import type { ProfileAudience } from './profile.js';

/**
 * Basic information (docs/profiles.md → Basic information). The answers a member gave in their
 * panel's basic profile arrive here by themselves; somebody without a panel fills them in. Every
 * line starts as "Only me", but for the career of business and healthcare professionals: MADP marks
 * those lines `open` and everyone sees them until the person says otherwise. What the person writes here wins over the panel until they take the
 * panel's answer back.
 */

export const BASIC_GROUPS = ['personal', 'contact', 'location', 'background', 'career'] as const;
export type BasicGroup = (typeof BASIC_GROUPS)[number];
export const BASIC_GROUP_LABELS: Record<BasicGroup, string> = {
  personal: 'Personal',
  contact: 'Contact',
  location: 'Location',
  background: 'Education and hobbies',
  career: 'Career',
};

export const BASIC_AUDIENCES = ['everyone', 'connections', 'nobody'] as const;
export type BasicAudience = (typeof BASIC_AUDIENCES)[number] & ProfileAudience;

interface BasicField {
  label: string;
  group: BasicGroup;
  kind:
    | 'text'
    | 'long'
    | 'date'
    | 'email'
    | 'phone'
    | 'country'
    | 'gender'
    | 'marital'
    | 'zone'
    | 'site';
  max: number;
  /** The widest audience it can get. Ways to reach somebody never go to everyone. */
  widest: 'everyone' | 'connections';
}
const f = (
  label: string,
  group: BasicGroup,
  kind: BasicField['kind'] = 'text',
  widest: BasicField['widest'] = 'everyone',
  max = 80,
): BasicField => ({ label, group, kind, widest, max });

export const BASIC_FIELDS = {
  firstName: f('First name', 'personal', 'text', 'connections', 60),
  middleName: f('Middle name', 'personal', 'text', 'connections', 60),
  lastName: f('Last name', 'personal', 'text', 'connections', 60),
  dateOfBirth: f('Date of birth', 'personal', 'date', 'connections', 10),
  gender: f('Gender', 'personal', 'gender', 'everyone', 40),
  maritalStatus: f('Marital status', 'personal', 'marital', 'everyone', 40),
  children: f('Children', 'personal', 'text', 'connections'),
  email: f('Email', 'contact', 'email', 'connections', 254),
  mobile: f('Mobile number', 'contact', 'phone', 'connections', 32),
  altEmail: f('Alternative email', 'contact', 'email', 'connections', 254),
  altMobile: f('Alternative mobile', 'contact', 'phone', 'connections', 32),
  country: f('Country', 'location', 'country', 'everyone', 2),
  state: f('State or province', 'location'),
  city: f('City', 'location'),
  postalCode: f('ZIP or postal code', 'location', 'text', 'connections', 16),
  address: f('Home address', 'location', 'long', 'connections', 300),
  area: f('Type of area', 'location'),
  preferredLanguage: f('Preferred language', 'location'),
  timeZone: f('Time zone', 'location', 'zone', 'everyone', 60),
  educationLevel: f('Education level', 'background', 'text', 'everyone', 120),
  hobbies: f('Hobbies', 'background', 'long', 'everyone', 400),
  occupation: f('Job title', 'career', 'text', 'everyone', 120),
  company: f('Company or employer', 'career', 'text', 'everyone', 120),
  /** Kept without https:// and shown as text: a profile in a panel has no links to the outside. */
  companyWebsite: f('Company website', 'career', 'site', 'everyone', 160),
  /** What they do in healthcare: doctor, nurse, pharmacist. */
  profession: f('Profession', 'career', 'text', 'everyone', 120),
  specialisation: f('Speciality', 'career', 'text', 'everyone', 160),
  department: f('Department', 'career', 'text', 'everyone', 120),
  industry: f('Industry', 'career', 'text', 'everyone', 120),
  sector: f('Sector', 'career', 'text', 'everyone', 120),
  jobLevel: f('Job level', 'career', 'text', 'everyone', 120),
  experience: f('Experience', 'career', 'text', 'everyone', 120),
  qualification: f('Qualification', 'career', 'text', 'everyone', 160),
  workplace: f('Place of work', 'career', 'text', 'everyone', 120),
  workSector: f('Public or private', 'career', 'text', 'everyone', 40),
  careType: f('Type of care', 'career', 'text', 'everyone', 120),
  companySize: f('Company size', 'career', 'text', 'everyone', 40),
  employmentStatus: f('Employment status', 'career'),
  /** A way to reach somebody, like the other e-mail addresses. */
  workEmail: f('Work email', 'career', 'email', 'connections', 254),
} as const satisfies Record<string, BasicField>;
export type BasicFieldId = keyof typeof BASIC_FIELDS;
export const BASIC_FIELD_IDS = Object.keys(BASIC_FIELDS) as [BasicFieldId, ...BasicFieldId[]];

/** The lines of the Career part, in the order they are shown. */
export const isCareer = (id: BasicFieldId) => BASIC_FIELDS[id].group === 'career';
/** Who sees a line until the person chooses: everyone only for a career line the panel says is open. */
export const firstAudience = (id: BasicFieldId, panel: { open?: boolean } | null | undefined) =>
  panel?.open && isCareer(id) && BASIC_FIELDS[id].widest === 'everyone' ? 'everyone' : 'nobody';

/** Country and city have the audience of "Location" on the profile; these are its lines. */
export const PLACE_FIELDS = ['country', 'city'] as const satisfies readonly BasicFieldId[];
const realDate = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(d.getTime()) &&
    d.toISOString().slice(0, 10) === v &&
    d.getTime() < Date.now() &&
    d.getUTCFullYear() >= 1900
  );
};

/** A value as it is kept, or null when it is not one. */
export function cleanBasic(id: BasicFieldId, raw: string): string | null {
  const d: BasicField = BASIC_FIELDS[id];
  const v = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, d.kind === 'long' ? ' ' : '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!v || v.length > d.max || /[<>]/.test(v)) return null;
  switch (d.kind) {
    case 'date':
      return realDate(v) ? v : null;
    case 'email':
      return z.string().email().safeParse(v).success ? v.toLowerCase() : null;
    case 'phone': {
      const digits = v.replace(/\D/g, '');
      return /^[+()\d\s.-]+$/.test(v) && digits.length >= 6 && digits.length <= 15
        ? `${v.startsWith('+') ? '+' : ''}${digits}`
        : null;
    }
    case 'country':
      return /^[a-z]{2}$/i.test(v) ? v.toUpperCase() : null;
    case 'site':
      try {
        const u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(v) ? v : `https://${v}`);
        if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
        if (!/^([\p{L}\p{N}-]+\.)+\p{L}{2,}$/u.test(u.hostname) && !/\.xn--/.test(u.hostname))
          return null;
        return `${u.hostname}${u.pathname}`.replace(/\/+$/, '');
      } catch {
        return null;
      }
    case 'zone':
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return v;
      } catch {
        return null;
      }
    default:
      return v;
  }
}

/** What to say when `cleanBasic` refuses it. */
export function basicProblem(id: BasicFieldId): string {
  const d: BasicField = BASIC_FIELDS[id];
  if (d.kind === 'date') return `${d.label}: use a real date in the past.`;
  if (d.kind === 'email') return `${d.label}: this is not an email address.`;
  if (d.kind === 'phone') return `${d.label}: use a phone number of 6 to 15 digits.`;
  if (d.kind === 'site') return `${d.label}: use an address like example.com.`;
  if (d.kind === 'country') return `${d.label}: pick a country.`;
  if (d.kind === 'zone') return `${d.label}: pick a time zone.`;
  return `${d.label}: use up to ${d.max} characters, without < or >.`;
}

/** One line of your own basic information. */
export interface MyBasic {
  id: BasicFieldId;
  value: string | null;
  /** Where `value` comes from. */
  source: 'panel' | 'you' | null;
  /** The panel checked it (a code by e-mail or phone). Never true for what you wrote yourself. */
  verified: boolean;
  /** When this value came or was changed. */
  at: string | null;
  audience: BasicAudience;
  /** The panel says something else than you do: take it back with `usePanel`. */
  panelValue: string | null;
  /** Changed somewhere else (the sign-in e-mail). */
  fixed?: boolean;
}

export interface MyBasics {
  /** Your answers come from a panel's basic profile. */
  fromPanel: boolean;
  /** When the panel's answers last came in; null while they are on their way. */
  syncedAt: string | null;
  fields: MyBasic[];
}

export interface BasicChange {
  id: BasicFieldId;
  from: string | null;
  to: string | null;
  by: 'panel' | 'you';
  at: string;
}

const Id = z.enum(BASIC_FIELD_IDS);
/** PATCH /v1/me/basics. A value of null empties the line, also when the panel has one. */
export const UpdateBasicsSchema = z
  .object({
    values: z.partialRecord(Id, z.string().max(400).nullable()).optional(),
    audiences: z.partialRecord(Id, z.enum(BASIC_AUDIENCES)).optional(),
    /** Forget what you wrote on these lines: the panel's answer counts again. */
    usePanel: z.array(Id).max(BASIC_FIELD_IDS.length).optional(),
  })
  .strict();
export type UpdateBasics = z.input<typeof UpdateBasicsSchema>;

/** MADP → SampConnect: `POST /v1/panel-network/admin/basics`. */
export const PanelBasicSchema = z.object({
  value: z.string().min(1).max(400),
  verified: z.boolean(),
  /** When the panel got this answer, if it says so. */
  at: z.string().datetime().nullable(),
  /**
   * The career of a business or healthcare professional: shown to everyone until they hide it.
   * Never said about consumers, patients and caregivers. Means nothing on other lines.
   */
  open: z.boolean().optional(),
});
export type PanelBasic = z.infer<typeof PanelBasicSchema>;
export const PanelBasicsPushSchema = z.object({
  people: z
    .array(
      z.object({
        personId: z
          .string()
          .min(1)
          .max(128)
          .regex(/^[A-Za-z0-9:._-]+$/),
        // A line this version doesn't know is dropped, not refused.
        fields: z.record(z.string().max(40), PanelBasicSchema),
      }),
    )
    .min(1)
    .max(200),
});
export type PanelBasicsPush = z.infer<typeof PanelBasicsPushSchema>;

export interface PanelBasicsAnswer {
  outcomes: { personId: string; result: 'saved' | 'unchanged' | 'not_joined' }[];
}
/** `GET …/admin/basics/wanted`: members who joined and whose answers never came. */
export interface PanelBasicsWanted {
  personIds: string[];
}

/** A line somebody opened to you. */
export interface ShownBasic {
  id: BasicFieldId;
  value: string;
}

/** Full name from its parts. */
export const fullNameOf = (v: Partial<Record<BasicFieldId, string | null>>) =>
  [v.firstName, v.middleName, v.lastName].filter(Boolean).join(' ') || null;
