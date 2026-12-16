import { z } from 'zod';
import type {
  DefaultModeChoice,
  MonthYear,
  ProfileMode,
  ProfileSections,
  SkillCategory,
} from './profile.js';
import { sortExperience } from './profile.js';

/**
 * CareerSpace + SocialSphere helpers shared by the API, web and phone (docs/identity.md).
 * Everything here is computed on the device from data the viewer already has, so the server
 * stores no timeline and runs no jobs for it.
 */

/** Which mode a visitor lands on. 'auto': colleagues and connections see CareerSpace first. */
export function landingMode(
  choice: DefaultModeChoice,
  viewer: { self: boolean; connection: boolean; workspace: boolean },
): ProfileMode {
  if (choice !== 'auto') return choice;
  if (viewer.self || viewer.connection || viewer.workspace) return 'career';
  return 'social';
}

/** PUT /v1/me/endorsements/:userId and DELETE: endorse one of their skills. */
export const EndorseSkillSchema = z.object({ skill: z.string().trim().min(1).max(60) });

export const CAREER_EVENT_KINDS = [
  'education',
  'first_job',
  'job',
  'promotion',
  'certification',
  'award',
  'project',
] as const;
export type CareerEventKind = (typeof CAREER_EVENT_KINDS)[number];
export const CAREER_EVENT_LABELS: Record<CareerEventKind, string> = {
  education: 'Education',
  first_job: 'First job',
  job: 'Career move',
  promotion: 'Promotion',
  certification: 'Certification',
  award: 'Award',
  project: 'Project',
};

export interface CareerEvent {
  id: string;
  kind: CareerEventKind;
  /** Months since year 0, for sorting; month unknown = January. */
  at: number;
  /** "Mar 2021" or "2021". */
  when: string;
  title: string;
  subtitle: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function monthYearText(m: MonthYear): string {
  return m.month ? `${MONTHS[m.month - 1]} ${m.year}` : `${m.year}`;
}
const at = (m: MonthYear) => m.year * 12 + ((m.month ?? 1) - 1);

/**
 * The career timeline, newest first: education, first job, career moves, promotions (a new
 * role at the same company), certifications, awards and finished projects. Built from the
 * sections the viewer may see, so it never shows anything the sections hide.
 */
export function careerTimeline(s: ProfileSections): CareerEvent[] {
  const out: CareerEvent[] = [];
  for (const e of s.education) {
    const year = e.endYear ?? e.startYear;
    if (!year) continue;
    out.push({
      id: `edu-${e.id}`,
      kind: 'education',
      at: year * 12 + 5,
      when: `${year}`,
      title: [e.degree, e.field].filter(Boolean).join(', ') || e.school,
      subtitle: e.degree || e.field ? e.school : null,
    });
  }
  const jobs = [...sortExperience(s.experience)].reverse(); // oldest first
  jobs.forEach((e, i) => {
    const earlier = jobs
      .slice(0, i)
      .some((p) => p.company.trim().toLowerCase() === e.company.trim().toLowerCase());
    out.push({
      id: `job-${e.id}`,
      kind: i === 0 ? 'first_job' : earlier ? 'promotion' : 'job',
      at: at(e.start),
      when: monthYearText(e.start),
      title: e.title,
      subtitle: e.company,
    });
  });
  for (const c of s.certifications)
    if (c.issued)
      out.push({
        id: `cert-${c.id}`,
        kind: 'certification',
        at: at(c.issued),
        when: monthYearText(c.issued),
        title: c.name,
        subtitle: c.issuer,
      });
  for (const a of s.awards ?? [])
    if (a.date)
      out.push({
        id: `award-${a.id}`,
        kind: 'award',
        at: at(a.date),
        when: monthYearText(a.date),
        title: a.title,
        subtitle: a.issuer,
      });
  for (const p of s.projects ?? []) {
    const d = p.status === 'completed' ? (p.end ?? p.start) : p.start;
    if (d)
      out.push({
        id: `project-${p.id}`,
        kind: 'project',
        at: at(d),
        when: monthYearText(d),
        title: p.title,
        subtitle: p.status === 'ongoing' ? 'Started' : 'Completed',
      });
  }
  return out.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/**
 * Skills in CareerSpace order: pinned top skills first (in their order), then grouped by
 * category in SKILL_CATEGORIES order, alphabetical inside a group.
 */
export function groupSkills(s: Pick<ProfileSections, 'skills' | 'topSkills' | 'skillCategories'>): {
  top: string[];
  groups: { category: SkillCategory; skills: string[] }[];
} {
  const lower = new Map(s.skills.map((k) => [k.toLowerCase(), k]));
  const top = (s.topSkills ?? [])
    .map((t) => lower.get(t.toLowerCase()))
    .filter((t): t is string => !!t);
  const cats = new Map<SkillCategory, string[]>();
  const catOf = new Map(
    Object.entries(s.skillCategories ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  for (const k of s.skills) {
    const c = catOf.get(k.toLowerCase()) ?? 'other';
    cats.set(c, [...(cats.get(c) ?? []), k]);
  }
  const order = [
    'technical',
    'business',
    'communication',
    'leadership',
    'industry',
    'software',
    'creative',
    'other',
  ] as const;
  return {
    top,
    groups: order
      .filter((c) => cats.has(c))
      .map((c) => ({ category: c, skills: [...cats.get(c)!].sort((a, b) => a.localeCompare(b)) })),
  };
}

/** Questions the guided About writer asks (CareerSpace "Help me write"). */
export const CAREER_ABOUT_PROMPTS = [
  { key: 'background', label: 'Professional background', hint: 'What you do and for how long' },
  { key: 'expertise', label: 'Areas of expertise', hint: 'What people come to you for' },
  { key: 'strengths', label: 'Strengths', hint: 'How you work' },
  { key: 'accomplishments', label: 'Accomplishments', hint: 'Results you are proud of' },
  { key: 'interests', label: 'Industry interests', hint: 'Topics you follow' },
  { key: 'objectives', label: 'Career objectives', hint: 'What you want next' },
] as const;
export type CareerAboutKey = (typeof CAREER_ABOUT_PROMPTS)[number]['key'];

const sentence = (t: string) => {
  const v = t.trim().replace(/\s+/g, ' ');
  if (!v) return '';
  const c = v[0]!.toUpperCase() + v.slice(1);
  return /[.!?]$/.test(c) ? c : `${c}.`;
};

/**
 * A tidy About from the guided answers, without any AI: each answer becomes a sentence, in
 * an order that reads like a summary. The AI assistant (when the workspace has a model) can
 * polish it further.
 */
export function composeCareerAbout(
  answers: Partial<Record<CareerAboutKey, string>>,
  facts: { title?: string | null; company?: string | null } = {},
): string {
  const lead =
    facts.title && facts.company
      ? `${facts.title} at ${facts.company}.`
      : facts.title
        ? `${facts.title}.`
        : '';
  const a = (k: CareerAboutKey, prefix: string) => {
    const v = answers[k]?.trim();
    if (!v) return '';
    return sentence(
      /^[A-Z]/.test(v) && prefix
        ? `${prefix} ${v[0]!.toLowerCase()}${v.slice(1)}`
        : prefix
          ? `${prefix} ${v}`
          : v,
    );
  };
  const paras = [
    [lead, sentence(answers.background ?? '')].filter(Boolean).join(' '),
    [a('expertise', 'I specialise in'), a('strengths', 'My strengths:')].filter(Boolean).join(' '),
    a('accomplishments', 'Highlights:'),
    [a('interests', 'I follow'), a('objectives', 'Next, I want to')].filter(Boolean).join(' '),
  ].filter(Boolean);
  return paras.join('\n\n').slice(0, 3000);
}

/** POST /v1/ai/profile-writer: polish a profile text with the workspace's AI model. */
export const ProfileWriterRequestSchema = z.object({
  kind: z.enum(['career_about', 'headline']),
  text: z.string().trim().min(1).max(3000),
});
export type ProfileWriterRequest = z.infer<typeof ProfileWriterRequestSchema>;
export interface ProfileWriterResponse {
  /** null when the workspace has no AI model (the guided writer still works). */
  text: string | null;
}

/** "acme.com" for a company website link. */
export function companyHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Largest file for a project or a company logo (videos included). */
export const PROFILE_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
/** POST /v1/me/profile/uploads: a picture, video or document for your CareerSpace portfolio. */
export const ProfileUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm|quicktime)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet)|application\/(msword|vnd\.ms-powerpoint|vnd\.ms-excel))$/,
      'Use a picture, an MP4/WebM video, a PDF or an Office document',
    ),
  sizeBytes: z.number().int().positive().max(PROFILE_UPLOAD_MAX_BYTES, 'Files can be up to 50 MB'),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
});
export type ProfileUpload = z.infer<typeof ProfileUploadSchema>;

/** What kind of project file a MIME type is. */
export function profileMediaKind(mimeType: string): 'image' | 'video' | 'document' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}
