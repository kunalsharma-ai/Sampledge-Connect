'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  ChevronDown,
  CircleUserRound,
  ExternalLink,
  Globe,
  Heart,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  Star,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  BASIC_FIELDS,
  EMPLOYMENT_LABELS,
  FREELANCE_LABELS,
  INTEREST_GROUPS,
  JOB_SEARCH_LABELS,
  NETWORKING_LABELS,
  PROFICIENCY_LABELS,
  PROFILE_AUDIENCE_LABELS,
  RELATIONSHIP_LABELS,
  SOCIAL_LABELS,
  START_LABELS,
  WORKPLACE_LABELS,
  countryByCode,
  experienceSpan,
  isCareer,
  socialLink,
  sortExperience,
  type BasicAudience,
  type BasicFieldId,
  type MyRichProfile,
  type ProfileAudience,
  type ProfileField,
  type ProfileStep,
  type RichProfile,
} from '@sampledge/contracts';
import { cn, useToast } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { birthdayText, useMyProfile } from '@/lib/profile';
import { basicText, useMyBasics } from '@/lib/profile-identity';
import { refTitle } from './more-editor';
import { SocialIcon, socialTint } from './social-icon';

/** The three choices everybody understands. The privacy page has the finer ones. */
export const SIMPLE_AUDIENCES = [
  'everyone',
  'connections',
  'nobody',
] as const satisfies readonly ProfileAudience[];
export const AUDIENCE_ICON = { everyone: Globe, connections: UserCheck, nobody: Lock } as const;

/** What each part of a profile holds, and the privacy of which fields it follows. */
export const PROFILE_BLOCKS = {
  basic: {
    title: 'Basic information',
    icon: CircleUserRound,
    tone: '#068456',
    step: 'basic',
    fields: ['about', 'location', 'languages', 'personal'],
  },
  work: {
    title: 'Professional',
    icon: BriefcaseBusiness,
    tone: '#05784e',
    step: 'skills',
    fields: ['work', 'company', 'skills', 'education', 'awards'],
  },
  more: {
    title: 'Writing and volunteering',
    icon: BookOpen,
    tone: '#05784e',
    step: 'experience',
    fields: ['publications', 'volunteer'],
  },
  availability: {
    title: 'Availability',
    icon: CalendarCheck,
    tone: '#15803d',
    step: 'availability',
    fields: ['availability'],
  },
  interests: {
    title: 'Personal interests',
    icon: Heart,
    tone: '#e0562f',
    step: 'interests',
    fields: ['interests'],
  },
  links: {
    title: 'Social links',
    icon: Link2,
    tone: '#a74f21',
    step: 'links',
    fields: ['socials', 'websites'],
  },
} as const satisfies Record<
  string,
  {
    title: string;
    icon: LucideIcon;
    tone: string;
    step: ProfileStep;
    fields: readonly ProfileField[];
  }
>;
export type ProfileBlock = keyof typeof PROFILE_BLOCKS;

/** Who sees a whole part. Its fields can differ (privacy page): then it says so. */
function BlockAudience({ block }: { block: ProfileBlock }) {
  const me = useMyProfile();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const { fields, title } = PROFILE_BLOCKS[block];
  const privacy = (me.data as MyRichProfile | null)?.privacy;
  if (!privacy) return null;
  const set = new Set<ProfileAudience>(fields.map((f) => privacy[f]));
  const one = set.size === 1 ? [...set][0]! : null;
  const Icon = one ? (AUDIENCE_ICON[one as keyof typeof AUDIENCE_ICON] ?? UserCheck) : Layers;
  const save = async (a: ProfileAudience) => {
    setBusy(true);
    try {
      await me.update({ privacy: Object.fromEntries(fields.map((f) => [f, a])) });
      toast({ title: `${title}: ${PROFILE_AUDIENCE_LABELS[a].label}`, tone: 'success' });
    } catch (e) {
      toast({ title: 'Not saved', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-surface-sunken px-2.5 text-meta text-text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:text-text">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="hidden @[25rem]:inline">
        {one ? PROFILE_AUDIENCE_LABELS[one].label : 'Mixed'}
      </span>
      <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
      <select
        aria-label={`Who can see: ${title}`}
        title={one ? PROFILE_AUDIENCE_LABELS[one].label : 'Mixed'}
        data-testid={`audience-${block}`}
        value={one ?? ''}
        disabled={busy}
        onChange={(e) => e.target.value && void save(e.target.value as ProfileAudience)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {one ? null : <option value="">Mixed</option>}
        {[
          ...SIMPLE_AUDIENCES,
          ...(one && !(SIMPLE_AUDIENCES as readonly string[]).includes(one) ? [one] : []),
        ].map((a) => (
          <option key={a} value={a} className="bg-surface text-text">
            {PROFILE_AUDIENCE_LABELS[a].label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Block({
  id,
  onEdit,
  filled,
  empty,
  className,
  children,
}: {
  id: ProfileBlock;
  onEdit?: (step: ProfileStep) => void;
  filled: boolean;
  /** Your own part with nothing in it yet. */
  empty: string;
  className?: string;
  children: React.ReactNode;
}) {
  const b = PROFILE_BLOCKS[id];
  if (!filled && !onEdit) return null;
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      aria-label={b.title}
      data-testid={`profile-block-${id}`}
      className={cn(
        '@container min-w-0 rounded-3xl border border-border bg-surface p-4 shadow-sm @lg:p-5',
        className,
      )}
    >
      <header className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full"
          style={{ background: `${b.tone}1f`, color: b.tone }}
        >
          <b.icon className="size-[18px]" />
        </span>
        <h3 className="min-w-0 flex-1 break-words text-body font-semibold text-text">{b.title}</h3>
        {onEdit ? (
          <>
            {filled ? <BlockAudience block={id} /> : null}
            <button
              type="button"
              onClick={() => onEdit(b.step)}
              aria-label={`Edit: ${b.title}`}
              data-testid={`edit-${id}`}
              className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <Pencil className="size-4" aria-hidden />
            </button>
          </>
        ) : null}
      </header>
      {filled ? (
        <div className="mt-3.5">{children}</div>
      ) : (
        <button
          type="button"
          onClick={() => onEdit?.(b.step)}
          className="mt-3.5 flex w-full items-center gap-3 rounded-2xl bg-surface-sunken px-3.5 py-3 text-start text-meta text-text-muted transition-colors hover:text-text"
        >
          <Plus className="size-4 shrink-0" style={{ color: b.tone }} aria-hidden /> {empty}
        </button>
      )}
    </motion.section>
  );
}

const Rows = ({ rows }: { rows: ([label: string, value: React.ReactNode] | null)[] }) => (
  <dl className="grid gap-x-6 gap-y-3 @lg:grid-cols-2">
    {rows.map((r) =>
      r && r[1] ? (
        <div key={r[0]} className="min-w-0">
          <dt className="text-[12px] text-text-subtle">{r[0]}</dt>
          <dd className="break-words text-label font-normal text-text">{r[1]}</dd>
        </div>
      ) : null,
    )}
  </dl>
);

const Sub = ({ children }: { children: React.ReactNode }) => (
  <h4 className="mb-2 mt-4 text-meta font-semibold text-text-muted first:mt-0">{children}</h4>
);

export const ProfileChips = ({
  items,
  strong = [],
  tone,
}: {
  items: string[];
  strong?: string[];
  tone: string;
}) => (
  <ul className="flex flex-wrap gap-1.5">
    {items.map((x) => (
      <li
        key={x}
        className={cn(
          'max-w-full truncate rounded-full px-3 py-1 text-meta text-text',
          strong.includes(x) && 'font-semibold',
        )}
        style={{ background: `${tone}${strong.includes(x) ? '2e' : '14'}` }}
      >
        {x}
      </li>
    ))}
  </ul>
);

/** Jobs and schools, newest first, joined by a thin line. */
function Steps({
  items,
  tone,
}: {
  tone: string;
  items: {
    id: string;
    title: string;
    place: string;
    time: string;
    text: string | null;
    now?: boolean;
  }[];
}) {
  return (
    <ol className="flex flex-col">
      {items.map((x, i) => (
        <li key={x.id} className="relative ps-6 [&:not(:last-child)]:pb-4">
          <span
            aria-hidden
            className="absolute start-0 top-1.5 size-2.5 rounded-full border-2 bg-surface"
            style={{ borderColor: tone, background: x.now ? tone : undefined }}
          />
          {i < items.length - 1 ? (
            <span aria-hidden className="absolute bottom-0 start-[4px] top-5 w-px bg-border" />
          ) : null}
          <p className="break-words text-label font-semibold text-text">{x.title}</p>
          {x.place ? (
            <p className="break-words text-label font-normal text-text-muted">{x.place}</p>
          ) : null}
          {x.time ? <p className="text-meta text-text-subtle">{x.time}</p> : null}
          {x.text ? (
            <p className="mt-1 whitespace-pre-wrap break-words text-label font-normal text-text-muted">
              {x.text}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/**
 * Everything on a profile in four parts (docs/profiles.md → The page): basic information, work,
 * interests and links. Your own parts have their own Edit and "who sees this"; somebody else gets
 * only what the server let through, and no part that is empty.
 */
export function AboutCards({
  p,
  onEdit,
}: {
  p: RichProfile;
  /** Your own profile. */
  onEdit?: (step: ProfileStep) => void;
}) {
  const s = p.sections;
  const place =
    p.location ||
    [
      s.place?.city,
      s.place?.region,
      s.place?.country && (countryByCode(s.place.country)?.name ?? s.place.country),
    ]
      .filter(Boolean)
      .join(', ');
  const jobs = sortExperience(s.experience);
  const now = jobs.find((e) => !e.end);
  const skills = [...new Set([...s.topSkills, ...s.skills])];
  const contact = isConnect() ? [] : [...p.socials];
  const sites = isConnect() ? [] : s.websites;
  const grouped = INTEREST_GROUPS.map((g) => ({
    title: g.title,
    items: s.interests.filter((i) => g.items.some((x) => x.toLowerCase() === i.toLowerCase())),
  })).filter((g) => g.items.length);
  const known = new Set(grouped.flatMap((g) => g.items));
  const others = s.interests.filter((i) => !known.has(i));
  const credentials = [
    ...s.awards.map((a) => ({ id: a.id, name: a.title, by: a.issuer })),
    ...s.certifications.map((c) => ({ id: c.id, name: c.name, by: c.issuer })),
  ];
  const basic = [
    place ? (['Lives in', place] as [string, string]) : null,
    s.hometown ? (['From', s.hometown] as [string, string]) : null,
    p.birthday ? (['Birthday', birthdayText(p.birthday)] as [string, string]) : null,
    s.languages.length
      ? ([
          'Speaks',
          s.languages
            .map((l) => `${l.name} (${PROFICIENCY_LABELS[l.proficiency].toLowerCase()})`)
            .join(', '),
        ] as [string, string])
      : null,
    p.pronouns ? (['Pronouns', p.pronouns] as [string, string]) : null,
    s.gender && !(p.basics ?? []).some((b) => b.id === 'gender')
      ? (['Gender', s.gender] as [string, string])
      : null,
    s.relationship
      ? (['Relationship', RELATIONSHIP_LABELS[s.relationship]] as [string, string])
      : null,
    !onEdit && !isConnect() && p.email ? (['Email', p.email] as [string, string]) : null,
    !onEdit && !isConnect() && p.phone ? (['Phone', p.phone] as [string, string]) : null,
    // Lines they opened to you. The state stands with the place already.
    ...(onEdit ? [] : (p.basics ?? []))
      .filter((b) => !isCareer(b.id) && !(b.id === 'state' && place.includes(b.value)))
      .map((b) => [BASIC_FIELDS[b.id].label, basicText(b.id, b.value)] as [string, string]),
  ];
  const av = s.availability;
  const looking = !!av && av.jobSearch !== 'closed';
  const available = [
    looking ? (['Job', JOB_SEARCH_LABELS[av.jobSearch]] as [string, string]) : null,
    looking && av.roles.length ? (['As', av.roles.join(', ')] as [string, string]) : null,
    looking && (av.employmentTypes.length || av.workplaces.length)
      ? ([
          'Kind of work',
          [
            ...av.employmentTypes.map((x) => EMPLOYMENT_LABELS[x]),
            ...av.workplaces.map((x) => WORKPLACE_LABELS[x]),
          ].join(', '),
        ] as [string, string])
      : null,
    looking && av.locations.length
      ? (['Places', av.locations.join(', ')] as [string, string])
      : null,
    looking && av.start ? (['Can start', START_LABELS[av.start]] as [string, string]) : null,
    av && av.freelance !== 'no'
      ? ([
          'Freelance',
          [FREELANCE_LABELS[av.freelance], av.freelanceNote].filter(Boolean).join('. '),
        ] as [string, string])
      : null,
    av?.networking.length
      ? (['Interested in', av.networking.map((x) => NETWORKING_LABELS[x]).join(', ')] as [
          string,
          string,
        ])
      : null,
  ];
  const publications = s.publications ?? [];
  const volunteer = s.volunteer ?? [];
  const industries = (s.industryExperience ?? []).filter((x) => x.industry);
  const special = s.specialisations ?? [];
  const featured = s.featured.flatMap((f) => {
    const title = f.ref ? refTitle(s, f.ref) : f.url && !isConnect() ? f.title : null;
    return title ? [{ id: f.id, title, url: f.ref ? null : f.url }] : [];
  });
  const month = (d: { year: number; month: number | null } | null) =>
    d
      ? new Date(Date.UTC(d.year, (d.month ?? 1) - 1, 1)).toLocaleDateString(undefined, {
          year: 'numeric',
          ...(d.month ? { month: 'short' } : {}),
          timeZone: 'UTC',
        })
      : '';
  // The server sends all of your own lines and only the open ones of somebody else.
  const career = (p.basics ?? []).filter((b) => isCareer(b.id));
  const working = !!(
    career.length ||
    jobs.length ||
    s.education.length ||
    skills.length ||
    s.industry ||
    s.careerSummary ||
    credentials.length ||
    industries.length ||
    special.length ||
    featured.length ||
    s.projects?.length
  );
  const nothing =
    !onEdit &&
    !basic.some(Boolean) &&
    !working &&
    !available.some(Boolean) &&
    !publications.length &&
    !volunteer.length &&
    !s.interests.length &&
    !contact.length &&
    !sites.length;
  if (nothing)
    return (
      <p className="rounded-3xl border border-dashed border-border px-4 py-10 text-center text-label font-normal text-text-muted">
        {p.displayName.split(' ')[0]} has not added more to this profile yet.
      </p>
    );
  const tone = PROFILE_BLOCKS.work.tone;
  return (
    <div className="grid items-start gap-4 @2xl:grid-cols-2" data-testid="profile-about">
      <Block
        id="basic"
        onEdit={onEdit}
        filled={basic.some(Boolean)}
        empty="Where you live, your birthday and the languages you speak"
      >
        <Rows rows={basic} />
        {onEdit ? <OwnBasics /> : null}
      </Block>
      <Block
        id="interests"
        onEdit={onEdit}
        filled={!!s.interests.length}
        empty="Pick what you enjoy. People with the same interests are suggested to you"
      >
        {grouped.map((g) => (
          <React.Fragment key={g.title}>
            <Sub>{g.title}</Sub>
            <ProfileChips items={g.items} tone={PROFILE_BLOCKS.interests.tone} />
          </React.Fragment>
        ))}
        {others.length ? (
          <>
            {grouped.length ? <Sub>More</Sub> : null}
            <ProfileChips items={others} tone={PROFILE_BLOCKS.interests.tone} />
          </>
        ) : null}
      </Block>
      <Block
        id="work"
        onEdit={onEdit}
        filled={working}
        empty="What you do or study, and what you are good at"
        className="@2xl:col-span-2"
      >
        {featured.length ? (
          <ul className="mb-4 grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3" data-testid="featured">
            {featured.map((f) => (
              <li
                key={f.id}
                className="flex min-w-0 items-center gap-2 rounded-2xl px-3 py-2.5 text-label font-medium text-text"
                style={{ background: `${tone}14` }}
              >
                <Star className="size-4 shrink-0" style={{ color: tone }} aria-hidden />
                {f.url ? (
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="min-w-0 break-words hover:underline"
                  >
                    {f.title}
                  </a>
                ) : (
                  <span className="min-w-0 break-words">{f.title}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {career.length ? (
          <div
            className="mb-4 rounded-2xl px-4 py-3.5"
            style={{ background: `${tone}0d` }}
            data-testid="career-lines"
          >
            {onEdit ? <OwnCareer /> : <LineGrid lines={career} className="@xl:grid-cols-3" />}
          </div>
        ) : null}
        <div className="grid gap-x-8 gap-y-4 @2xl:grid-cols-2">
          <div className="min-w-0">
            {now || s.industry ? (
              <Rows
                rows={[
                  now ? ['Works as', now.title] : null,
                  now?.company ? ['At', now.company] : null,
                  s.industry ? ['Industry', s.industry] : null,
                ]}
              />
            ) : null}
            {s.careerSummary ? (
              <p className="mt-3 line-clamp-6 whitespace-pre-wrap break-words text-label font-normal text-text-muted first:mt-0">
                {s.careerSummary}
              </p>
            ) : null}
            {skills.length ? (
              <>
                <Sub>Skills</Sub>
                <ProfileChips items={skills} strong={s.topSkills} tone={tone} />
              </>
            ) : null}
            {special.length ? (
              <>
                <Sub>Specialised in</Sub>
                <ProfileChips items={special} tone={tone} />
              </>
            ) : null}
            {industries.length ? (
              <>
                <Sub>Industry experience</Sub>
                <ProfileChips
                  items={industries.map(
                    (x) => `${x.industry}, ${x.years} ${x.years === 1 ? 'year' : 'years'}`,
                  )}
                  tone={tone}
                />
              </>
            ) : null}
            {isConnect() && s.projects?.length ? (
              <>
                <Sub>Projects</Sub>
                <ul className="flex flex-col gap-2">
                  {s.projects.map((x) => (
                    <li key={x.id} className="min-w-0">
                      <p className="break-words text-label font-medium text-text">{x.title}</p>
                      {x.description ? (
                        <p className="line-clamp-3 break-words text-meta text-text-muted">
                          {x.description}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {credentials.length ? (
              <>
                <Sub>Awards and certificates</Sub>
                <ul className="flex flex-col gap-1.5">
                  {credentials.map((x) => (
                    <li key={x.id} className="break-words text-label font-normal text-text">
                      {x.name}
                      {x.by ? <span className="text-text-muted">, {x.by}</span> : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
          {jobs.length || s.education.length ? (
            <div className="min-w-0">
              {jobs.length ? (
                <>
                  <Sub>Experience</Sub>
                  <Steps
                    tone={tone}
                    items={jobs.map((e) => ({
                      id: e.id,
                      title: e.title,
                      place: [e.company, e.location].filter(Boolean).join(', '),
                      time: experienceSpan(e),
                      text: e.description,
                      now: !e.end,
                    }))}
                  />
                </>
              ) : null}
              {s.education.length ? (
                <>
                  <Sub>Education</Sub>
                  <Steps
                    tone={tone}
                    items={s.education.map((e) => ({
                      id: e.id,
                      title: e.school,
                      place: [e.degree, e.field].filter(Boolean).join(', '),
                      time: [e.startYear, e.endYear].filter(Boolean).join(' to '),
                      text: e.description,
                    }))}
                  />
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </Block>
      <Block
        id="availability"
        onEdit={onEdit}
        filled={available.some(Boolean)}
        empty="Looking for a job, freelance work or new contacts? Say it here"
      >
        <Rows rows={available} />
      </Block>
      <Block
        id="more"
        onEdit={onEdit}
        filled={!!(publications.length || volunteer.length)}
        empty="What you wrote, and what you do for others"
      >
        {publications.length ? (
          <>
            <Sub>Publications</Sub>
            <Steps
              tone={PROFILE_BLOCKS.more.tone}
              items={publications.map((x) => ({
                id: x.id,
                title: x.title,
                place: [x.publisher, x.authors && `with ${x.authors}`].filter(Boolean).join(', '),
                time: month(x.date),
                text: x.description,
              }))}
            />
          </>
        ) : null}
        {volunteer.length ? (
          <>
            <Sub>Volunteering</Sub>
            <Steps
              tone={PROFILE_BLOCKS.more.tone}
              items={volunteer.map((x) => ({
                id: x.id,
                title: x.role,
                place: x.organization,
                time: x.start
                  ? `${month(x.start)} to ${x.end ? month(x.end) : 'today'}`
                  : month(x.end),
                text: x.description,
                now: !x.end,
              }))}
            />
          </>
        ) : null}
      </Block>
      {/* A profile in a panel carries no way to reach somebody outside it. */}
      {isConnect() ? null : (
        <Block
          id="links"
          onEdit={onEdit}
          filled={!!(contact.length || sites.length)}
          empty="Your website, portfolio and social accounts"
          className="@2xl:col-span-2"
        >
          <ul className="grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3">
            {contact.map((c, i) => (
              <LinkRow
                key={`${c.network}-${i}`}
                href={socialLink(c.network, c.value)}
                label={c.network === 'custom' && c.label ? c.label : SOCIAL_LABELS[c.network].label}
                value={c.value}
                icon={<SocialIcon network={c.network} className="size-[18px]" />}
                tint={socialTint(c.network)}
              />
            ))}
            {sites.map((w) => (
              <LinkRow
                key={w.url}
                href={w.url}
                label={w.label || 'Website'}
                value={host(w.url)}
                icon={<ExternalLink className="size-4" />}
                tint={`${PROFILE_BLOCKS.links.tone}1f`}
              />
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

/** Lines of the basic information; on your own profile with who sees each. */
function LineGrid({
  lines,
  className,
}: {
  lines: { id: BasicFieldId; value: string | null; audience?: BasicAudience }[];
  className?: string;
}) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3 @lg:grid-cols-2', className)}>
      {lines.map((l) => {
        const Icon = l.audience ? AUDIENCE_ICON[l.audience] : null;
        return (
          <div key={l.id} className="min-w-0">
            <dt className="flex items-center gap-1 text-[12px] text-text-subtle">
              {BASIC_FIELDS[l.id].label}
              {Icon ? (
                <Icon
                  className="size-3"
                  role="img"
                  aria-label={PROFILE_AUDIENCE_LABELS[l.audience!].label}
                />
              ) : null}
            </dt>
            <dd className="break-words text-label font-normal text-text">
              {basicText(l.id, l.value!)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Your own career with who sees each line. */
function OwnCareer() {
  const { data } = useMyBasics();
  return (
    <LineGrid
      lines={(data?.fields ?? []).filter((l) => l.value && isCareer(l.id))}
      className="@xl:grid-cols-3"
    />
  );
}

/** Your own basic lines with who sees each. Others get only what you opened. */
function OwnBasics() {
  const { data } = useMyBasics();
  const [all, setAll] = React.useState(false);
  // The place and the birthday stand above, the career with the work.
  const lines = (data?.fields ?? []).filter(
    (l) => l.value && !isCareer(l.id) && !['country', 'city', 'state'].includes(l.id),
  );
  if (!data) return null;
  if (!lines.length)
    return data.fromPanel && !data.syncedAt ? (
      <p className="mt-3 text-meta text-text-muted">
        Your basic information is on its way from your panel.
      </p>
    ) : null;
  return (
    <>
      <div className="mt-3" data-testid="own-basics">
        <LineGrid lines={all ? lines : lines.slice(0, 6)} />
      </div>
      {lines.length > 6 ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-2 min-h-9 text-meta font-medium text-accent hover:underline"
        >
          {all ? 'Show less' : `Show all ${lines.length}`}
        </button>
      ) : null}
    </>
  );
}

function LinkRow({
  href,
  label,
  value,
  icon,
  tint,
}: {
  href: string | null;
  label: string;
  value: string;
  icon: React.ReactNode;
  tint: string;
}) {
  const inner = (
    <>
      <span
        className="grid size-9 shrink-0 place-items-center rounded-full"
        style={{ background: tint }}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] text-text-subtle">{label}</span>
        <span className="block truncate text-label font-normal text-text">{value}</span>
      </span>
    </>
  );
  const look = 'flex items-center gap-2.5 rounded-2xl bg-surface-sunken p-2.5';
  return (
    <li className="min-w-0">
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={cn(look, 'transition-colors hover:bg-accent-soft')}
        >
          {inner}
        </a>
      ) : (
        <div className={look}>{inner}</div>
      )}
    </li>
  );
}
