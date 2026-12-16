'use client';
import * as React from 'react';
import {
  Award,
  Camera,
  FileText,
  FolderKanban,
  ImagePlus,
  Link2,
  Loader2,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AWARD_KINDS,
  AWARD_KIND_LABELS,
  CAREER_ABOUT_PROMPTS,
  DEFAULT_MODE_CHOICES,
  DEFAULT_MODE_LOOKS,
  MODE_CARD_LABELS,
  MODE_CARD_STYLES,
  MODE_LOOK_PRESETS,
  MODE_PALETTES,
  MODE_PALETTE_IDS,
  MODE_PATTERNS,
  MODE_PATTERN_LABELS,
  MODE_SHAPES,
  MODE_SHAPE_LABELS,
  PROFILE_MODES,
  PROFILE_MODE_INFO,
  PROJECT_KINDS,
  PROJECT_KIND_LABELS,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_LABELS,
  companyHost,
  composeCareerAbout,
  sortExperience,
  type Award as AwardItem,
  type CareerAboutKey,
  type DefaultModeChoice,
  type ModeLook,
  type MonthYear,
  type MyRichProfile,
  type PortfolioProject,
  type ProfileMode,
  type ProfileSections,
  type SkillCategory,
} from '@sampledge/contracts';
import { Avatar, Button, Field, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useModeBanner, useModePhoto, useProfileUpload, useProfileWriter } from '@/lib/identity';
import { prepareCover } from '@/lib/profile';
import { CoverEditor } from './cover-editor';
import { lookStyle } from './identity-toggle';

type Patch = (p: Partial<ProfileSections>) => void;
const select =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const newId = () => Math.random().toString(36).slice(2, 10);
const thisYear = new Date().getFullYear();

function Title({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
  return (
    <div className="flex items-center gap-2 pt-2">
      <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-900 to-sky-700 text-amber-300 [&>svg]:size-4">
        {icon}
      </span>
      <div>
        <p className="text-label font-semibold text-text">{title}</p>
        <p className="text-meta text-text-subtle">{hint}</p>
      </div>
    </div>
  );
}

function YearMonth({
  label,
  value,
  onChange,
}: {
  label: string;
  value: MonthYear | null;
  onChange: (v: MonthYear | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label text-text">{label}</span>
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label={`${label} month`}
          className={select}
          value={value?.month ?? ''}
          disabled={!value}
          onChange={(e) =>
            value && onChange({ ...value, month: e.target.value ? Number(e.target.value) : null })
          }
        >
          <option value="">Month</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i + 1}>
              {new Date(Date.UTC(2000, i, 1)).toLocaleDateString(undefined, {
                month: 'short',
                timeZone: 'UTC',
              })}
            </option>
          ))}
        </select>
        <Input
          aria-label={`${label} year`}
          inputMode="numeric"
          placeholder="Year"
          value={value?.year ?? ''}
          onChange={(e) => {
            const y = e.target.value.replace(/\D/g, '').slice(0, 4);
            onChange(y ? { year: Number(y), month: value?.month ?? null } : null);
          }}
        />
      </div>
    </div>
  );
}

function Chips({
  values,
  onChange,
  max,
  placeholder,
  label,
}: {
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder: string;
  label: string;
}) {
  const [text, setText] = React.useState('');
  const add = () => {
    const parts = text
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const seen = new Set(values.map((v) => v.toLowerCase()));
    onChange([...values, ...parts.filter((x) => !seen.has(x.toLowerCase()))].slice(0, max));
    setText('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface p-1.5">
      {values.map((v) => (
        <span
          key={v}
          className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-meta text-text"
        >
          {v}
          <button
            type="button"
            aria-label={`Remove ${v}`}
            onClick={() => onChange(values.filter((x) => x !== v))}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        aria-label={label}
        value={text}
        disabled={values.length >= max}
        placeholder={values.length ? 'Add more…' : placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
        className="h-8 min-w-[120px] flex-1 bg-transparent px-1 text-label text-text outline-none placeholder:text-text-subtle"
      />
    </div>
  );
}

/** CareerSpace tab of Edit profile: About, top skills, skill groups, portfolio and awards. */
export function CareerTabEditor({
  value,
  onChange,
  me,
}: {
  value: ProfileSections;
  onChange: Patch;
  me: MyRichProfile;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="profile-career-tab">
      <AboutWriter value={value} onChange={onChange} me={me} />
      <SkillsEditor value={value} onChange={onChange} />
      <ProjectsEditor value={value} onChange={onChange} known={me.media ?? {}} />
      <AwardsEditor value={value} onChange={onChange} />
    </div>
  );
}

function AboutWriter({
  value,
  onChange,
  me,
}: {
  value: ProfileSections;
  onChange: Patch;
  me: MyRichProfile;
}) {
  const { toast } = useToast();
  const { getAccessToken } = useAuth();
  const polish = useProfileWriter();
  const [guided, setGuided] = React.useState(false);
  const [answers, setAnswers] = React.useState<Partial<Record<CareerAboutKey, string>>>({});
  const [ai, setAi] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const s = await apiRequest<{ enabled: boolean; engine: string }>('GET', '/v1/ai/status', {
          token: await getAccessToken(),
        });
        if (live) setAi(s.enabled && s.engine === 'model');
      } catch {
        if (live) setAi(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [getAccessToken]);
  const now = sortExperience(value.experience).find((e) => !e.end);
  const build = () => {
    const text = composeCareerAbout(answers, {
      title: now?.title ?? me.title,
      company: now?.company ?? null,
    });
    if (!text.trim()) return toast({ title: 'Answer at least one question first', tone: 'info' });
    onChange({ careerSummary: text });
    setGuided(false);
  };
  const runAi = async () => {
    if (!value.careerSummary?.trim()) return;
    setBusy(true);
    try {
      const r = await polish(value.careerSummary);
      if (r.text) {
        onChange({ careerSummary: r.text });
        toast({ title: 'Polished. Read it over before you save.', tone: 'success' });
      } else toast({ title: 'The AI model isn’t set up, so nothing changed.' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Title
        icon={<Sparkles />}
        title="About (CareerSpace)"
        hint="Your professional summary. Shown at the top of CareerSpace."
      />
      <Textarea
        aria-label="Professional summary"
        rows={5}
        maxLength={3000}
        value={value.careerSummary ?? ''}
        placeholder="Background, expertise, strengths, achievements and what you want next."
        onChange={(e) => onChange({ careerSummary: e.target.value || null })}
        data-testid="career-summary"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setGuided((v) => !v)}
          data-testid="career-help-write"
        >
          <Wand2 /> Help me write
        </Button>
        {ai ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void runAi()}
            loading={busy}
            disabled={!value.careerSummary?.trim()}
          >
            <Sparkles /> Polish with AI
          </Button>
        ) : null}
        <span className="ml-auto text-meta text-text-subtle">
          {(value.careerSummary ?? '').length}/3000
        </span>
      </div>
      {guided ? (
        <div
          className="grid gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 sm:grid-cols-2"
          data-testid="career-guided"
        >
          {CAREER_ABOUT_PROMPTS.map((q) => (
            <Field key={q.key} label={q.label} htmlFor={`ca-${q.key}`} hint={q.hint}>
              <Input
                id={`ca-${q.key}`}
                value={answers[q.key] ?? ''}
                maxLength={400}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.key]: e.target.value }))}
              />
            </Field>
          ))}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button size="sm" variant="ghost" onClick={() => setGuided(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={build} data-testid="career-guided-use">
              Write my About
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function SkillsEditor({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  const top = value.topSkills ?? [];
  const cats = value.skillCategories ?? {};
  const pin = (k: string) => {
    const on = top.some((t) => t.toLowerCase() === k.toLowerCase());
    onChange({
      topSkills: on
        ? top.filter((t) => t.toLowerCase() !== k.toLowerCase())
        : [...top, k].slice(0, 5),
    });
  };
  return (
    <>
      <Title
        icon={<Pin />}
        title="Skills"
        hint="Pin up to 5 top skills and put each skill in a group. Connections can endorse them."
      />
      <Chips
        label="Add skills"
        values={value.skills}
        max={50}
        placeholder="React, Market research, Negotiation…"
        onChange={(skills) => {
          const keep = new Set(skills.map((x) => x.toLowerCase()));
          onChange({
            skills,
            topSkills: top.filter((t) => keep.has(t.toLowerCase())),
            skillCategories: Object.fromEntries(
              Object.entries(cats).filter(([k]) => keep.has(k.toLowerCase())),
            ),
          });
        }}
      />
      {value.skills.length ? (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {value.skills.map((k) => {
            const pinned = top.some((t) => t.toLowerCase() === k.toLowerCase());
            return (
              <li
                key={k}
                className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-2 py-1.5"
              >
                <button
                  type="button"
                  aria-pressed={pinned}
                  aria-label={pinned ? `Unpin ${k}` : `Pin ${k} as a top skill`}
                  disabled={!pinned && top.length >= 5}
                  onClick={() => pin(k)}
                  className={cn(
                    'rounded-md p-1',
                    pinned
                      ? 'text-amber-500'
                      : 'text-text-subtle hover:text-text disabled:opacity-40',
                  )}
                >
                  <Pin className={cn('size-4', pinned && 'fill-amber-400')} />
                </button>
                <span className="min-w-0 flex-1 truncate text-label text-text">{k}</span>
                <select
                  aria-label={`Group for ${k}`}
                  className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
                  value={cats[k] ?? 'other'}
                  onChange={(e) =>
                    onChange({ skillCategories: { ...cats, [k]: e.target.value as SkillCategory } })
                  }
                >
                  {SKILL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {SKILL_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}

function ProjectsEditor({
  value,
  onChange,
  known,
}: {
  value: ProfileSections;
  onChange: Patch;
  known: Record<string, { url: string }>;
}) {
  const { toast } = useToast();
  const upload = useProfileUpload();
  const list = value.projects ?? [];
  const [uploading, setUploading] = React.useState<string | null>(null);
  const [previews, setPreviews] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(known).map(([k, v]) => [k, v.url])),
  );
  const set = (id: string, p: Partial<PortfolioProject>) =>
    onChange({ projects: list.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const featuredCount = list.filter((x) => x.featured).length;
  const addFiles = async (x: PortfolioProject, files: FileList | null) => {
    if (!files?.length) return;
    setUploading(x.id);
    let media = [...x.media];
    try {
      for (const f of Array.from(files).slice(0, 10 - media.length)) {
        const r = await upload(f);
        media = [...media, { attachmentId: r.attachmentId, kind: r.kind, name: r.name }];
        setPreviews((p) => ({ ...p, [r.attachmentId]: r.url }));
        set(x.id, { media });
      }
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setUploading(null);
    }
  };
  return (
    <>
      <Title
        icon={<FolderKanban />}
        title="Projects and portfolio"
        hint="Case studies, research, freelance and personal work. Feature up to 3."
      />
      {list.map((x) => (
        <div
          key={x.id}
          className="relative flex flex-col gap-2 rounded-xl border border-border bg-surface-raised p-3 pr-11"
          data-testid={`edit-project-${x.id}`}
        >
          <button
            type="button"
            aria-label={`Remove ${x.title || 'project'}`}
            onClick={() => onChange({ projects: list.filter((y) => y.id !== x.id) })}
            className="absolute right-2 top-2 rounded-md p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="size-4" />
          </button>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Title" htmlFor={`pj-${x.id}-t`}>
              <Input
                id={`pj-${x.id}-t`}
                value={x.title}
                maxLength={120}
                onChange={(e) => set(x.id, { title: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Type" htmlFor={`pj-${x.id}-k`}>
                <select
                  id={`pj-${x.id}-k`}
                  className={select}
                  value={x.kind}
                  onChange={(e) => set(x.id, { kind: e.target.value as PortfolioProject['kind'] })}
                >
                  {PROJECT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {PROJECT_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status" htmlFor={`pj-${x.id}-s`}>
                <select
                  id={`pj-${x.id}-s`}
                  className={select}
                  value={x.status}
                  onChange={(e) =>
                    set(x.id, { status: e.target.value as PortfolioProject['status'] })
                  }
                >
                  <option value="completed">Completed</option>
                  <option value="ongoing">Ongoing</option>
                </select>
              </Field>
            </div>
            <YearMonth label="Start" value={x.start} onChange={(v) => set(x.id, { start: v })} />
            <YearMonth label="End" value={x.end} onChange={(v) => set(x.id, { end: v })} />
            <div className="sm:col-span-2">
              <Field label="Description" htmlFor={`pj-${x.id}-d`}>
                <Textarea
                  id={`pj-${x.id}-d`}
                  rows={3}
                  maxLength={3000}
                  value={x.description ?? ''}
                  onChange={(e) => set(x.id, { description: e.target.value })}
                />
              </Field>
            </div>
            <Field label="My contribution" htmlFor={`pj-${x.id}-r`}>
              <Textarea
                id={`pj-${x.id}-r`}
                rows={2}
                maxLength={600}
                value={x.role ?? ''}
                onChange={(e) => set(x.id, { role: e.target.value })}
              />
            </Field>
            <Field label="Outcomes" htmlFor={`pj-${x.id}-o`} hint="Results, numbers, impact">
              <Textarea
                id={`pj-${x.id}-o`}
                rows={2}
                maxLength={1500}
                value={x.outcomes ?? ''}
                onChange={(e) => set(x.id, { outcomes: e.target.value })}
              />
            </Field>
            <Field label="Skills used" htmlFor={`pj-${x.id}-sk`}>
              <Chips
                label="Skills used"
                values={x.skills}
                max={15}
                placeholder="Python, Figma…"
                onChange={(skills) => set(x.id, { skills })}
              />
            </Field>
            <Field label="Part of" htmlFor={`pj-${x.id}-e`}>
              <select
                id={`pj-${x.id}-e`}
                className={select}
                value={x.experienceId ?? ''}
                onChange={(e) => set(x.id, { experienceId: e.target.value || null })}
              >
                <option value="">No role</option>
                {value.experience.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} · {e.company}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-label text-text">Pictures, videos and documents</p>
            <div className="flex flex-wrap gap-2">
              {x.media.map((m) => (
                <span
                  key={m.attachmentId}
                  className="relative flex h-16 w-24 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface text-meta text-text-muted"
                >
                  {m.kind === 'image' && previews[m.attachmentId] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previews[m.attachmentId]} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-0.5 px-1 text-center">
                      <FileText className="size-4" aria-hidden />
                      <span className="line-clamp-1 text-[10px]">{m.name ?? m.kind}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() =>
                      set(x.id, { media: x.media.filter((y) => y.attachmentId !== m.attachmentId) })
                    }
                    className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              {x.media.length < 10 ? (
                <label className="flex h-16 w-24 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-meta text-text-muted hover:border-accent hover:text-accent">
                  {uploading === x.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ImagePlus className="size-4" />
                  )}
                  Add files
                  <input
                    type="file"
                    multiple
                    className="sr-only"
                    accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
                    onChange={(e) => {
                      void addFiles(x, e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-label text-text">Links</p>
            {x.links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <select
                  aria-label="Link type"
                  className={cn(select, 'w-28')}
                  value={l.type}
                  onChange={(e) =>
                    set(x.id, {
                      links: x.links.map((y, j) =>
                        j === i ? { ...y, type: e.target.value as typeof l.type } : y,
                      ),
                    })
                  }
                >
                  <option value="link">Link</option>
                  <option value="video">Video</option>
                  <option value="document">Document</option>
                </select>
                <Input
                  aria-label="Link label"
                  placeholder="Label"
                  value={l.label ?? ''}
                  maxLength={60}
                  onChange={(e) =>
                    set(x.id, {
                      links: x.links.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)),
                    })
                  }
                />
                <Input
                  aria-label="Link address"
                  placeholder="example.com/case-study"
                  value={l.url}
                  maxLength={300}
                  onChange={(e) =>
                    set(x.id, {
                      links: x.links.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)),
                    })
                  }
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remove link"
                  onClick={() => set(x.id, { links: x.links.filter((_, j) => j !== i) })}
                >
                  <X />
                </Button>
              </div>
            ))}
            {x.links.length < 6 ? (
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                onClick={() =>
                  set(x.id, { links: [...x.links, { url: '', label: null, type: 'link' }] })
                }
              >
                <Plus /> Add link
              </Button>
            ) : null}
          </div>
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={x.featured}
              disabled={!x.featured && featuredCount >= 3}
              onChange={(e) => set(x.id, { featured: e.target.checked })}
            />
            Feature at the top of CareerSpace{' '}
            {!x.featured && featuredCount >= 3 ? '(3 already featured)' : ''}
          </label>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={list.length >= 30}
        data-testid="add-project"
        onClick={() =>
          onChange({
            projects: [
              ...list,
              {
                id: newId(),
                title: '',
                kind: 'project',
                status: 'completed',
                start: { year: thisYear, month: null },
                end: null,
                description: null,
                role: null,
                outcomes: null,
                skills: [],
                links: [],
                media: [],
                featured: list.length === 0,
                experienceId: null,
              },
            ],
          })
        }
      >
        <Plus /> Add project
      </Button>
    </>
  );
}

function AwardsEditor({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  const list = value.awards ?? [];
  const set = (id: string, p: Partial<AwardItem>) =>
    onChange({ awards: list.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <>
      <Title
        icon={<Award />}
        title="Awards and achievements"
        hint="Awards, competitions, training, workshops and milestones."
      />
      {list.map((a) => (
        <div
          key={a.id}
          className="relative grid gap-2 rounded-xl border border-border bg-surface-raised p-3 pr-11 sm:grid-cols-2"
        >
          <button
            type="button"
            aria-label={`Remove ${a.title || 'award'}`}
            onClick={() => onChange({ awards: list.filter((x) => x.id !== a.id) })}
            className="absolute right-2 top-2 rounded-md p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="size-4" />
          </button>
          <Field label="Title" htmlFor={`aw-${a.id}-t`}>
            <Input
              id={`aw-${a.id}-t`}
              value={a.title}
              maxLength={120}
              onChange={(e) => set(a.id, { title: e.target.value })}
            />
          </Field>
          <Field label="Type" htmlFor={`aw-${a.id}-k`}>
            <select
              id={`aw-${a.id}-k`}
              className={select}
              value={a.kind}
              onChange={(e) => set(a.id, { kind: e.target.value as AwardItem['kind'] })}
            >
              {AWARD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {AWARD_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Issued by" htmlFor={`aw-${a.id}-i`}>
            <Input
              id={`aw-${a.id}-i`}
              value={a.issuer ?? ''}
              maxLength={120}
              onChange={(e) => set(a.id, { issuer: e.target.value })}
            />
          </Field>
          <YearMonth label="Date" value={a.date} onChange={(v) => set(a.id, { date: v })} />
          <Field label="Credential or news link" htmlFor={`aw-${a.id}-u`} hint="Optional">
            <Input
              id={`aw-${a.id}-u`}
              value={a.url ?? ''}
              maxLength={300}
              onChange={(e) => set(a.id, { url: e.target.value || null })}
            />
          </Field>
          <Field label="Description" htmlFor={`aw-${a.id}-d`} hint="Optional">
            <Input
              id={`aw-${a.id}-d`}
              value={a.description ?? ''}
              maxLength={1000}
              onChange={(e) => set(a.id, { description: e.target.value })}
            />
          </Field>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={list.length >= 30}
        onClick={() =>
          onChange({
            awards: [
              ...list,
              {
                id: newId(),
                title: '',
                kind: 'award',
                issuer: null,
                date: { year: thisYear, month: null },
                description: null,
                url: null,
              },
            ],
          })
        }
      >
        <Plus /> Add award
      </Button>
    </>
  );
}

/** Squares and shrinks a picked photo to 640 px (JPEG). */
async function squarePhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(640, side);
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
  if (!blob) throw new Error('That picture could not be read');
  return blob;
}

/**
 * CareerSpace & SocialSphere settings: which mode opens first and each mode's own photo.
 * Saves straight away (like Photos).
 */
export function ModesTab({
  me,
  online,
  onSaved,
}: {
  me: MyRichProfile;
  online: boolean;
  onSaved: (v: MyRichProfile) => void;
}) {
  const { toast } = useToast();
  const { getAccessToken } = useAuth();
  const photo = useModePhoto();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (what: string, fn: () => Promise<MyRichProfile>, done: string) => {
    setBusy(what);
    try {
      onSaved(await fn());
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const setDefault = (d: DefaultModeChoice) =>
    void run(
      'default',
      async () =>
        apiRequest<MyRichProfile>('PATCH', '/v1/me/profile/full', {
          token: await getAccessToken(),
          body: { modes: { defaultMode: d } },
        }),
      'Saved. Visitors land on your choice.',
    );
  const LABEL: Record<DefaultModeChoice, { title: string; hint: string }> = {
    auto: {
      title: 'Smart',
      hint: 'Colleagues and connections see CareerSpace first, everyone else SocialSphere.',
    },
    career: { title: PROFILE_MODE_INFO.career.name, hint: PROFILE_MODE_INFO.career.tagline },
    social: { title: PROFILE_MODE_INFO.social.name, hint: PROFILE_MODE_INFO.social.tagline },
  };
  return (
    <div className="flex flex-col gap-4" data-testid="profile-modes-tab">
      <div>
        <p className="text-label font-semibold text-text">Which side opens first for visitors</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Default mode">
          {DEFAULT_MODE_CHOICES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={me.modes.defaultMode === d}
              disabled={!online || busy === 'default'}
              onClick={() => setDefault(d)}
              className={cn(
                'rounded-xl border p-3 text-left transition',
                me.modes.defaultMode === d
                  ? 'border-accent bg-accent-soft'
                  : 'border-border hover:border-accent/50',
              )}
              data-testid={`default-mode-${d}`}
            >
              <span className="block text-label font-semibold text-text">{LABEL[d].title}</span>
              <span className="block text-meta text-text-muted">{LABEL[d].hint}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="text-label font-semibold text-text">A different photo for each side</p>
        <p className="text-meta text-text-muted">
          Changing one never changes the other. Without its own photo, a side uses your main profile
          photo.
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {PROFILE_MODES.map((m: ProfileMode) => {
            const own = me.identity?.photos[m];
            return (
              <div
                key={m}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised p-3"
              >
                <Avatar name={me.displayName} src={avatarUrl(own ?? me.avatarUrl)} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-label font-semibold text-text">{PROFILE_MODE_INFO[m].name}</p>
                  <p className="text-meta text-text-muted">
                    {own ? 'Its own photo' : 'Uses your main photo'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <label
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-meta text-text hover:border-accent',
                        (!online || busy === m) && 'pointer-events-none opacity-50',
                      )}
                    >
                      {busy === m ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Camera className="size-3.5" />
                      )}
                      {own ? 'Change' : 'Add photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        data-testid={`mode-photo-${m}`}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f)
                            void run(
                              m,
                              async () => photo.set(m, await squarePhoto(f)),
                              `${PROFILE_MODE_INFO[m].name} photo saved`,
                            );
                        }}
                      />
                    </label>
                    {own ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!online || busy === m}
                        onClick={() =>
                          void run(m, () => photo.remove(m), 'Back to your main photo')
                        }
                      >
                        Use main photo
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {PROFILE_MODES.map((m) => (
        <SideLook key={m} mode={m} me={me} online={online} onSaved={onSaved} />
      ))}
    </div>
  );
}

/**
 * One side's own cover, link and look (palette, accent, cards, shape, pattern). Changes show
 * on the preview at once and are saved with one button.
 */
function SideLook({
  mode,
  me,
  online,
  onSaved,
}: {
  mode: ProfileMode;
  me: MyRichProfile;
  online: boolean;
  onSaved: (v: MyRichProfile) => void;
}) {
  const { toast } = useToast();
  const { getAccessToken } = useAuth();
  const banners = useModeBanner();
  const info = PROFILE_MODE_INFO[mode];
  const saved = me.modes.look?.[mode] ?? DEFAULT_MODE_LOOKS[mode];
  const [look, setLook] = React.useState<ModeLook>(saved);
  const [link, setLink] = React.useState({
    url: me.modes.link?.[mode]?.url ?? '',
    label: me.modes.link?.[mode]?.label ?? '',
  });
  const [busy, setBusy] = React.useState<string | null>(null);
  const [cover, setCover] = React.useState<{
    src: string;
    blob: Blob;
    size: { width: number; height: number };
  } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const st = lookStyle(look, mode);
  const ownBanner = me.identity?.banners?.[mode];
  const bannerSrc = avatarUrl(ownBanner?.url ?? me.bannerUrl);
  const dirty =
    JSON.stringify(look) !== JSON.stringify(saved) ||
    link.url.trim() !== (me.modes.link?.[mode]?.url ?? '') ||
    link.label.trim() !== (me.modes.link?.[mode]?.label ?? '');
  const run = async (what: string, fn: () => Promise<MyRichProfile>, done: string) => {
    setBusy(what);
    try {
      onSaved(await fn());
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const save = () =>
    void run(
      'save',
      async () =>
        apiRequest<MyRichProfile>('PATCH', '/v1/me/profile/full', {
          token: await getAccessToken(),
          body: {
            modes: {
              look: { [mode]: look },
              link: {
                [mode]: link.url.trim()
                  ? { url: link.url.trim(), label: link.label.trim() || null }
                  : null,
              },
            },
          },
        }),
      `${info.name} look saved`,
    );
  const seg = <K extends string>(
    label: string,
    options: readonly K[],
    labels: Record<K, string>,
    value: K,
    set: (v: K) => void,
  ) => (
    <div>
      <p className="text-meta font-semibold text-text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => set(o)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta transition',
              value === o
                ? 'border-accent bg-accent-soft font-semibold text-text'
                : 'border-border text-text-muted hover:border-accent/50',
            )}
          >
            {labels[o]}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <section
      className="overflow-hidden rounded-2xl border border-border bg-surface-raised"
      data-testid={`side-look-${mode}`}
    >
      {/* Live preview: this side's cover, photo, link and colours. */}
      <div className="relative" {...st.attrs}>
        <div className="relative h-28 overflow-hidden" style={{ background: st.gradient }}>
          {bannerSrc ? (
            <img src={bannerSrc} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
          <div className="absolute bottom-2 left-3 flex items-center gap-2">
            <Avatar
              name={me.displayName}
              src={avatarUrl(me.identity?.photos[mode] ?? me.avatarUrl)}
              size="md"
            />
            <div>
              <p className="text-label font-bold text-white">{info.name}</p>
              {link.url.trim() ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ background: st.gradient, color: st.ink }}
                >
                  <Link2 className="size-3" aria-hidden />
                  {link.label.trim() || companyHost(link.url) || link.url}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="h-1" style={{ background: st.bar }} />
      </div>
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-label font-semibold text-text">
            {info.name} cover
            <span className="block text-meta font-normal text-text-muted">
              {ownBanner ? 'Its own cover' : 'Uses your main cover'}
            </span>
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={!online || busy === 'cover'}
            onClick={() => fileRef.current?.click()}
            data-testid={`mode-banner-${mode}-pick`}
          >
            <ImagePlus /> {ownBanner ? 'Change cover' : 'Add a cover for this side'}
          </Button>
          {ownBanner ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={!online || busy === 'cover'}
              onClick={() =>
                void run('cover', () => banners.remove(mode), 'Back to your main cover')
              }
            >
              Use main cover
            </Button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            data-testid={`mode-banner-${mode}`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                void prepareCover(f)
                  .then((r) =>
                    setCover({ src: URL.createObjectURL(r.blob), blob: r.blob, size: r }),
                  )
                  .catch((err: Error) => toast({ title: err.message, tone: 'danger' }));
            }}
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
          <Field label={`Link on ${info.name}`} htmlFor={`ml-${mode}`}>
            <Input
              id={`ml-${mode}`}
              type="url"
              placeholder={
                mode === 'career' ? 'https://your-portfolio.com' : 'https://linktr.ee/you'
              }
              value={link.url}
              onChange={(e) => setLink((l) => ({ ...l, url: e.target.value }))}
              data-testid={`mode-link-${mode}`}
            />
          </Field>
          <Field label="Button text" htmlFor={`mlt-${mode}`}>
            <Input
              id={`mlt-${mode}`}
              placeholder={mode === 'career' ? 'Portfolio' : 'My links'}
              maxLength={40}
              value={link.label}
              onChange={(e) => setLink((l) => ({ ...l, label: e.target.value }))}
            />
          </Field>
        </div>

        <div>
          <p className="text-meta font-semibold text-text-muted">Ready-made looks</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {MODE_LOOK_PRESETS.filter((p) => p.for === mode)
              .concat(MODE_LOOK_PRESETS.filter((p) => p.for !== mode))
              .map((p) => {
                const ps = lookStyle(p.look, mode);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setLook(p.look)}
                    className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 text-meta hover:border-accent"
                    data-testid={`look-preset-${mode}-${p.id}`}
                  >
                    <span className="size-6 rounded-full" style={{ background: ps.gradient }} />
                    {p.name}
                  </button>
                );
              })}
          </div>
        </div>
        <div>
          <p className="text-meta font-semibold text-text-muted">Colours</p>
          <div
            className="mt-1 flex flex-wrap items-center gap-2"
            role="radiogroup"
            aria-label="Colours"
          >
            {MODE_PALETTE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={look.palette === id}
                aria-label={MODE_PALETTES[id].name}
                title={MODE_PALETTES[id].name}
                onClick={() => setLook((l) => ({ ...l, palette: id, accent: null }))}
                className={cn(
                  'size-8 rounded-full ring-offset-2 ring-offset-surface transition',
                  look.palette === id ? 'ring-2 ring-text' : 'hover:scale-110',
                )}
                style={{
                  background: `linear-gradient(135deg, ${MODE_PALETTES[id].colors.join(', ')})`,
                }}
              />
            ))}
            <label className="ml-2 flex items-center gap-2 text-meta text-text-muted">
              Your own accent
              <input
                type="color"
                value={look.accent ?? MODE_PALETTES[look.palette].accent}
                onChange={(e) => setLook((l) => ({ ...l, accent: e.target.value }))}
                className="size-8 cursor-pointer rounded border border-border bg-transparent"
                data-testid={`look-accent-${mode}`}
              />
            </label>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {seg('Cards', MODE_CARD_STYLES, MODE_CARD_LABELS, look.cards, (cards) =>
            setLook((l) => ({ ...l, cards })),
          )}
          {seg('Corners', MODE_SHAPES, MODE_SHAPE_LABELS, look.shape, (shape) =>
            setLook((l) => ({ ...l, shape })),
          )}
          {seg('Background', MODE_PATTERNS, MODE_PATTERN_LABELS, look.pattern, (pattern) =>
            setLook((l) => ({ ...l, pattern })),
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            disabled={!dirty}
            onClick={() => {
              setLook(saved);
              setLink({
                url: me.modes.link?.[mode]?.url ?? '',
                label: me.modes.link?.[mode]?.label ?? '',
              });
            }}
          >
            Undo changes
          </Button>
          <Button
            disabled={!online || !dirty}
            loading={busy === 'save'}
            onClick={save}
            data-testid={`side-look-save-${mode}`}
          >
            Save {info.name} look
          </Button>
        </div>
      </div>
      <CoverEditor
        open={!!cover}
        src={cover?.src ?? null}
        size={cover?.size ?? null}
        busy={busy === 'cover'}
        onCancel={() => setCover(null)}
        onSave={(fr) => {
          const c = cover;
          if (!c) return;
          void run('cover', () => banners.set(mode, c.blob, fr), `${info.name} cover saved`).then(
            () => {
              URL.revokeObjectURL(c.src);
              setCover(null);
            },
          );
        }}
      />
    </section>
  );
}
