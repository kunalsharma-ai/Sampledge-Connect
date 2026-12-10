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

function Section({
  title,
  icon,
  children,
  testId,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-3xl border border-border bg-surface p-5"
      data-testid={testId}
    >
      <h3 className="flex items-center gap-2 text-h3 text-text">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent-soft text-accent [&>svg]:size-4">
          {icon}
        </span>
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </motion.section>
  );
}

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
          <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
            {s.experience.map((e) => (
              <li key={e.id} className="relative">
                <span
                  className={`absolute -left-[27px] top-1 size-3 rounded-full border-2 border-surface ${e.end ? 'bg-border-strong' : 'bg-accent'}`}
                  aria-hidden
                />
                <p className="text-label font-semibold text-text">{e.title}</p>
                <p className="text-label font-normal text-text">
                  {e.company}
                  {e.employmentType ? ` · ${EMPLOYMENT_LABELS[e.employmentType]}` : ''}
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
              </li>
            ))}
          </ol>
        ) : (
          blank('experience')
        )}
      </Section>

      <Section title="Education" icon={<GraduationCap />} testId="profile-education">
        {hid('education') ? (
          <Private what="Education details" />
        ) : s.education.length ? (
          <ul className="flex flex-col gap-3">
            {s.education.map((e) => (
              <li key={e.id}>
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
              </li>
            ))}
          </ul>
        ) : (
          blank('education')
        )}
      </Section>

      {!hid('work') && s.certifications.length ? (
        <Section title="Licences and certifications" icon={<Award />}>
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

      {!hid('work') && s.featured.length ? (
        <Section title="Featured" icon={<Star />}>
          <div className="grid gap-2 sm:grid-cols-2">
            {s.featured.map((f) => (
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
            ))}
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
      {list.map((x) => (
        <span key={x} className="rounded-full bg-surface-raised px-2.5 py-1 text-meta text-text">
          {x}
        </span>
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
        <Section title="Websites" icon={<Link2 />}>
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
        <Section title="Skills" icon={<Sparkle />} testId="profile-skills">
          {hid('skills') ? <Private what="Skills" /> : chips(s.skills)}
        </Section>
      ) : null}
      {s.languages.length || hid('languages') ? (
        <Section title="Languages" icon={<Languages />}>
          {hid('languages') ? (
            <Private what="Languages" />
          ) : (
            <ul className="flex flex-col gap-1">
              {s.languages.map((l) => (
                <li key={l.name} className="flex justify-between gap-2 text-label">
                  <span className="text-text">{l.name}</span>
                  <span className="font-normal text-text-muted">
                    {PROFICIENCY_LABELS[l.proficiency]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
      {s.interests.length || hid('interests') ? (
        <Section title="Interests" icon={<Heart />}>
          {hid('interests') ? <Private what="Interests" /> : chips(s.interests)}
        </Section>
      ) : null}
      {personal.length || hid('personal') ? (
        <Section title="Personal" icon={<User />}>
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
