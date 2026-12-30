import { z } from 'zod';

/**
 * Attributes: a few words that say who somebody is ("Gamer", "Sales Executive", "Cardiologist").
 * The person picks them, one stands first. MADP keeps the list, so a new one needs no release
 * (docs/profiles.md → Attributes).
 */
export const ATTRIBUTE_GROUPS = [
  'consumer',
  'professional',
  'healthcare',
  'caregiver',
  'patient',
] as const;
export type AttributeGroup = (typeof ATTRIBUTE_GROUPS)[number];
export const ATTRIBUTE_GROUP_LABELS: Record<AttributeGroup, string> = {
  consumer: 'Everyday life',
  professional: 'Work and business',
  healthcare: 'Healthcare professionals',
  caregiver: 'Caregivers',
  patient: 'Living with a condition',
};
/** These say something about somebody's health or family: shown only after a clear yes. */
export const SENSITIVE_GROUPS: readonly AttributeGroup[] = ['caregiver', 'patient'];
export const isSensitiveGroup = (g: AttributeGroup) => SENSITIVE_GROUPS.includes(g);

export const ATTRIBUTE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const AttributeSchema = z.object({
  id: z.string().min(2).max(60).regex(ATTRIBUTE_ID, 'Use small letters, digits and -'),
  label: z.string().trim().min(2).max(60),
  group: z.enum(ATTRIBUTE_GROUPS),
  /** A title you need a licence or proof for: "Self-declared" stands beside it until it is checked. */
  credential: z.boolean(),
  active: z.boolean(),
  /** Other words people search for. */
  words: z.array(z.string().trim().min(1).max(40)).max(12),
});
export type Attribute = z.infer<typeof AttributeSchema>;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const make = (group: AttributeGroup, credential: boolean, list: string[]): Attribute[] =>
  list.map((x) => {
    const [label = '', words = ''] = x.split(':');
    return {
      id: slug(label),
      label,
      group,
      credential,
      active: true,
      words: words ? words.split(',') : [],
    };
  });

/** The list an installation starts with. MADP adds, renames and switches off from there. */
export const DEFAULT_ATTRIBUTES: Attribute[] = [
  ...make('consumer', false, [
    'Gamer:gaming,video games,esports',
    'Home Chef:cooking,cook,food',
    'Professional Chef:chef,cook,kitchen',
    'Food Enthusiast:foodie,food',
    'Frequent Traveller:travel,travelling,tourist',
    'Fitness Enthusiast:gym,fitness,exercise',
    'Yoga Practitioner:yoga,wellness',
    'Parent:mother,father,family',
    'Homemaker:home,family',
    'Student:study,college,school',
    'Online Shopper:shopping,e-commerce',
    'Technology Enthusiast:tech,gadgets',
    'Automobile Enthusiast:cars,bikes,driving',
    'Sports Enthusiast:sports,cricket,football',
    'Entertainment Enthusiast:movies,series,tv',
    'Music Lover:music,singing,songs',
    'Avid Reader:books,reading',
    'Photographer:photography,camera',
    'Artist:art,painting,drawing',
    'Content Creator:creator,influencer,youtube',
    'Gardener:gardening,plants',
    'Pet Owner:pets,dog,cat',
    'Fashion Enthusiast:fashion,style',
    'Volunteer:volunteering,community',
    'Retired:retirement,pensioner',
  ]),
  ...make('professional', false, [
    'Sales Executive:sales,selling,business development',
    'Sales Manager:sales,selling',
    'Business Development:sales,growth',
    'Marketing Head:marketing,brand',
    'Marketing Manager:marketing,brand',
    'Digital Marketing:marketing,seo,social media',
    'IT Developer:developer,software,programmer,it',
    'Software Engineer:developer,software,programmer,it',
    'Data Analyst:data,analytics',
    'Product Manager:product',
    'Designer:design,ui,ux,graphic',
    'Business Owner:owner,founder,business',
    'CEO / Managing Director:ceo,managing director,leader',
    'Entrepreneur:founder,startup,business',
    'HR Professional:hr,human resources',
    'Recruiter:hiring,recruitment,hr',
    'Finance Manager:finance,accounts',
    'Accountant:accounts,finance',
    'Procurement Manager:procurement,purchase',
    'Operations Manager:operations',
    'Project Manager:projects',
    'Consultant:consulting,advisor',
    'Freelancer:freelance,self-employed',
    'Market Researcher:research,survey',
    'Teacher:education,school,teaching',
    'Civil Engineer:engineering,construction',
    'Mechanical Engineer:engineering',
    'Customer Support:service,support',
    'Banker:banking,finance',
    'Journalist:media,news,writer',
    'Government Employee:government,public sector',
  ]),
  ...make('professional', true, [
    'Lawyer:legal,advocate,attorney',
    'Chartered Accountant:ca,accounts,finance',
  ]),
  ...make('healthcare', true, [
    'General Physician:doctor,gp,medicine',
    'Cardiologist:doctor,heart',
    'Oncologist:doctor,cancer',
    'Dermatologist:doctor,skin',
    'Neurologist:doctor,brain,nerves',
    'Paediatrician:doctor,children',
    'Gynaecologist:doctor,women',
    'Orthopaedic Surgeon:doctor,bones,surgeon',
    'Surgeon:doctor,surgery',
    'Psychiatrist:doctor,mental health',
    'Radiologist:doctor,imaging',
    'Endocrinologist:doctor,hormones,diabetes',
    'Dentist:doctor,teeth',
    'Pharmacist:pharmacy,medicine',
    'Nurse:nursing',
    'Physiotherapist:physiotherapy,rehabilitation',
    'Psychologist:mental health,therapy',
    'Nutritionist:diet,nutrition',
  ]),
  ...make('healthcare', false, [
    'Healthcare Professional:health,medical',
    'Healthcare Researcher:health,research',
    'Hospital Administrator:hospital,health',
    'Medical Student:doctor,study',
  ]),
  ...make('caregiver', false, [
    'Family Caregiver:carer,family',
    'Professional Caregiver:carer,care',
    'Elderly Caregiver:carer,elderly',
    'Patient Care Assistant:carer,assistant',
    'Childcare Provider:nanny,children',
    'Disability Support Caregiver:carer,disability',
  ]),
  ...make('patient', false, [
    'Patient:health',
    'Chronic Condition Patient:health,chronic',
    'Diabetes Patient:health,diabetes',
    'Cancer Patient:health,cancer',
    'Cardiac Patient:health,heart',
    'Rare Disease Patient:health,rare disease',
  ]),
];

export const MAX_SECONDARY_ATTRIBUTES = 6;

/** Every word of `q` begins a word of the attribute. Better matches first. */
export function searchAttributes(list: readonly Attribute[], q: string): Attribute[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  const starts = (text: string, w: string) =>
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .some((x) => x.startsWith(w));
  return list
    .map((a) => {
      const inLabel = words.every((w) => starts(a.label, w));
      const all = words.every((w) => starts(a.label, w) || a.words.some((x) => starts(x, w)));
      return { a, score: inLabel ? 2 : all ? 1 : 0 };
    })
    .filter((x) => x.score)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}

/** "Sales Executive | Business Development | India". The person's own headline always wins. */
export function headlineFrom(labels: string[], country: string | null): string | null {
  if (!labels.length) return null;
  return [...labels.slice(0, 3), ...(country ? [country] : [])].join(' | ').slice(0, 160);
}

/** An attribute as it stands on a profile or a card. */
export interface ShownAttribute {
  id: string;
  label: string;
  group: AttributeGroup;
  /** null: nothing to prove. */
  credential: 'self_declared' | 'verified' | null;
}

export interface VerificationState {
  state: 'waiting' | 'verified' | 'refused';
  at: string;
  note: string | null;
}

/** GET /v1/me/profile/identity */
export interface MyAttributes {
  primary: string | null;
  secondary: string[];
  /** The headline follows the attributes and the country until the person writes their own. */
  autoHeadline: boolean;
  /** Attributes that fit their basic information. Only a proposal, and never a health one. */
  suggested: string[];
  verification: Record<string, VerificationState>;
}

const AttrId = z.string().min(2).max(60).regex(ATTRIBUTE_ID);
export const UpdateAttributesSchema = z
  .object({
    primary: AttrId.nullable(),
    secondary: z.array(AttrId).max(MAX_SECONDARY_ATTRIBUTES),
    autoHeadline: z.boolean().optional(),
    /** Needed for a caregiver or patient attribute: "yes, show this about me". */
    sensitiveOk: z.boolean().optional(),
  })
  .strict()
  .refine((v) => new Set([v.primary, ...v.secondary]).size === v.secondary.length + 1, {
    message: 'Each attribute once',
  })
  .refine((v) => v.primary || !v.secondary.length, { message: 'Pick a main attribute first' });
export type UpdateAttributes = z.input<typeof UpdateAttributesSchema>;

export const AskVerificationSchema = z.object({ note: z.string().trim().min(3).max(500) }).strict();

/** MADP: one waiting question whether a title is real. */
export interface VerificationRequest {
  id: string;
  userId: string;
  displayName: string;
  attributeId: string;
  label: string;
  note: string;
  askedAt: string;
  state: VerificationState['state'];
  decidedAt: string | null;
  decidedBy: string | null;
  answer: string | null;
}
export const DecideVerificationSchema = z
  .object({ verified: z.boolean(), note: z.string().trim().max(300).optional() })
  .strict();
