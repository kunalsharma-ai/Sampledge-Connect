'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  ExternalLink,
  FileText,
  FolderKanban,
  GraduationCap,
  Layers,
  MapPin,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Star,
  ThumbsUp,
  Trophy,
  Video,
  Heart,
} from 'lucide-react';
import {
  AWARD_KIND_LABELS,
  CAREER_EVENT_LABELS,
  EMPLOYMENT_LABELS,
  PROJECT_KIND_LABELS,
  SKILL_CATEGORY_LABELS,
  careerTimeline,
  companyHost,
  experienceSpan,
  groupSkills,
  monthYearText,
  sortExperience,
  type CareerEventKind,
  type Experience,
  type PortfolioProject,
  type ProfileEditTab,
  type RichProfile,
  type SkillEndorsement,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { useEndorse } from '@/lib/identity';
import { SectionCard } from './profile-sections-view';

export type CareerTab = 'overview' | 'portfolio' | 'timeline' | 'credentials';

const EMPTY: never[] = [];
const host = (u: string) => companyHost(u) ?? u;

/** Months of experience across roles (overlaps counted once), for "8 yrs experience". */
function yearsOfExperience(list: Experience[]): number {
  const now = new Date();
  const ranges = list
    .map((e) => {
      const s = e.start.year * 12 + ((e.start.month ?? 1) - 1);
      const en = e.end
        ? e.end.year * 12 + ((e.end.month ?? 12) - 1)
        : now.getFullYear() * 12 + now.getMonth();
      return [s, en] as const;
    })
    .sort((a, b) => a[0] - b[0]);
  let months = 0;
  let cur: [number, number] | null = null;
  for (const [s, e] of ranges) {
    if (!cur || s > cur[1]) {
      if (cur) months += cur[1] - cur[0] + 1;
      cur = [s, e];
    } else cur[1] = Math.max(cur[1], e);
  }
  if (cur) months += cur[1] - cur[0] + 1;
  return Math.floor(months / 12);
}

/**
 * CareerSpace: the professional side of a profile (LinkedIn depth plus portfolio, timeline and
 * endorsements). Everything shown comes from the sections the server let this viewer see.
 */
export function CareerSpace({
  p,
  tab,
  onTab,
  onEdit,
  onMessage,
}: {
  p: RichProfile;
  tab: CareerTab;
  onTab: (t: CareerTab) => void;
  onEdit?: (tab?: ProfileEditTab) => void;
  onMessage?: () => void;
}) {
  const s = p.sections;
  const [open, setOpen] = React.useState<PortfolioProject | null>(null);
  const projects = s.projects ?? EMPTY;
  const media = p.media ?? {};
  if (tab === 'portfolio')
    return (
      <>
        <Portfolio p={p} projects={projects} onOpen={setOpen} onEdit={onEdit} />
        <ProjectDialog p={p} project={open} onClose={() => setOpen(null)} />
      </>
    );
  if (tab === 'timeline') return <CareerTimelineView p={p} onEdit={onEdit} />;
  if (tab === 'credentials') return <Credentials p={p} onEdit={onEdit} />;
  const featured = projects.filter((x) => x.featured);
  return (
    <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_330px]" data-testid="careerspace">
      <div className="flex min-w-0 flex-col gap-4">
        {s.careerSummary || p.isSelf ? (
          <SectionCard
            title="About"
            icon={<Sparkles />}
            tone="work"
            testId="career-about"
            action={
              p.isSelf && onEdit ? (
                <EditLink onClick={() => onEdit('career')} label="Edit About" />
              ) : null
            }
          >
            {s.careerSummary ? (
              <ClampText text={s.careerSummary} />
            ) : (
              <p className="text-label font-normal text-text-subtle">
                {p.hidden.includes('about')
                  ? 'Private.'
                  : p.isSelf
                    ? 'Write a professional summary: your background, expertise and what you want next. “Help me write” makes it quick.'
                    : 'No professional summary yet.'}
              </p>
            )}
          </SectionCard>
        ) : null}
        {featured.length ? (
          <SectionCard
            title="Featured projects"
            icon={<Star />}
            tone="featured"
            testId="career-featured"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {featured.map((x, i) => (
                <ProjectCard
                  key={x.id}
                  project={x}
                  media={media}
                  big={i === 0 && featured.length !== 2}
                  onOpen={() => setOpen(x)}
                />
              ))}
            </div>
          </SectionCard>
        ) : null}
        {s.experience.length || p.isSelf ? (
          <ExperienceTimeline p={p} onEdit={onEdit} onOpenProject={setOpen} />
        ) : null}
        <EducationTimeline p={p} onEdit={onEdit} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Snapshot p={p} onTab={onTab} onMessage={onMessage} />
        <SkillsCard p={p} onEdit={onEdit} />
        {s.interests.length ? (
          <SectionCard title="Interests" icon={<Heart />} tone="skills" testId="career-interests">
            <div className="flex flex-wrap gap-1.5">
              {s.interests.map((i) => (
                <span
                  key={i}
                  className="rounded-full bg-surface-raised px-3 py-1 text-meta text-text"
                >
                  {i}
                </span>
              ))}
            </div>
          </SectionCard>
        ) : null}
      </div>
      <ProjectDialog p={p} project={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function EditLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 rounded-full px-2 py-1 text-meta font-medium text-text-muted hover:bg-surface-raised hover:text-text"
      aria-label={label}
    >
      <Pencil className="size-3.5" aria-hidden /> Edit
    </button>
  );
}

function ClampText({ text }: { text: string }) {
  const [more, setMore] = React.useState(false);
  const long = text.length > 420;
  return (
    <div>
      <p
        className={cn(
          'whitespace-pre-wrap text-label font-normal leading-relaxed text-text',
          !more && long && 'line-clamp-6',
        )}
      >
        {text}
      </p>
      {long ? (
        <button
          className="mt-1 text-meta font-semibold text-accent"
          onClick={() => setMore((v) => !v)}
        >
          {more ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

/** Current role, industry, location, Open to work and real counts from the profile. */
function Snapshot({
  p,
  onTab,
  onMessage,
}: {
  p: RichProfile;
  onTab: (t: CareerTab) => void;
  onMessage?: () => void;
}) {
  const s = p.sections;
  const jobs = sortExperience(s.experience);
  const now = jobs.find((e) => !e.end) ?? null;
  const years = jobs.length ? yearsOfExperience(jobs) : 0;
  const endorsements = (p.endorsements ?? []).reduce((n, e) => n + e.count, 0);
  const portfolio = s.websites[0]?.url ?? s.featured[0]?.url ?? null;
  const tiles: { label: string; value: number; go?: CareerTab }[] = [
    { label: years === 1 ? 'Year' : 'Years', value: years },
    { label: 'Projects', value: (s.projects ?? EMPTY).length, go: 'portfolio' },
    {
      label: 'Credentials',
      value: s.certifications.length + (s.awards ?? EMPTY).length,
      go: 'credentials',
    },
    { label: 'Endorsements', value: endorsements },
  ];
  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-black/10 p-5 text-white shadow-lg"
      style={{
        background:
          'linear-gradient(135deg, var(--sc-look-a, #0f172a), var(--sc-look-b, #312e81) 60%, var(--sc-look-c, #075985))',
      }}
      data-testid="career-snapshot"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-amber-400/25 blur-2xl"
      />
      <p className="text-meta font-semibold uppercase tracking-[0.18em] text-amber-300">
        Professional snapshot
      </p>
      {now ? (
        <p className="mt-2 text-body font-semibold">
          {now.title}
          {now.company ? (
            <span className="font-normal text-white/75"> at {now.company}</span>
          ) : null}
        </p>
      ) : p.title ? (
        <p className="mt-2 text-body font-semibold">{p.title}</p>
      ) : null}
      <ul className="mt-2 flex flex-col gap-1 text-meta text-white/80 [&_svg]:size-3.5">
        {s.industry ? (
          <li className="flex items-center gap-1.5">
            <Layers aria-hidden /> {s.industry}
          </li>
        ) : null}
        {p.organizationName && !now ? (
          <li className="flex items-center gap-1.5">
            <Building2 aria-hidden /> {p.organizationName}
          </li>
        ) : null}
        {p.location ? (
          <li className="flex items-center gap-1.5">
            <MapPin aria-hidden /> {p.location}
          </li>
        ) : null}
      </ul>
      {s.openToWork?.enabled ? (
        <p
          className="mt-3 rounded-xl bg-emerald-400/15 px-3 py-2 text-meta text-emerald-200"
          data-testid="career-open-to-work"
        >
          <span className="font-semibold">Open to work</span>
          {s.openToWork.roles.length ? `: ${s.openToWork.roles.join(', ')}` : ''}
        </p>
      ) : null}
      <div className="mt-4 grid grid-cols-4 gap-1.5">
        {tiles.map((t) => (
          <button
            key={t.label}
            type="button"
            disabled={!t.go}
            onClick={() => t.go && onTab(t.go)}
            className="rounded-xl bg-white/10 px-1 py-2 text-center transition enabled:hover:bg-white/20"
          >
            <span className="block font-display text-h3 tabular-nums">{t.value}</span>
            <span className="block truncate text-[11px] text-white/70">{t.label}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {onMessage && !p.isSelf ? (
          <Button
            size="sm"
            className="bg-amber-400 text-slate-900 hover:bg-amber-300"
            onClick={onMessage}
          >
            Message
          </Button>
        ) : null}
        {p.email ? (
          <Button size="sm" variant="secondary" asChild>
            <a href={`mailto:${p.email}`}>Email</a>
          </Button>
        ) : null}
        {portfolio ? (
          <Button size="sm" variant="secondary" asChild>
            <a href={portfolio} target="_blank" rel="noopener noreferrer nofollow">
              Portfolio <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function CompanyLogo({
  e,
  media,
  size = 44,
}: {
  e: Experience;
  media: RichProfile['media'];
  size?: number;
}) {
  const logo = e.logoId ? media?.[e.logoId]?.url : null;
  if (logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo}
        alt=""
        className="shrink-0 rounded-xl border border-border bg-white object-contain"
        style={{ width: size, height: size }}
      />
    );
  const name = e.company || e.title;
  const hue = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl font-display text-label font-bold text-white shadow-sm"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, hsl(${hue} 55% 38%), hsl(${(hue + 40) % 360} 60% 50%))`,
      }}
    >
      {name.trim().slice(0, 2).toUpperCase()}
    </span>
  );
}

function ExperienceTimeline({
  p,
  onEdit,
  onOpenProject,
}: {
  p: RichProfile;
  onEdit?: (tab?: ProfileEditTab) => void;
  onOpenProject: (x: PortfolioProject) => void;
}) {
  const jobs = sortExperience(p.sections.experience);
  const projects = p.sections.projects ?? EMPTY;
  return (
    <SectionCard
      title="Experience"
      icon={<Briefcase />}
      tone="work"
      testId="career-experience"
      action={
        p.isSelf && onEdit ? (
          <EditLink onClick={() => onEdit('work')} label="Edit experience" />
        ) : null
      }
    >
      {!jobs.length ? (
        <p className="text-label font-normal text-text-subtle">
          {p.hidden.includes('work')
            ? 'Private.'
            : p.isSelf
              ? 'Add your roles to build your timeline.'
              : 'Nothing added yet.'}
        </p>
      ) : (
        <ol className="relative flex flex-col gap-5 before:absolute before:bottom-2 before:left-[21px] before:top-2 before:w-0.5 before:bg-gradient-to-b before:from-green-500 before:via-teal-500 before:to-amber-400">
          {jobs.map((e, i) => {
            const linked = projects.filter((x) => x.experienceId === e.id);
            return (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, x: -10 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                className="relative flex gap-3"
              >
                <CompanyLogo e={e} media={p.media} />
                <div className="min-w-0 flex-1">
                  <p className="text-label font-semibold text-text">{e.title}</p>
                  <p className="text-label font-normal text-text">
                    {e.companyUrl ? (
                      <a
                        href={e.companyUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="hover:text-accent hover:underline"
                      >
                        {e.company}
                      </a>
                    ) : (
                      e.company
                    )}
                    {e.employmentType ? (
                      <span className="text-text-muted">
                        {e.company ? ' · ' : ''}
                        {EMPLOYMENT_LABELS[e.employmentType]}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-meta text-text-muted">
                    {experienceSpan(e)}
                    {e.location ? ` · ${e.location}` : ''}
                  </p>
                  {!e.end ? (
                    <span className="mt-1 inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                      Current role
                    </span>
                  ) : null}
                  {e.description ? (
                    <p className="mt-1.5 whitespace-pre-wrap text-label font-normal text-text-muted">
                      {e.description}
                    </p>
                  ) : null}
                  {e.achievements ? (
                    <ul className="mt-2 flex flex-col gap-1">
                      {e.achievements
                        .split('\n')
                        .map((l) => l.replace(/^[-•*]\s*/, '').trim())
                        .filter(Boolean)
                        .map((l, j) => (
                          <li key={j} className="flex gap-2 text-label font-normal text-text">
                            <Trophy
                              className="mt-0.5 size-3.5 shrink-0 text-amber-500"
                              aria-hidden
                            />
                            {l}
                          </li>
                        ))}
                    </ul>
                  ) : null}
                  {e.skills?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {e.skills.map((k) => (
                        <span
                          key={k}
                          className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-text"
                        >
                          {k}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {linked.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {linked.map((x) => (
                        <button
                          key={x.id}
                          onClick={() => onOpenProject(x)}
                          className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-meta text-text hover:border-accent"
                        >
                          <FolderKanban className="size-3.5 text-accent" aria-hidden /> {x.title}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </motion.li>
            );
          })}
        </ol>
      )}
    </SectionCard>
  );
}

function EducationTimeline({
  p,
  onEdit,
}: {
  p: RichProfile;
  onEdit?: (tab?: ProfileEditTab) => void;
}) {
  const list = [...p.sections.education].sort(
    (a, b) => (b.endYear ?? b.startYear ?? 0) - (a.endYear ?? a.startYear ?? 0),
  );
  if (!list.length && !p.isSelf) return null;
  return (
    <SectionCard
      title="Education"
      icon={<GraduationCap />}
      tone="education"
      testId="career-education"
      action={
        p.isSelf && onEdit ? (
          <EditLink onClick={() => onEdit('education')} label="Edit education" />
        ) : null
      }
    >
      {!list.length ? (
        <p className="text-label font-normal text-text-subtle">
          Add your schools, colleges and courses.
        </p>
      ) : (
        <ol className="flex flex-col gap-4">
          {list.map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white">
                <GraduationCap className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-label font-semibold text-text">{e.school}</p>
                {e.degree || e.field ? (
                  <p className="text-label font-normal text-text">
                    {[e.degree, e.field].filter(Boolean).join(', ')}
                  </p>
                ) : null}
                <p className="text-meta text-text-muted">
                  {[
                    e.startYear && e.endYear
                      ? `${e.startYear} – ${e.endYear}`
                      : (e.endYear ?? e.startYear),
                    e.grade ? `Grade: ${e.grade}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {e.achievements ? (
                  <p className="mt-1 text-label font-normal text-text">🏅 {e.achievements}</p>
                ) : null}
                {e.activities ? (
                  <p className="mt-1 text-meta text-text-muted">Activities: {e.activities}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

/** Skills: pinned top skills with endorsements first, then each group. */
function SkillsCard({ p, onEdit }: { p: RichProfile; onEdit?: (tab?: ProfileEditTab) => void }) {
  const { toast } = useToast();
  const endorse = useEndorse(p.userId);
  const [list, setList] = React.useState<SkillEndorsement[]>(p.endorsements ?? []);
  React.useEffect(() => setList(p.endorsements ?? []), [p.endorsements]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const g = groupSkills(p.sections);
  const by = new Map(list.map((e) => [e.skill.toLowerCase(), e]));
  const canEndorse = !p.isSelf && p.isConnection;
  if (!p.sections.skills.length && !p.isSelf) return p.hidden.includes('skills') ? null : null;
  const toggle = async (skill: string) => {
    const on = !by.get(skill.toLowerCase())?.byMe;
    setBusy(skill);
    try {
      setList(await endorse(skill, on));
      if (on)
        toast({
          title: `You endorsed ${p.displayName.split(' ')[0]} for ${skill}`,
          tone: 'success',
        });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const Chip = ({ skill, top }: { skill: string; top?: boolean }) => {
    const e = by.get(skill.toLowerCase());
    return (
      <div
        className={cn(
          'flex items-center gap-2 rounded-xl border px-2.5 py-1.5',
          top ? 'border-amber-400/60 bg-amber-400/10' : 'border-border bg-surface-raised',
        )}
        data-testid={`skill-${skill}`}
      >
        {top ? <Pin className="size-3.5 text-amber-500" aria-hidden /> : null}
        <span className="text-label text-text">{skill}</span>
        {e && e.count ? (
          <span
            className="flex items-center gap-1 text-meta text-text-muted"
            title={e.people.map((x) => x.displayName).join(', ')}
          >
            <span className="flex -space-x-1.5">
              {e.people.slice(0, 3).map((x) => (
                <Avatar
                  key={x.userId}
                  name={x.displayName}
                  src={avatarUrl(x.avatarUrl)}
                  size="xs"
                  className="ring-2 ring-surface"
                />
              ))}
            </span>
            {e.count}
          </span>
        ) : null}
        {canEndorse ? (
          <button
            type="button"
            disabled={busy === skill}
            onClick={() => void toggle(skill)}
            aria-pressed={!!e?.byMe}
            className={cn(
              'ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition',
              e?.byMe
                ? 'bg-accent text-on-accent'
                : 'bg-accent-soft text-accent hover:bg-accent hover:text-on-accent',
            )}
            data-testid={`endorse-${skill}`}
          >
            <ThumbsUp className="size-3" aria-hidden /> {e?.byMe ? 'Endorsed' : 'Endorse'}
          </button>
        ) : null}
      </div>
    );
  };
  return (
    <SectionCard
      title="Skills"
      icon={<BadgeCheck />}
      tone="skills"
      testId="career-skills"
      action={
        p.isSelf && onEdit ? (
          <EditLink onClick={() => onEdit('career')} label="Edit skills" />
        ) : null
      }
    >
      {!p.sections.skills.length ? (
        <p className="text-label font-normal text-text-subtle">Add skills and pin your top 5.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {g.top.length ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-meta font-semibold uppercase tracking-wider text-text-subtle">
                Top skills
              </p>
              {g.top.map((k) => (
                <Chip key={k} skill={k} top />
              ))}
            </div>
          ) : null}
          {g.groups.map((grp) => {
            const rest = grp.skills.filter((k) => !g.top.includes(k));
            if (!rest.length) return null;
            return (
              <div key={grp.category} className="flex flex-col gap-1.5">
                <p className="text-meta font-semibold uppercase tracking-wider text-text-subtle">
                  {SKILL_CATEGORY_LABELS[grp.category]}
                </p>
                <div className="flex flex-col gap-1.5">
                  {rest.map((k) => (
                    <Chip key={k} skill={k} />
                  ))}
                </div>
              </div>
            );
          })}
          {p.sections.languages.length ? (
            <p className="text-meta text-text-muted">
              Languages: {p.sections.languages.map((l) => l.name).join(', ')}
            </p>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

function cover(x: PortfolioProject, media: NonNullable<RichProfile['media']>) {
  const img = x.media.find((m) => m.kind === 'image' && media[m.attachmentId]);
  return img ? media[img.attachmentId]!.url : null;
}

function ProjectCard({
  project: x,
  media,
  big,
  onOpen,
}: {
  project: PortfolioProject;
  media: NonNullable<RichProfile['media']>;
  big?: boolean;
  onOpen: () => void;
}) {
  const img = cover(x, media);
  const hue = [...x.title].reduce((n, c) => n + c.charCodeAt(0), 0) % 360;
  return (
    <motion.button
      type="button"
      whileHover={{ y: -3 }}
      onClick={onOpen}
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-sm hover:shadow-lg',
        big && 'sm:col-span-2',
      )}
      data-testid={`project-${x.id}`}
    >
      <div
        className={cn('relative w-full overflow-hidden', big ? 'aspect-[21/9]' : 'aspect-[16/9]')}
        style={
          img
            ? undefined
            : {
                background: `linear-gradient(135deg, hsl(${hue} 60% 30%), hsl(${(hue + 50) % 360} 70% 50%))`,
              }
        }
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt=""
            className="size-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <FolderKanban className="absolute left-4 top-4 size-8 text-white/80" aria-hidden />
        )}
        <span className="absolute left-3 top-3 flex gap-1.5">
          <span className="rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
            {PROJECT_KIND_LABELS[x.kind]}
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-semibold backdrop-blur',
              x.status === 'ongoing' ? 'bg-teal-500/80 text-white' : 'bg-emerald-500/80 text-white',
            )}
          >
            {x.status === 'ongoing' ? 'Ongoing' : 'Completed'}
          </span>
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-label font-semibold text-text">{x.title}</p>
        {x.outcomes ? (
          <p className="line-clamp-2 text-meta text-emerald-700 dark:text-emerald-300">
            ↗ {x.outcomes}
          </p>
        ) : null}
        {x.description ? (
          <p className="line-clamp-2 text-meta text-text-muted">{x.description}</p>
        ) : null}
        {x.skills.length ? (
          <div className="mt-auto flex flex-wrap gap-1 pt-1">
            {x.skills.slice(0, 4).map((k) => (
              <span
                key={k}
                className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-text-muted"
              >
                {k}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </motion.button>
  );
}

function Portfolio({
  p,
  projects,
  onOpen,
  onEdit,
}: {
  p: RichProfile;
  projects: PortfolioProject[];
  onOpen: (x: PortfolioProject) => void;
  onEdit?: (tab?: ProfileEditTab) => void;
}) {
  const [filter, setFilter] = React.useState<string>('all');
  const kinds = [...new Set(projects.map((x) => x.kind))];
  const shown = projects
    .filter(
      (x) =>
        filter === 'all' || (filter === 'ongoing' ? x.status === 'ongoing' : x.kind === filter),
    )
    .sort((a, b) => Number(b.featured) - Number(a.featured));
  return (
    <section className="flex flex-col gap-3" data-testid="career-portfolio">
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'all', label: `All (${projects.length})` },
          ...(projects.some((x) => x.status === 'ongoing')
            ? [{ id: 'ongoing', label: 'Ongoing' }]
            : []),
          ...kinds.map((k) => ({ id: k, label: PROJECT_KIND_LABELS[k] })),
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              filter === f.id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {f.label}
          </button>
        ))}
        {p.isSelf && onEdit ? (
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            onClick={() => onEdit('career')}
          >
            <Plus /> Add project
          </Button>
        ) : null}
      </div>
      {!shown.length ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-label text-text-subtle">
          {p.hidden.includes('projects')
            ? 'This portfolio is private.'
            : p.isSelf
              ? 'Show your best work: case studies, research, freelance work and side projects.'
              : 'No projects yet.'}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 @3xl:grid-cols-3">
          {shown.map((x) => (
            <ProjectCard key={x.id} project={x} media={p.media ?? {}} onOpen={() => onOpen(x)} />
          ))}
        </div>
      )}
    </section>
  );
}

function ProjectDialog({
  p,
  project: x,
  onClose,
}: {
  p: RichProfile;
  project: PortfolioProject | null;
  onClose: () => void;
}) {
  const media = p.media ?? {};
  const job = x?.experienceId ? p.sections.experience.find((e) => e.id === x.experienceId) : null;
  return (
    <Dialog open={!!x} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={x?.title ?? 'Project'} className="w-[min(860px,calc(100vw-2rem))]">
        {x ? (
          <div
            className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto pr-1"
            data-testid="project-dialog"
          >
            <p className="text-meta text-text-muted">
              {PROJECT_KIND_LABELS[x.kind]} · {x.status === 'ongoing' ? 'Ongoing' : 'Completed'}
              {x.start
                ? ` · ${monthYearText(x.start)}${x.end ? ` – ${monthYearText(x.end)}` : x.status === 'ongoing' ? ' – now' : ''}`
                : ''}
              {job ? ` · ${[job.title, job.company].filter(Boolean).join(', ')}` : ''}
            </p>
            {x.media.filter((m) => m.kind !== 'document' && media[m.attachmentId]).length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {x.media
                  .filter((m) => m.kind !== 'document' && media[m.attachmentId])
                  .map((m) =>
                    m.kind === 'video' ? (
                      <video
                        key={m.attachmentId}
                        src={media[m.attachmentId]!.url}
                        controls
                        className="w-full rounded-xl bg-black"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={m.attachmentId}
                        src={media[m.attachmentId]!.url}
                        alt={m.name ?? ''}
                        className="w-full rounded-xl object-cover"
                      />
                    ),
                  )}
              </div>
            ) : null}
            {x.description ? <Block title="About the project" text={x.description} /> : null}
            {x.role ? <Block title="My contribution" text={x.role} /> : null}
            {x.outcomes ? (
              <Block
                title="Outcomes"
                text={x.outcomes}
                tone="text-emerald-700 dark:text-emerald-300"
              />
            ) : null}
            {x.skills.length ? (
              <div className="flex flex-wrap gap-1.5">
                {x.skills.map((k) => (
                  <span
                    key={k}
                    className="rounded-full bg-accent-soft px-2.5 py-1 text-meta text-text"
                  >
                    {k}
                  </span>
                ))}
              </div>
            ) : null}
            {x.media.some((m) => m.kind === 'document' && media[m.attachmentId]) ||
            x.links.length ? (
              <div className="flex flex-col gap-1.5">
                {x.media
                  .filter((m) => m.kind === 'document' && media[m.attachmentId])
                  .map((m) => (
                    <a
                      key={m.attachmentId}
                      href={media[m.attachmentId]!.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-label text-text hover:border-accent"
                    >
                      <FileText className="size-4 text-accent" aria-hidden /> {m.name ?? 'Document'}
                    </a>
                  ))}
                {x.links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-label text-text hover:border-accent"
                  >
                    {l.type === 'video' ? (
                      <Video className="size-4 text-accent" aria-hidden />
                    ) : l.type === 'document' ? (
                      <FileText className="size-4 text-accent" aria-hidden />
                    ) : (
                      <ExternalLink className="size-4 text-accent" aria-hidden />
                    )}
                    {l.label || host(l.url)}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Block({ title, text, tone }: { title: string; text: string; tone?: string }) {
  return (
    <div>
      <p className="text-meta font-semibold uppercase tracking-wider text-text-subtle">{title}</p>
      <p className={cn('mt-1 whitespace-pre-wrap text-label font-normal text-text', tone)}>
        {text}
      </p>
    </div>
  );
}

const EVENT_TONE: Record<CareerEventKind, string> = {
  education: 'from-orange-500 to-rose-600',
  first_job: 'from-emerald-500 to-teal-600',
  job: 'from-teal-500 to-green-600',
  promotion: 'from-amber-400 to-orange-600',
  certification: 'from-lime-500 to-emerald-600',
  award: 'from-yellow-400 to-amber-600',
  project: 'from-rose-500 to-rose-600',
};
const EVENT_ICON: Record<CareerEventKind, React.ReactNode> = {
  education: <GraduationCap />,
  first_job: <Briefcase />,
  job: <Briefcase />,
  promotion: <Star />,
  certification: <BadgeCheck />,
  award: <Trophy />,
  project: <FolderKanban />,
};

/** The interactive career timeline, built from the sections (nothing stored separately). */
function CareerTimelineView({
  p,
  onEdit,
}: {
  p: RichProfile;
  onEdit?: (tab?: ProfileEditTab) => void;
}) {
  const all = careerTimeline(p.sections);
  const kinds = [...new Set(all.map((e) => e.kind))];
  const [only, setOnly] = React.useState<CareerEventKind | null>(null);
  const list = all.filter((e) => !only || e.kind === only);
  return (
    <section
      className="rounded-3xl border border-border bg-surface p-5"
      data-testid="career-timeline"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setOnly(null)}
          aria-pressed={!only}
          className={cn(
            'rounded-full border px-3 py-1 text-meta',
            !only ? 'border-accent bg-accent text-accent-fg' : 'border-border text-text-muted',
          )}
        >
          Everything ({all.length})
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            onClick={() => setOnly(k)}
            aria-pressed={only === k}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              only === k
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border text-text-muted',
            )}
          >
            {CAREER_EVENT_LABELS[k]}
          </button>
        ))}
      </div>
      {!list.length ? (
        <p className="mt-6 text-center text-label text-text-subtle">
          {p.isSelf
            ? 'Add experience, education, certifications, awards or projects with dates, and your timeline builds itself.'
            : 'No milestones to show yet.'}
          {p.isSelf && onEdit ? (
            <Button size="sm" variant="secondary" className="ml-2" onClick={() => onEdit('work')}>
              Add experience
            </Button>
          ) : null}
        </p>
      ) : (
        <ol className="relative mt-6 flex flex-col gap-4 before:absolute before:bottom-0 before:left-1/2 before:top-0 before:hidden before:w-0.5 before:-translate-x-1/2 before:bg-gradient-to-b before:from-green-500 before:via-teal-500 before:to-amber-400 sm:before:block">
          <AnimatePresence initial={false}>
            {list.map((e, i) => (
              <motion.li
                key={e.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ delay: Math.min(i, 10) * 0.03 }}
                className={cn(
                  'relative flex items-center gap-3 sm:w-1/2',
                  i % 2 ? 'sm:ml-auto sm:pl-8' : 'sm:flex-row-reverse sm:pr-8 sm:text-right',
                )}
              >
                <span
                  className={cn(
                    'relative z-10 grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md [&>svg]:size-5',
                    EVENT_TONE[e.kind],
                    i % 2 ? 'sm:-ml-[3.25rem]' : 'sm:-mr-[3.25rem]',
                  )}
                >
                  {EVENT_ICON[e.kind]}
                </span>
                <div className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-raised p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
                    {e.when} · {CAREER_EVENT_LABELS[e.kind]}
                  </p>
                  <p className="text-label font-semibold text-text">{e.title}</p>
                  {e.subtitle ? <p className="text-meta text-text-muted">{e.subtitle}</p> : null}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
    </section>
  );
}

function Credentials({ p, onEdit }: { p: RichProfile; onEdit?: (tab?: ProfileEditTab) => void }) {
  const certs = p.sections.certifications;
  const awards = p.sections.awards ?? EMPTY;
  return (
    <div className="grid gap-4 @3xl:grid-cols-2" data-testid="career-credentials">
      <SectionCard
        title="Certifications"
        icon={<BadgeCheck />}
        tone="links"
        action={
          p.isSelf && onEdit ? (
            <EditLink onClick={() => onEdit('work')} label="Edit certifications" />
          ) : null
        }
      >
        {!certs.length ? (
          <p className="text-label font-normal text-text-subtle">
            {p.hidden.includes('work') ? 'Private.' : 'None yet.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {certs.map((c) => (
              <li key={c.id} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-lime-500 to-emerald-600 text-white">
                  <BadgeCheck className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-label font-semibold text-text">{c.name}</p>
                  <p className="text-meta text-text-muted">
                    {[
                      c.issuer,
                      c.issued ? `Issued ${monthYearText(c.issued)}` : null,
                      c.expires ? `Expires ${monthYearText(c.expires)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {c.url ? (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-1 inline-flex items-center gap-1 text-meta font-semibold text-accent hover:underline"
                    >
                      Show credential <ExternalLink className="size-3" aria-hidden />
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard
        title="Awards and achievements"
        icon={<Award />}
        tone="award"
        testId="career-awards"
        action={
          p.isSelf && onEdit ? (
            <EditLink onClick={() => onEdit('career')} label="Edit awards" />
          ) : null
        }
      >
        {!awards.length ? (
          <p className="text-label font-normal text-text-subtle">
            {p.hidden.includes('awards') ? 'Private.' : 'None yet.'}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {awards.map((a) => (
              <motion.li
                key={a.id}
                whileHover={{ rotate: -1, y: -2 }}
                className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-400/15 to-orange-500/10 p-3"
              >
                <Trophy className="size-5 text-amber-500" aria-hidden />
                <p className="mt-1 text-label font-semibold text-text">{a.title}</p>
                <p className="text-meta text-text-muted">
                  {[AWARD_KIND_LABELS[a.kind], a.issuer, a.date ? monthYearText(a.date) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {a.description ? <p className="mt-1 text-meta text-text">{a.description}</p> : null}
                {a.url ? (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="mt-1 inline-flex items-center gap-1 text-meta font-semibold text-accent hover:underline"
                  >
                    View <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : null}
              </motion.li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
