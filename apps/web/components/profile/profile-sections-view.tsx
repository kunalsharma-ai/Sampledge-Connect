'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Briefcase,
  ExternalLink,
  GraduationCap,
  Heart,
  Home,
  Languages,
  Link2,
  Lock,
  Sparkle,
  Star,
  User,
} from 'lucide-react';
import {
  EMPLOYMENT_LABELS,
  PROFICIENCY_LABELS,
  RELATIONSHIP_LABELS,
  experienceSpan,
  type ProfileField,
  type RichProfile,
} from '@sampledge/contracts';

const LEVEL: Record<string, number> = {
  elementary: 0.25,
  limited_working: 0.45,
  professional_working: 0.65,
  full_professional: 0.85,
  native: 1,
};
const WORKPLACE: Record<string, string> = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/** Gradient per section, so each card has its own colour (LinkedIn meets Instagram). */
const TONES = {
  work: 'from-sky-500 to-indigo-600',
  education: 'from-violet-500 to-fuchsia-600',
  award: 'from-amber-400 to-orange-600',
  featured: 'from-pink-500 to-rose-600',
  links: 'from-cyan-500 to-blue-600',
  skills: 'from-emerald-500 to-teal-600',
  languages: 'from-orange-400 to-pink-600',
  interests: 'from-rose-500 to-fuchsia-600',
  personal: 'from-slate-500 to-slate-700',
} as const;
type Tone = keyof typeof TONES;

export function SectionCard({
  title,
  icon,
  children,
  testId,
  tone = 'work',
  action,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
  tone?: Tone;
  action?: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="group/section relative overflow-hidden rounded-2xl border border-border bg-surface/90 p-4 sm:p-5 shadow-sm backdrop-blur transition-shadow hover:shadow-lg"
      data-testid={testId}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute -right-16 -top-16 size-40 rounded-full bg-gradient-to-br ${TONES[tone]} opacity-[0.07] blur-2xl transition-opacity group-hover/section:opacity-[0.14]`}
      />
      <h3 className="flex items-center gap-2.5 text-body font-semibold text-text">
        <span
          className={`flex size-7 items-center justify-center rounded-lg bg-gradient-to-br ${TONES[tone]} text-white shadow-sm [&>svg]:size-4`}
        >
          {icon}
        </span>
        {title}
        {action ? <span className="ml-auto">{action}</span> : null}
      </h3>
      <div className="relative mt-3">{children}</div>
    </motion.section>
  );
}
const Section = SectionCard;

function Private({ what }: { what: string }) {
  return (
    <p className="flex items-center gap-1.5 text-meta text-text-subtle">
      <Lock className="size-3.5" aria-hidden /> {what} are private
    </p>
  );
}

/** Badge row under the name: category and Open to work. */
export function ProfileBadges({ p }: { p: RichProfile }) {
  const s = p.sections;
  if (!s) return null;
  return (
    <>
      {s.category ? (
        <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-meta text-accent">
          {s.category}
        </span>
      ) : null}
      {s.openToWork?.enabled ? (
        <span
          className="rounded-full bg-success/15 px-2.5 py-0.5 text-meta font-semibold text-success"
          data-testid="open-to-work"
        >
          #OpenToWork
        </span>
      ) : null}
    </>
  );
}

/** Work, education, skills, languages, websites, interests and personal details. */
export function ProfileSectionsMain({ p }: { p: RichProfile }) {
  const s = p.sections;
  if (!s) return null;
  const hid = (f: ProfileField) => p.hidden.includes(f);
  const blank = (what: string) => (
    <p className="text-meta text-text-subtle">
      {p.isSelf ? `Add your ${what}.` : `No ${what} yet.`}
    </p>
  );
  return (
    <>
      <Section title="Experience" icon={<Briefcase />} testId="profile-experience">
        {hid('work') ? (
          <Private what="Work details" />
        ) : s.experience.length ? (
          <ol className="relative flex flex-col gap-5">
            {s.experience.map((e, i) => (
              <motion.li
                key={e.id}
                className="relative flex gap-3"
                initial={{ opacity: 0, x: -10 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.05 * i }}
              >
                {i < s.experience.length - 1 ? (
                  <span
                    aria-hidden
                    className="absolute bottom-[-20px] left-[21px] top-12 w-px bg-gradient-to-b from-border-strong to-transparent"
                  />
                ) : null}
                <span
                  aria-hidden
                  className={`grid size-11 shrink-0 place-items-center rounded-2xl text-label font-bold text-white shadow-md ${e.end ? 'bg-gradient-to-br from-slate-400 to-slate-600' : 'bg-gradient-to-br from-sky-500 to-indigo-600'}`}
                >
                  {(e.company || e.title).trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-label font-semibold text-text">
                    {e.title}
                    {!e.end ? (
                      <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
                        Current
                      </span>
                    ) : null}
                  </p>
                  <p className="text-label font-normal text-text">
                    {[e.company, e.employmentType ? EMPLOYMENT_LABELS[e.employmentType] : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-meta text-text-muted">{experienceSpan(e)}</p>
                  {e.location || e.workplace ? (
                    <p className="text-meta text-text-muted">
                      {[e.location, e.workplace ? WORKPLACE[e.workplace] : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  ) : null}
                  {e.description ? (
                    <p className="mt-1 whitespace-pre-wrap text-label font-normal text-text">
                      {e.description}
                    </p>
                  ) : null}
                </div>
              </motion.li>
            ))}
          </ol>
        ) : (
          blank('experience')
        )}
      </Section>

      <Section
        title="Education"
        tone="education"
        icon={<GraduationCap />}
        testId="profile-education"
      >
        {hid('education') ? (
          <Private what="Education details" />
        ) : s.education.length ? (
          <ul className="flex flex-col gap-4">
            {s.education.map((e) => (
              <li key={e.id} className="flex gap-3">
                <span
                  aria-hidden
                  className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-md"
                >
                  <GraduationCap className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-label font-semibold text-text">{e.school}</p>
                  <p className="text-label font-normal text-text">
                    {[e.degree, e.field].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-meta text-text-muted">
                    {[
                      e.startYear || e.endYear
                        ? `${e.startYear ?? ''}${e.startYear && e.endYear ? ' – ' : ''}${e.endYear ?? ''}`
                        : null,
                      e.grade ? `Grade: ${e.grade}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {e.activities ? (
                    <p className="text-meta text-text-muted">Activities: {e.activities}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          blank('education')
        )}
      </Section>

      {!hid('work') && s.certifications.length ? (
        <Section title="Licences and certifications" tone="award" icon={<Award />}>
          <ul className="flex flex-col gap-3">
            {s.certifications.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-label font-semibold text-text">{c.name}</p>
                  <p className="text-meta text-text-muted">
                    {[
                      c.issuer,
                      c.issued
                        ? `Issued ${c.issued.month ? `${c.issued.month}/` : ''}${c.issued.year}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {c.url ? (
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1 text-meta text-text hover:border-accent"
                  >
                    Show credential <ExternalLink className="size-3" />
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {!hid('work') && s.featured.some((f) => f.url) ? (
        <Section title="Featured" tone="featured" icon={<Star />}>
          <div className="grid gap-2 sm:grid-cols-2">
            {s.featured.map((f) =>
              f.url ? (
                <a
                  key={f.id}
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="group rounded-2xl border border-border bg-surface-raised p-3 transition hover:-translate-y-0.5 hover:border-accent"
                >
                  <p className="text-label font-semibold text-text group-hover:text-accent">
                    {f.title}
                  </p>
                  <p className="truncate text-meta text-text-muted">{host(f.url)}</p>
                </a>
              ) : null,
            )}
          </div>
        </Section>
      ) : null}
    </>
  );
}

/** Sidebar: websites, skills, languages, interests and personal details. */
export function ProfileSectionsSide({ p }: { p: RichProfile }) {
  const s = p.sections;
  if (!s) return null;
  const hid = (f: ProfileField) => p.hidden.includes(f);
  const chips = (list: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {list.map((x, i) => (
        <motion.span
          key={x}
          initial={{ opacity: 0, scale: 0.8 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{
            delay: Math.min(i, 20) * 0.025,
            type: 'spring',
            stiffness: 380,
            damping: 22,
          }}
          whileHover={{ y: -2 }}
          className="rounded-full border border-border bg-surface-raised px-3 py-1 text-meta font-medium text-text shadow-sm"
        >
          {x}
        </motion.span>
      ))}
    </div>
  );
  const personal = [
    s.gender ? { icon: <User />, label: 'Gender', value: s.gender } : null,
    s.relationship
      ? { icon: <Heart />, label: 'Relationship', value: RELATIONSHIP_LABELS[s.relationship] }
      : null,
    s.hometown ? { icon: <Home />, label: 'From', value: s.hometown } : null,
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string }[];
  return (
    <>
      {s.websites.length || hid('websites') ? (
        <Section title="Websites" tone="links" icon={<Link2 />}>
          {hid('websites') ? (
            <Private what="Websites" />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {s.websites.map((w) => (
                <li key={w.url}>
                  <a
                    href={w.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex items-center gap-2 truncate text-label font-normal text-accent hover:underline"
                  >
                    <ExternalLink className="size-3.5 shrink-0" />
                    {w.label ? `${w.label} · ` : ''}
                    {host(w.url)}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
      {s.skills.length || hid('skills') ? (
        <Section title="Skills" tone="skills" icon={<Sparkle />} testId="profile-skills">
          {hid('skills') ? <Private what="Skills" /> : chips(s.skills)}
        </Section>
      ) : null}
      {s.languages.length || hid('languages') ? (
        <Section title="Languages" tone="languages" icon={<Languages />}>
          {hid('languages') ? (
            <Private what="Languages" />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {s.languages.map((l) => {
                const level = LEVEL[l.proficiency] ?? 0.5;
                return (
                  <li key={l.name} className="text-label">
                    <span className="flex justify-between gap-2">
                      <span className="text-text">{l.name}</span>
                      <span className="font-normal text-text-muted">
                        {PROFICIENCY_LABELS[l.proficiency]}
                      </span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                      <motion.span
                        className="block h-full rounded-full bg-gradient-to-r from-orange-400 to-pink-600"
                        initial={{ width: 0 }}
                        whileInView={{ width: `${level * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, ease: 'easeOut' }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      ) : null}
      {s.interests.length || hid('interests') ? (
        <Section title="Interests" tone="interests" icon={<Heart />}>
          {hid('interests') ? <Private what="Interests" /> : chips(s.interests)}
        </Section>
      ) : null}
      {personal.length || hid('personal') ? (
        <Section title="Personal" tone="personal" icon={<User />}>
          {hid('personal') ? (
            <Private what="Personal details" />
          ) : (
            <ul className="flex flex-col gap-2">
              {personal.map((d) => (
                <li key={d.label} className="flex items-center gap-2 text-label">
                  <span className="text-text-muted [&>svg]:size-4">{d.icon}</span>
                  <span className="font-normal text-text-muted">{d.label}</span>
                  <span className="ml-auto text-text">{d.value}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
    </>
  );
}
