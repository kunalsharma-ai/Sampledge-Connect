'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CalendarCheck,
  Camera,
  Check,
  Eye,
  GraduationCap,
  Heart,
  Link2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  COMPLETE_INTERESTS,
  COMPLETE_SKILLS,
  INTEREST_GROUPS,
  PROFILE_AUDIENCE_LABELS,
  PROFILE_FIELD_LABELS,
  SECTION_FIELD,
  UpdateRichProfileSchema,
  audienceSees,
  completionPercent,
  profileParts,
  sectionsProblem,
  type MyRichProfile,
  type ProfileAudience,
  type ProfileField,
  type ProfilePrivacy,
  type ProfileSections,
  type ProfileStep,
  type RichProfile,
  type UpdateRichProfile,
} from '@sampledge/contracts';
import {
  Button,
  Field,
  Input,
  Textarea,
  cn,
  liftOverDialogs,
  useToast,
  useZoneSurface,
  LogoLoader,
} from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { isConnect } from '@/lib/connect-mode';
import { useEngine } from '@/lib/engine';
import { useMyProfile } from '@/lib/profile';
import { useMyBasics } from '@/lib/profile-identity';
import { AUDIENCE_ICON, AboutCards, SIMPLE_AUDIENCES } from './about-cards';
import { AudienceSelect } from './audience-select';
import { AttributesEditor } from './attributes-editor';
import { BadgeEditor } from './badge-editor';
import { BasicsEditor } from './basics-editor';
import {
  AboutWriter,
  AwardsEditor,
  ProfileLook,
  ProjectsEditor,
  SkillsEditor,
} from './career-editor';
import { useCompletion } from './completion';
import { DeviceSwitch } from './device-switch';
import { IdentityCard, Portrait, ProfileLayout } from './identity-card';
import {
  AvailabilityEditor,
  ExpertiseEditor,
  FeaturedPick,
  PublicationsEditor,
  VolunteerEditor,
} from './more-editor';
import {
  EmailField,
  MoodFields,
  PhotosTab,
  WholeProfilePrivacy,
  draftPatch,
  toDraft,
  type ProfileDraftValues,
} from './profile-editor';
import {
  EducationTab,
  FieldOfWork,
  LanguagesEditor,
  PersonalFields,
  TagInput,
  WebsitesEditor,
  WorkTab,
} from './profile-sections-editor';
import { PercentRing } from './percent-ring';
import { SocialLinksEditor } from './social-links-editor';
import { AttributeTags, StatusBadge, badgeRing } from './status-badge';
import { useProfileDraft } from './use-draft';

type Draft = ProfileDraftValues & { privacy: Partial<ProfilePrivacy> };

/**
 * One place to build a profile (docs/profiles.md → Complete my profile):
 * - `guided`: nine short steps. Every step is kept as a draft, nothing shows until it is published.
 * - `all`: the same steps in any order, saved at once.
 * - `one`: the pencil on one part of the profile.
 */
export interface StudioTarget {
  mode: 'guided' | 'all' | 'one';
  step?: ProfileStep;
}

const STEPS: Record<
  ProfileStep,
  { title: string; short: string; text: string; icon: LucideIcon; tone: string }
> = {
  intro: {
    title: 'Introduce yourself',
    short: 'Introduction',
    text: 'Your name and a few words. This is the first thing people read.',
    icon: Sparkles,
    tone: '#7c3aed',
  },
  photos: {
    title: 'Your photo and cover',
    short: 'Photo and cover',
    text: 'A clear photo of your face works best. The cover is optional.',
    icon: Camera,
    tone: '#e0562f',
  },
  identity: {
    title: 'Who you are',
    short: 'Attributes and badge',
    text: 'A few words that describe you, and a badge below your photo if you like.',
    icon: BadgeCheck,
    tone: '#0891b2',
  },
  basic: {
    title: 'Basic information',
    short: 'Basics',
    text: 'All of it is optional, and you choose who sees each line.',
    icon: MapPin,
    tone: '#0f8a5f',
  },
  skills: {
    title: 'What you do',
    short: 'What you do',
    text: 'Your field and what you are good at. Studying or at home? That counts too.',
    icon: BriefcaseBusiness,
    tone: '#0f766e',
  },
  experience: {
    title: 'Experience and education',
    short: 'Experience',
    text: 'Jobs and schools, newest first. One is enough to start with.',
    icon: GraduationCap,
    tone: '#4f46e5',
  },
  availability: {
    title: 'What you are looking for',
    short: 'Availability',
    text: 'A job, freelance work or new contacts. Leave it empty if nothing fits.',
    icon: CalendarCheck,
    tone: '#15803d',
  },
  interests: {
    title: 'What you enjoy',
    short: 'Interests',
    text: 'Tap what fits you. People with the same interests are suggested to you.',
    icon: Heart,
    tone: '#e11d48',
  },
  links: {
    title: 'Where else to find you',
    short: 'Social links',
    text: 'Your website, portfolio and social accounts.',
    icon: Link2,
    tone: '#0284c7',
  },
  privacy: {
    title: 'Who sees what',
    short: 'Privacy',
    text: 'Choose it for each part. You can change it any time.',
    icon: ShieldCheck,
    tone: '#15803d',
  },
  review: {
    title: 'Look it over',
    short: 'Review',
    text: 'This is how your profile looks. Publish it when you are happy with it.',
    icon: Eye,
    tone: '#d97706',
  },
};

/** The steps somebody gets: a profile in a panel has no links to the outside. */
export const studioSteps = (): ProfileStep[] =>
  (Object.keys(STEPS) as ProfileStep[]).filter((s) => s !== 'links' || !isConnect());

const FIELD_STEP: Record<string, ProfileStep> = {
  displayName: 'intro',
  headline: 'intro',
  pronouns: 'intro',
  bio: 'intro',
  mood: 'intro',
  location: 'basic',
  place: 'basic',
  birthday: 'basic',
  languages: 'basic',
  hometown: 'basic',
  gender: 'basic',
  relationship: 'basic',
  phone: 'basic',
  category: 'skills',
  industry: 'skills',
  careerSummary: 'skills',
  skills: 'skills',
  topSkills: 'skills',
  skillCategories: 'skills',
  projects: 'skills',
  awards: 'skills',
  experience: 'experience',
  education: 'experience',
  certifications: 'experience',
  featured: 'experience',
  openToWork: 'availability',
  availability: 'availability',
  publications: 'experience',
  volunteer: 'experience',
  industryExperience: 'skills',
  specialisations: 'skills',
  interests: 'interests',
  socials: 'links',
  websites: 'links',
  privacy: 'privacy',
};

const patchOf = (me: MyRichProfile, d: Draft): UpdateRichProfile => {
  const body = draftPatch(me, d);
  const privacy = Object.fromEntries(
    Object.entries(d.privacy).filter(([k, v]) => me.privacy[k as ProfileField] !== v),
  );
  return Object.keys(privacy).length ? { ...body, privacy } : body;
};

/** Only what differs from the profile, so a draft never brings back something changed since. */
function changesOf(me: MyRichProfile, d: Draft): Record<string, unknown> {
  const now = toDraft(me);
  const out: Record<string, unknown> = {};
  const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  for (const k of Object.keys(now) as (keyof ProfileDraftValues)[])
    if (k !== 'sections' && differs(now[k], d[k])) out[k] = d[k];
  const sections = Object.fromEntries(
    Object.entries(d.sections).filter(([k, v]) =>
      differs(now.sections[k as keyof ProfileSections], v),
    ),
  );
  if (Object.keys(sections).length) out.sections = sections;
  if (Object.keys(d.privacy).length) out.privacy = d.privacy;
  return out;
}
const withChanges = (me: MyRichProfile, c: Record<string, unknown> | null): Draft => {
  const base = toDraft(me);
  const x = (c ?? {}) as Partial<Draft>;
  return {
    ...base,
    ...x,
    sections: { ...base.sections, ...(x.sections ?? {}) },
    privacy: x.privacy ?? {},
  };
};

type Eyes = 'everyone' | 'connections' | 'nobody';

/** The profile this draft makes, the way somebody would get it. The server decides for real. */
function previewOf(me: MyRichProfile, d: Draft, eyes: Eyes): RichProfile {
  const privacy = { ...me.privacy, ...d.privacy };
  const viewer = { self: eyes === 'nobody', connection: eyes === 'connections', signedIn: true };
  const can = (f: ProfileField) => audienceSees(privacy[f], viewer);
  const body = patchOf(me, d);
  const sections = { ...me.sections, ...d.sections };
  const shown = Object.fromEntries(
    Object.entries(sections).map(([k, v]) => [
      k,
      can(SECTION_FIELD[k as keyof ProfileSections]) ? v : Array.isArray(v) ? [] : null,
    ]),
  ) as unknown as ProfileSections;
  shown.skillCategories ??= {};
  shown.availability ??= null;
  if (!can('company')) shown.experience = shown.experience.map((e) => ({ ...e, company: '' }));
  const text = (k: 'headline' | 'bio' | 'location' | 'pronouns' | 'phone', f: ProfileField) =>
    can(f) ? d[k].trim() || null : null;
  return {
    ...me,
    isSelf: false,
    displayName: d.displayName || me.displayName,
    headline: text('headline', 'about'),
    bio: text('bio', 'about'),
    location: text('location', 'location'),
    pronouns: text('pronouns', 'personal'),
    phone: text('phone', 'phone'),
    email: can('contact') ? me.email : null,
    birthday: !can('birthday')
      ? null
      : body.birthday === undefined
        ? me.birthday
        : body.birthday && {
            ...body.birthday,
            year: body.birthday.showYear ? (body.birthday.year ?? null) : null,
            showYear: !!body.birthday.showYear,
          },
    avatarUrl: can('photo') ? me.avatarUrl : null,
    bannerUrl: can('banner') ? me.bannerUrl : null,
    socials: can('socials') ? d.socials.filter((s) => s.value.trim()) : [],
    sections: {
      ...shown,
      experience: shown.experience.filter((e) => e.title.trim() || e.company.trim()),
      education: shown.education.filter((e) => e.school.trim()),
      languages: shown.languages.filter((l) => l.name.trim()),
      websites: shown.websites.filter((w) => w.url.trim()),
    },
    attributes: can('attributes') ? me.attributes : [],
    // Every basic line has its own audience; Review adds them.
    basics: [],
    hidden: [],
  };
}

export function ProfileStudio({
  target,
  onClose,
}: {
  target: StudioTarget | null;
  onClose: () => void;
}) {
  const zone = useZoneSurface();
  // Closing goes through the content, which keeps what was typed.
  const leave = React.useRef<() => void>(onClose);
  return (
    <DialogPrimitive.Root open={!!target} onOpenChange={(o) => !o && leave.current()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          ref={liftOverDialogs}
          className="fixed inset-0 z-[54] bg-black/50 backdrop-blur-sm data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]"
        />
        <DialogPrimitive.Content
          {...zone}
          ref={liftOverDialogs}
          aria-describedby={undefined}
          data-testid="profile-studio"
          onInteractOutside={(e) => e.preventDefault()}
          className={cn(
            'fixed inset-0 z-[55] m-auto flex flex-col overflow-hidden bg-surface shadow-lg focus:outline-none sm:h-fit sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl sm:border sm:border-border',
            target?.mode === 'one'
              ? 'sm:w-[min(680px,calc(100vw-2rem))]'
              : 'sm:h-[min(780px,calc(100dvh-2rem))] sm:w-[min(1140px,calc(100vw-2rem))]',
          )}
        >
          {target ? <Studio target={target} onClose={onClose} leave={leave} /> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Studio({
  target,
  onClose,
  leave,
}: {
  target: StudioTarget;
  onClose: () => void;
  leave: React.RefObject<() => void>;
}) {
  const me = useMyProfile();
  const saved = useProfileDraft();
  const { data: completion } = useCompletion();
  const { state } = useEngine();
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const online = state.connectivity !== 'offline';
  const steps = studioSteps();
  const guided = target.mode === 'guided';
  const one = target.mode === 'one';
  const [step, setStep] = React.useState<ProfileStep>(target.step ?? 'intro');
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [busy, setBusy] = React.useState<'draft' | 'next' | 'save' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(false);
  const [seen, setSeen] = React.useState<ReadonlySet<ProfileStep>>(new Set());
  const [published, setPublished] = React.useState(false);
  const body = React.useRef<HTMLDivElement>(null);
  const p = me.data;

  // A draft from before opens where it was left, on any device.
  const started = React.useRef(false);
  React.useEffect(() => {
    if (!p || started.current) return;
    started.current = true;
    if (!guided) return setDraft(withChanges(p, null));
    void saved.load().then((d) => {
      setDraft(withChanges(p, d?.data ?? null));
      if (d && !target.step && steps.includes(d.step)) setStep(d.step);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);

  const i = Math.max(0, steps.indexOf(step));
  const go = (to: ProfileStep | undefined) => {
    if (!to) return;
    setSeen((s) => new Set([...s, step]));
    setError(null);
    setStep(to);
    body.current?.scrollTo({ top: 0 });
  };
  const patch = p && draft ? patchOf(p, draft) : {};
  const dirty = Object.keys(patch).length > 0;

  const problem = () => {
    if (!draft?.displayName.trim())
      return { step: 'intro' as const, text: 'Your name is missing.' };
    const r = UpdateRichProfileSchema.safeParse(patch);
    if (r.success) return null;
    const key = String(r.error.issues[0]?.path[0] ?? '');
    return {
      step: FIELD_STEP[key] ?? step,
      text:
        sectionsProblem(patch as Partial<ProfileSections>) ?? 'Something is not filled in right.',
    };
  };
  const keep = async (at: ProfileStep) => {
    if (!p || !draft) return;
    const data = changesOf(p, draft);
    await saved.save(Object.keys(data).length ? { step: at, data } : null);
  };
  const fail = (e: unknown) => setError((e as Error).message);

  const next = async () => {
    const to = steps[i + 1];
    setBusy('next');
    try {
      await keep(to ?? step);
      go(to);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const keepAndClose = async () => {
    setBusy('draft');
    try {
      await keep(step);
      if (dirty)
        toast({
          title: 'Saved as a draft',
          description: 'Only you see it. Go on from your profile whenever you like.',
          tone: 'success',
        });
      onClose();
    } catch (e) {
      fail(e);
      setAsking(true);
    } finally {
      setBusy(null);
    }
  };
  const publish = async () => {
    const wrong = problem();
    if (wrong) {
      if (!one) setStep(wrong.step);
      return setError(wrong.text);
    }
    setBusy('save');
    setError(null);
    try {
      if (dirty) await me.update(patch);
      if (guided) {
        await saved.save(null);
        setPublished(true);
      } else {
        toast({ title: 'Profile saved', tone: 'success' });
        onClose();
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  leave.current = () => {
    if (busy) return;
    if (!dirty || published) onClose();
    else if (guided) void keepAndClose();
    else setAsking(true);
  };

  const parts =
    p && draft
      ? profileParts({
          headline: !!draft.headline.trim(),
          bio: !!draft.bio.trim(),
          place: !!(
            draft.location.trim() ||
            draft.sections.place?.city ||
            draft.sections.place?.country
          ),
          photo: !!(p.avatarUrl || Object.values(p.identity?.photos ?? {}).some(Boolean)),
          experience: draft.sections.experience.filter((e) => e.title.trim() || e.company.trim())
            .length,
          education: draft.sections.education.filter((e) => e.school.trim()).length,
          skills: draft.sections.skills.length,
          interests: draft.sections.interests.length,
          languages: draft.sections.languages.filter((l) => l.name.trim()).length,
          // The avatar has a studio of its own: take what the server said about it.
          avatar: !completion?.parts.length
            ? null
            : completion.parts.some((x) => x.missing.some((m) => m.tab === 'avatar'))
              ? false
              : completion.parts.find((x) => x.id === 'spare')?.total === 3
                ? true
                : null,
        })
      : [];
  const percent = completionPercent(parts);
  const done: Record<ProfileStep, boolean> = {
    intro: !!draft?.headline.trim() && !!draft.bio.trim(),
    photos: !!p?.avatarUrl,
    basic:
      !!(draft?.sections.place?.country || draft?.location.trim()) &&
      !!draft?.sections.languages.length,
    skills: (draft?.sections.skills.length ?? 0) >= COMPLETE_SKILLS,
    identity: !!p?.attributes?.length,
    availability: !!draft?.sections.availability,
    experience: !!(draft?.sections.experience.length || draft?.sections.education.length),
    interests: (draft?.sections.interests.length ?? 0) >= COMPLETE_INTERESTS,
    links: !!(draft?.socials.length || draft?.sections.websites.length),
    privacy:
      !!completion?.privacyChosen ||
      !!Object.keys(draft?.privacy ?? {}).length ||
      seen.has('privacy'),
    review: false,
  };
  const now = STEPS[step];
  const title = one ? now.title : guided ? 'Complete my profile' : 'Edit profile';

  if (published && p)
    return (
      <Published
        p={p}
        percent={percent}
        onClose={onClose}
        missing={parts.flatMap((x) => x.missing)}
      />
    );

  return (
    <>
      <header className="shrink-0 border-b border-border px-4 pb-3 pt-3.5 sm:px-5">
        <div className="flex items-center gap-3">
          {guided ? <PercentRing percent={percent} /> : null}
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="truncate font-display text-[17px] font-bold leading-6 text-text">
              {title}
            </DialogPrimitive.Title>
            <p className="truncate text-meta text-text-muted">
              {guided
                ? `Step ${i + 1} of ${steps.length}: ${now.short}`
                : one
                  ? now.text
                  : 'Pick a part, change it and save'}
            </p>
          </div>
          <DialogPrimitive.Close
            aria-label="Close"
            className="grid size-10 shrink-0 place-items-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <X className="size-5" aria-hidden />
          </DialogPrimitive.Close>
        </div>
        {guided ? (
          <ol className="mt-3 flex gap-1" aria-hidden>
            {steps.map((s, n) => (
              <li key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                <motion.span
                  className="block h-full rounded-full"
                  style={{ background: STEPS[s].tone }}
                  initial={false}
                  animate={{ width: n <= i ? '100%' : '0%' }}
                  transition={{ duration: reduce ? 0 : 0.35 }}
                />
              </li>
            ))}
          </ol>
        ) : null}
      </header>

      {one ? null : (
        <nav
          aria-label="Parts of your profile"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 md:hidden"
        >
          {steps.map((s) => (
            <StepButton
              key={s}
              step={s}
              on={s === step}
              done={done[s]}
              onClick={() => go(s)}
              small
            />
          ))}
        </nav>
      )}

      <div className="flex min-h-0 flex-1">
        {one ? null : (
          <nav
            aria-label="Parts of your profile"
            className="hidden w-[212px] shrink-0 flex-col gap-0.5 overflow-y-auto border-e border-border p-2.5 md:flex"
          >
            {steps.map((s) => (
              <StepButton key={s} step={s} on={s === step} done={done[s]} onClick={() => go(s)} />
            ))}
          </nav>
        )}
        <div ref={body} className="min-w-0 flex-1 overflow-y-auto" data-testid={`studio-${step}`}>
          {!p || !draft ? (
            <LogoLoader label="Loading your profile…" size="sm" row />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={reduce ? false : { opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: -12 }}
                transition={{ duration: 0.2 }}
                className={cn(
                  'mx-auto flex flex-col gap-5 p-4 sm:p-6',
                  step === 'review' ? '' : 'max-w-[640px]',
                )}
              >
                {one ? null : (
                  <div className="flex items-center gap-3.5">
                    <span
                      aria-hidden
                      className="grid size-12 shrink-0 place-items-center rounded-full"
                      style={{ background: `${now.tone}1f`, color: now.tone }}
                    >
                      <now.icon className="size-[22px]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-[19px] font-bold leading-6 text-text">
                        {guided && step === 'intro'
                          ? `Hello ${p.displayName.split(' ')[0]}, introduce yourself`
                          : now.title}
                      </h2>
                      <p className="mt-0.5 text-meta text-text-muted">{now.text}</p>
                    </div>
                  </div>
                )}
                <StepForm
                  step={step}
                  me={me}
                  p={p}
                  draft={draft}
                  setDraft={setDraft}
                  online={online}
                />
              </motion.div>
            </AnimatePresence>
          )}
        </div>
        {one || step === 'review' || !p || !draft ? null : (
          <aside
            aria-label="Preview"
            className="hidden w-[316px] shrink-0 flex-col gap-2.5 overflow-y-auto border-s border-border bg-surface-sunken/50 p-3.5 lg:flex"
          >
            <p className="px-1 text-meta text-text-muted">What everyone will see</p>
            <PreviewCard p={previewOf(p, draft, 'everyone')} />
          </aside>
        )}
      </div>

      <footer className="shrink-0 border-t border-border bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        {error ? (
          <p role="alert" className="mb-2 text-meta text-danger">
            {error}
          </p>
        ) : !online ? (
          <p className="mb-2 text-meta text-warning">You are offline. Saving needs a connection.</p>
        ) : null}
        {asking ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-48 text-label font-normal text-text">
              Leave without saving your changes?
            </p>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={onClose} data-testid="studio-discard">
              Discard
            </Button>
          </div>
        ) : guided ? (
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous step"
              disabled={i === 0 || !!busy}
              onClick={() => go(steps[i - 1])}
              data-testid="studio-back"
            >
              <ArrowLeft className="rtl:-scale-x-100" />
            </Button>
            <Button
              variant="ghost"
              disabled={!online || !!busy}
              loading={busy === 'draft'}
              onClick={() => void keepAndClose()}
              data-testid="studio-draft"
            >
              <span className="sm:hidden">Save draft</span>
              <span className="hidden sm:inline">Save as draft</span>
            </Button>
            <span className="flex-1" />
            {step === 'review' ? (
              <Button
                loading={busy === 'save'}
                disabled={!online || !!busy}
                onClick={() => void publish()}
                data-testid="studio-publish"
              >
                <Check /> Publish profile
              </Button>
            ) : (
              <>
                {step === 'intro' ? null : (
                  <Button
                    variant="ghost"
                    disabled={!!busy}
                    onClick={() => go(steps[i + 1])}
                    data-testid="studio-skip"
                  >
                    Skip
                  </Button>
                )}
                <Button
                  loading={busy === 'next'}
                  disabled={!online || !!busy || !draft?.displayName.trim()}
                  onClick={() => void next()}
                  data-testid="studio-next"
                >
                  <span className="sm:hidden">Continue</span>
                  <span className="hidden sm:inline">Save and continue</span>
                  <ArrowRight className="rtl:-scale-x-100" />
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => leave.current()}>
              {dirty ? 'Cancel' : 'Close'}
            </Button>
            <Button
              loading={busy === 'save'}
              disabled={!dirty || !online || !!busy}
              onClick={() => void publish()}
              data-testid="profile-save"
            >
              Save
            </Button>
          </div>
        )}
      </footer>
    </>
  );
}

function StepButton({
  step,
  on,
  done,
  onClick,
  small,
}: {
  step: ProfileStep;
  on: boolean;
  done: boolean;
  onClick: () => void;
  small?: boolean;
}) {
  const s = STEPS[step];
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (on && small) ref.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [on, small]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={on ? 'step' : undefined}
      data-testid={small ? undefined : `studio-step-${step}`}
      className={cn(
        'flex shrink-0 items-center gap-2.5 rounded-full text-start text-meta transition-colors',
        small ? 'h-10 px-3' : 'min-h-11 px-2',
        on ? 'bg-accent-soft font-semibold text-text' : 'text-text-muted hover:bg-surface-raised',
      )}
    >
      <span
        aria-hidden
        className="relative grid size-7 shrink-0 place-items-center rounded-full"
        style={{ background: `${s.tone}1f`, color: s.tone }}
      >
        <s.icon className="size-3.5" />
        {done ? (
          <span className="absolute -bottom-0.5 -end-0.5 grid size-3.5 place-items-center rounded-full bg-[#16a34a] text-white ring-2 ring-surface">
            <Check className="size-2" strokeWidth={4} />
          </span>
        ) : null}
      </span>
      <span className="truncate">{s.short}</span>
      {done ? <span className="sr-only">, done</span> : null}
    </button>
  );
}

const Group = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <section className="flex flex-col gap-3 border-t border-border pt-5">
    <div>
      <h3 className="text-label font-semibold text-text">{title}</h3>
      {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
    </div>
    {children}
  </section>
);

/** Something people rarely need, one tap away. */
const Extra = ({
  label,
  open,
  children,
}: {
  label: string;
  open?: boolean;
  children: React.ReactNode;
}) => (
  <details open={open} className="group rounded-2xl border border-border px-4">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-label text-text [&::-webkit-details-marker]:hidden">
      <Plus
        className="size-4 text-text-subtle transition-transform group-open:rotate-45"
        aria-hidden
      />
      {label}
    </summary>
    <div className="flex flex-col gap-4 pb-4 pt-1">{children}</div>
  </details>
);

const HEADLINES = [
  'Student who loves…',
  'Teacher and proud parent',
  'I build things for the web',
  'Homemaker, home cook, storyteller',
];
const STARTERS = ['I live in ', 'I work with ', 'In my free time I ', 'Talk to me about '];

function StepForm({
  step,
  me,
  p,
  draft,
  setDraft,
  online,
}: {
  step: ProfileStep;
  me: ReturnType<typeof useMyProfile>;
  p: MyRichProfile;
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  online: boolean;
}) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  const sections = (x: Partial<ProfileSections>) =>
    setDraft((d) => (d ? { ...d, sections: { ...d.sections, ...x } } : d));
  const setPrivacy = (f: ProfileField, a: ProfileAudience) =>
    setDraft((d) => (d ? { ...d, privacy: { ...d.privacy, [f]: a } } : d));
  // The shared fields only know the older draft; the privacy part stays as it is.
  const fields = {
    draft,
    setDraft: setDraft as unknown as React.Dispatch<
      React.SetStateAction<ProfileDraftValues | null>
    >,
  };
  const edit = { value: draft.sections, onChange: sections };
  // Saved on the spot (basic information, attributes): the draft takes over what followed from it.
  const taken = (next: MyRichProfile) =>
    setDraft((d) => {
      if (!d) return d;
      const now = toDraft(next);
      const before = toDraft(p);
      const { privacy, sections: own, ...rest } = d;
      const { location: _l, birthday: _b, phone: _p, contact: _c, ...others } = privacy;
      return {
        ...rest,
        phone: now.phone,
        bDay: now.bDay,
        bMonth: now.bMonth,
        bYear: now.bYear,
        showYear: now.showYear,
        headline: d.headline === before.headline ? now.headline : d.headline,
        sections: {
          ...own,
          place: now.sections.place,
          gender: now.sections.gender,
          relationship: now.sections.relationship,
        },
        privacy: others,
      };
    });
  const who = (f: ProfileField) => (
    <AudienceSelect
      label={PROFILE_FIELD_LABELS[f].label}
      value={draft.privacy[f] ?? p.privacy[f]}
      options={SIMPLE_AUDIENCES}
      onChange={(a) => setPrivacy(f, a)}
    />
  );
  switch (step) {
    case 'intro':
      return (
        <>
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <Field label="Your name" htmlFor="st-name">
              <Input
                id="st-name"
                value={draft.displayName}
                maxLength={80}
                onChange={(e) => set('displayName', e.target.value)}
              />
            </Field>
            <Field label="Pronouns" htmlFor="st-pronouns" hint="Optional">
              <Input
                id="st-pronouns"
                value={draft.pronouns}
                maxLength={30}
                placeholder="she/her, he/him"
                onChange={(e) => set('pronouns', e.target.value)}
              />
            </Field>
          </div>
          <div>
            <Field
              label="You in one line"
              htmlFor="st-headline"
              hint={`It stands under your name. ${draft.headline.length}/160`}
            >
              <Input
                id="st-headline"
                value={draft.headline}
                maxLength={160}
                placeholder="What would you like to be known for?"
                onChange={(e) => set('headline', e.target.value)}
              />
            </Field>
            {draft.headline ? null : (
              <Ideas items={HEADLINES} onPick={(x) => set('headline', x.replace('…', ' '))} />
            )}
          </div>
          <div>
            <Field
              label="About you"
              htmlFor="st-bio"
              hint={`Two or three sentences are plenty. ${draft.bio.length}/1000`}
            >
              <Textarea
                id="st-bio"
                rows={4}
                value={draft.bio}
                maxLength={1000}
                placeholder="What you do, what you love, what people can talk to you about"
                onChange={(e) => set('bio', e.target.value)}
              />
            </Field>
            <Ideas
              items={STARTERS}
              onPick={(x) => {
                set('bio', `${draft.bio}${draft.bio && !/\s$/.test(draft.bio) ? ' ' : ''}${x}`);
                document.getElementById('st-bio')?.focus();
              }}
            />
          </div>
          <Extra label="How are you today?" open={!!draft.moodEmoji}>
            <MoodFields {...fields} />
          </Extra>
        </>
      );
    case 'photos':
      return (
        <>
          <PhotosTab me={me} online={online} />
          <p className="text-meta text-text-subtle">Photos are saved as soon as you choose them.</p>
          <div className="flex flex-col gap-3 border-t border-border pt-5">
            {(['photo', 'banner'] as const).map((f) => (
              <div key={f} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-label font-normal text-text">
                  Who sees your {f === 'photo' ? 'photo' : 'cover'}
                </span>
                {who(f)}
              </div>
            ))}
          </div>
          {isConnect() ? null : (
            <Extra label="Colours and links of your profile">
              <ProfileLook me={p} online={online} onSaved={(v) => me.put(v)} />
            </Extra>
          )}
        </>
      );
    case 'identity':
      return (
        <>
          <AttributesEditor online={online} onSaved={taken} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-label font-normal text-text">
              Who sees your attributes
            </span>
            {who('attributes')}
          </div>
          <Group title="Status badge" hint="A label below your photo. It never covers your face.">
            <BadgeEditor
              name={draft.displayName || p.displayName}
              seed={p.userId}
              photo={avatarUrl(p.avatarUrl)}
              online={online}
              onSaved={taken}
            />
          </Group>
        </>
      );
    case 'basic':
      return (
        <>
          <BasicsEditor online={online} onSaved={taken} />
          <Group title="Languages you speak">
            <LanguagesEditor {...edit} />
          </Group>
          <Extra label="More about you">
            <Field
              label="Place in your own words"
              htmlFor="st-location"
              hint="Shown in place of the city and country above."
            >
              <Input
                id="st-location"
                value={draft.location}
                maxLength={100}
                placeholder="Between Mumbai and Goa"
                onChange={(e) => set('location', e.target.value)}
              />
            </Field>
            <PersonalFields {...edit} />
            {isConnect() ? null : <EmailField me={me} online={online} />}
          </Extra>
        </>
      );
    case 'skills':
      return (
        <>
          <Group title="Career">
            <BasicsEditor groups={['career']} online={online} onSaved={taken} />
          </Group>
          <FieldOfWork {...edit} />
          <SkillsEditor {...edit} />
          <AboutWriter {...edit} me={p} />
          <Extra
            label="Specialisations and industries"
            open={
              !!(
                draft.sections.specialisations?.length || draft.sections.industryExperience?.length
              )
            }
          >
            <ExpertiseEditor {...edit} />
          </Extra>
          <Extra label="Awards and recognition" open={!!draft.sections.awards.length}>
            <AwardsEditor {...edit} />
          </Extra>
          <Extra label="Projects and portfolio" open={!!draft.sections.projects.length}>
            <ProjectsEditor {...edit} known={p.media ?? {}} />
          </Extra>
        </>
      );
    case 'experience':
      return (
        <>
          <WorkTab {...edit} links={!isConnect()} />
          <Group title="Education">
            <EducationTab {...edit} />
          </Group>
          <Extra label="Volunteer work" open={!!draft.sections.volunteer?.length}>
            <VolunteerEditor {...edit} />
          </Extra>
          <Extra label="Publications" open={!!draft.sections.publications?.length}>
            <PublicationsEditor {...edit} />
          </Extra>
          <Extra label="What stands on top" open={draft.sections.featured.some((f) => f.ref)}>
            <FeaturedPick {...edit} />
          </Extra>
        </>
      );
    case 'availability':
      return (
        <>
          <AvailabilityEditor {...edit} />
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
            <span className="min-w-0 flex-1 text-label font-normal text-text">Who sees this</span>
            {who('availability')}
          </div>
        </>
      );
    case 'interests':
      return <Interests {...edit} />;
    case 'links':
      return (
        <>
          <WebsitesEditor {...edit} />
          {(['career', 'social'] as const).map((side) => (
            <SocialLinksEditor
              key={side}
              side={side}
              value={draft.socials}
              onChange={(socials) => set('socials', socials)}
            />
          ))}
        </>
      );
    case 'privacy':
      return (
        <>
          <ul className="flex flex-col gap-2">
            {PRIVACY_ROWS.filter(([f]) => !isConnect() || !OUTSIDE.includes(f)).map(
              ([f, label, hint]) => (
                <PrivacyRow
                  key={f}
                  field={f}
                  label={label}
                  hint={hint}
                  value={draft.privacy[f] ?? p.privacy[f]}
                  onChange={(a) => setPrivacy(f, a)}
                />
              ),
            )}
          </ul>
          <Extra label="Who may open your profile at all">
            <WholeProfilePrivacy me={me} online={online} />
          </Extra>
        </>
      );
    case 'review':
      return <Review p={p} draft={draft} />;
  }
}

const OUTSIDE: readonly ProfileField[] = ['contact', 'phone', 'websites', 'socials'];
const PRIVACY_ROWS: [ProfileField, string, string][] = [
  ['photo', 'Profile photo', 'Hidden: people see your initials'],
  ['banner', 'Cover', 'The strip behind your photo'],
  ['about', 'Introduction', 'Your line and what you wrote about you'],
  ['location', 'Location', 'City and country'],
  ['attributes', 'Attributes', 'The words that describe you'],
  ['languages', 'Languages', 'What you speak'],
  ['personal', 'Personal details', 'Hometown and pronouns'],
  ['work', 'Professional information', 'Jobs, industry, certificates'],
  ['company', 'Company', 'Where you work'],
  ['skills', 'Skills', 'What you are good at'],
  ['education', 'Education', 'Schools and courses'],
  ['awards', 'Awards', 'Recognition you received'],
  ['interests', 'Interests', 'Hobbies and what you enjoy'],
  ['projects', 'Projects', 'Your portfolio'],
  ['publications', 'Publications', 'What you wrote'],
  ['volunteer', 'Volunteer work', 'What you do for others'],
  ['availability', 'Availability', 'Which work and contacts you look for'],
  ['socials', 'Social links', 'Your accounts elsewhere'],
  ['websites', 'Websites', 'Your own pages'],
  ['contact', 'E-mail', 'Your e-mail address'],
  ['phone', 'Phone number', 'Also in other people’s contacts'],
];

/** One part, three plain choices. A finer choice made on the privacy page stays listed. */
function PrivacyRow({
  field,
  label,
  hint,
  value,
  onChange,
}: {
  field: ProfileField;
  label: string;
  hint: string;
  value: ProfileAudience;
  onChange: (a: ProfileAudience) => void;
}) {
  const plain = (SIMPLE_AUDIENCES as readonly string[]).includes(value);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-2 last:border-0">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-label font-normal text-text">{label}</p>
        <p className="text-[12px] text-text-subtle">
          {plain ? hint : `Now: ${PROFILE_AUDIENCE_LABELS[value].label}`}
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label={`Who can see: ${label}`}
        className="flex rounded-full bg-surface-sunken p-1"
      >
        {SIMPLE_AUDIENCES.map((a) => {
          const Icon = AUDIENCE_ICON[a];
          const on = value === a;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`privacy-${field}-${a}`}
              onClick={() => onChange(a)}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors',
                on
                  ? 'bg-surface font-medium text-text shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              <Icon className={cn('size-3.5', on && 'text-accent')} aria-hidden />
              {a === 'connections' ? 'Connections' : PROFILE_AUDIENCE_LABELS[a].label}
            </button>
          );
        })}
      </div>
    </li>
  );
}

const Ideas = ({ items, onPick }: { items: string[]; onPick: (x: string) => void }) => (
  <div className="mt-2 flex flex-wrap gap-1.5">
    {items.map((x) => (
      <button
        key={x}
        type="button"
        onClick={() => onPick(x)}
        className="rounded-full bg-surface-sunken px-3 py-1.5 text-[12.5px] text-text-muted transition-colors hover:bg-accent-soft hover:text-text"
      >
        {x.trim()}
      </button>
    ))}
  </div>
);

function Interests({
  value,
  onChange,
}: {
  value: ProfileSections;
  onChange: (p: Partial<ProfileSections>) => void;
}) {
  const has = (x: string) => value.interests.some((i) => i.toLowerCase() === x.toLowerCase());
  const toggle = (x: string) =>
    onChange({
      interests: has(x)
        ? value.interests.filter((i) => i.toLowerCase() !== x.toLowerCase())
        : [...value.interests, x].slice(0, 30),
    });
  const n = value.interests.length;
  return (
    <>
      <p aria-live="polite" className="text-meta text-text-muted">
        {n >= COMPLETE_INTERESTS
          ? `${n} chosen. Lovely.`
          : `Choose at least ${COMPLETE_INTERESTS}. ${n} so far.`}
      </p>
      {INTEREST_GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h3 className="text-label font-semibold text-text">{g.title}</h3>
          <p className="text-[12px] text-text-subtle">{g.hint}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {g.items.map((x) => {
              const on = has(x);
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(x)}
                  className={cn(
                    'flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-meta transition-[background-color,border-color,transform] active:scale-95',
                    on
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  {on ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    <Plus className="size-3.5 opacity-50" aria-hidden />
                  )}
                  {x}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <TagInput
        id="st-interests"
        label="Something else you enjoy"
        hint="Type it and press Enter."
        values={value.interests}
        onChange={(interests) => onChange({ interests })}
        max={30}
        placeholder="Chess, bird watching…"
      />
    </>
  );
}

/** The card people meet first, made from a profile. */
function PreviewCard({ p }: { p: RichProfile }) {
  const s = p.sections;
  const place = p.location || s.place?.city || null;
  return (
    <IdentityCard
      cover={{
        url: avatarUrl(p.bannerUrl),
        framing: p.bannerFraming,
        seed: p.userId,
      }}
      portrait={
        <Portrait
          name={p.displayName}
          seed={p.userId}
          src={avatarUrl(p.avatarUrl)}
          frame={badgeRing(p.badge)}
        />
      }
      badge={p.badge ? <StatusBadge badge={p.badge} /> : null}
      tags={p.attributes?.length ? <AttributeTags items={p.attributes} /> : null}
      name={p.displayName}
      under={
        <>
          {p.handle ? <span>@{p.handle}</span> : null}
          {p.pronouns ? <span>{p.pronouns}</span> : null}
          {s.category ? (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] text-accent">
              {s.category}
            </span>
          ) : null}
        </>
      }
      headline={
        p.headline ? (
          <p className="break-words text-label font-normal text-text">{p.headline}</p>
        ) : null
      }
      about={
        p.bio ? (
          <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-meta text-text-muted">
            {p.bio}
          </p>
        ) : null
      }
      facts={[
        ...(place ? [{ key: 'place', icon: <MapPin />, text: place }] : []),
        ...(s.industry ? [{ key: 'work', icon: <BriefcaseBusiness />, text: s.industry }] : []),
      ]}
    />
  );
}

function Review({ p, draft }: { p: MyRichProfile; draft: Draft }) {
  const [wide, setWide] = React.useState(false);
  const [eyes, setEyes] = React.useState<Eyes>('everyone');
  const lines = useMyBasics().data?.fields ?? [];
  const seen: RichProfile = {
    ...previewOf(p, draft, eyes),
    // City, country and birthday stand in a place of their own.
    basics: lines.flatMap((l) =>
      l.value &&
      !['country', 'city', 'dateOfBirth'].includes(l.id) &&
      (eyes === 'nobody' ||
        l.audience === 'everyone' ||
        (eyes === 'connections' && l.audience === 'connections'))
        ? [{ id: l.id, value: l.value }]
        : [],
    ),
  };
  const pick = 'flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors';
  return (
    <div className="flex flex-col gap-3" data-testid="studio-preview">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Seen by"
          className="flex rounded-full bg-surface-sunken p-1"
        >
          {(
            [
              ['everyone', 'Everyone'],
              ['connections', 'Connections'],
              ['nobody', 'Only me'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={eyes === id}
              onClick={() => setEyes(id)}
              className={cn(
                pick,
                eyes === id ? 'bg-surface font-medium text-text shadow-sm' : 'text-text-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <DeviceSwitch wide={wide} onChange={setWide} />
      </div>
      <div className="overflow-x-auto rounded-3xl bg-surface-sunken p-3 sm:p-4">
        <div
          className={cn(
            'mx-auto overflow-hidden rounded-3xl border border-border bg-bg p-1.5 transition-[width]',
            wide ? 'w-[960px]' : 'w-full max-w-[390px]',
          )}
        >
          <ProfileLayout compact testId="preview-page" card={<PreviewCard p={seen} />}>
            <AboutCards p={seen} />
          </ProfileLayout>
        </div>
      </div>
    </div>
  );
}

function Published({
  p,
  percent,
  missing,
  onClose,
}: {
  p: MyRichProfile;
  percent: number;
  missing: { label: string }[];
  onClose: () => void;
}) {
  return (
    <div
      className="m-auto flex w-full max-w-[420px] flex-col gap-4 overflow-y-auto p-5"
      data-testid="studio-published"
    >
      <DialogPrimitive.Title className="text-center font-display text-[21px] font-extrabold text-text">
        Your profile is live
      </DialogPrimitive.Title>
      <PreviewCard p={p} />
      <div className="flex items-center gap-3 rounded-3xl bg-surface-sunken p-3.5">
        <PercentRing percent={percent} />
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          {missing.length
            ? `Still open, whenever you like: ${missing
                .slice(0, 3)
                .map((m) => m.label.toLowerCase())
                .join(', ')}.`
            : 'Everything is filled in. The blue tick stands next to your name.'}
        </p>
      </div>
      <Button className="w-full" onClick={onClose} data-testid="studio-done">
        See my profile
      </Button>
    </div>
  );
}
