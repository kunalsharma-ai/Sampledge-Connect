'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import { Camera, ImagePlus, Lock, Move, Trash2, Users, Globe, UserCheck, X } from 'lucide-react';
import {
  MOOD_SUGGESTIONS,
  PROFILE_FIELDS,
  PROFILE_FIELD_LABELS,
  type MyRichProfile,
  type ProfileAudience,
  type ProfileEditTab,
  type ProfileField,
  type SocialAccount,
  type UpdateRichProfile,
  EMPTY_PROFILE_SECTIONS,
  socialSide,
  type ProfileSections,
} from '@sampledge/contracts';
import {
  EducationTab,
  MoreTab,
  PlaceFields,
  WorkTab,
  sectionsPatch,
} from './profile-sections-editor';
import { NetworkListingCard, PersonalNetworkLinkCard } from '../network/discover';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { CropDialog } from '@/components/workspace/profile-card';
import { useEngine } from '@/lib/engine';
import { useMyProfile } from '@/lib/profile';
import { ProfileCover } from './profile-cover';
import { useCoverFlow } from './cover-editor';
import { SocialLinksEditor } from './social-links-editor';
import { CareerTabEditor, ModesTab } from './career-editor';

type Tab = ProfileEditTab;
const TABS: { id: Tab; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'photos', label: 'Photos' },
  { id: 'modes', label: 'CareerSpace & SocialSphere' },
  { id: 'contact', label: 'Contact & details' },
  { id: 'social', label: 'External accounts' },
  { id: 'work', label: 'Work' },
  { id: 'career', label: 'Portfolio & skills' },
  { id: 'education', label: 'Education' },
  { id: 'more', label: 'More about you' },
  { id: 'privacy', label: 'Privacy' },
];

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC' }),
);

interface Draft {
  displayName: string;
  headline: string;
  pronouns: string;
  bio: string;
  moodEmoji: string;
  moodText: string;
  phone: string;
  location: string;
  bDay: string;
  bMonth: string;
  bYear: string;
  showYear: boolean;
  socials: SocialAccount[];
  sections: ProfileSections;
}

function toDraft(p: MyRichProfile): Draft {
  const socials = p.socials.map((s) => ({ ...s }));
  return {
    displayName: p.displayName,
    headline: p.headline ?? '',
    pronouns: p.pronouns ?? '',
    bio: p.bio ?? '',
    moodEmoji: p.mood?.emoji ?? '',
    moodText: p.mood?.text ?? '',
    phone: p.phone ?? '',
    location: p.location ?? '',
    bDay: p.birthday ? String(p.birthday.day) : '',
    bMonth: p.birthday ? String(p.birthday.month) : '',
    bYear: p.birthday?.year ? String(p.birthday.year) : '',
    showYear: p.birthday?.showYear ?? false,
    socials,
    sections: { ...EMPTY_PROFILE_SECTIONS, ...(p.sections ?? {}) },
  };
}

/** What changed between the saved profile and the draft, as a PATCH body. */
function diff(p: MyRichProfile, d: Draft): UpdateRichProfile {
  const s = toDraft(p);
  const body: UpdateRichProfile = {};
  for (const k of ['displayName', 'headline', 'pronouns', 'bio', 'phone', 'location'] as const)
    if (d[k] !== s[k]) (body as Record<string, string>)[k] = d[k];
  if (d.moodEmoji !== s.moodEmoji || d.moodText !== s.moodText)
    body.mood = d.moodEmoji ? { emoji: d.moodEmoji, text: d.moodText.trim() || null } : null;
  if (
    d.bDay !== s.bDay ||
    d.bMonth !== s.bMonth ||
    d.bYear !== s.bYear ||
    d.showYear !== s.showYear
  )
    body.birthday =
      d.bDay && d.bMonth
        ? {
            day: Number(d.bDay),
            month: Number(d.bMonth),
            year: d.bYear ? Number(d.bYear) : null,
            showYear: d.showYear && !!d.bYear,
          }
        : null;
  const clean = (list: SocialAccount[]) =>
    list
      .filter((x) => x.value.trim())
      .map((x) => ({
        network: x.network,
        value: x.value.trim(),
        side: socialSide(x),
        audience: x.audience ?? 'everyone',
        label: x.network === 'custom' ? x.label?.trim() || null : null,
        description: x.description?.trim() || null,
      }));
  if (JSON.stringify(clean(d.socials)) !== JSON.stringify(clean(s.socials)))
    body.socials = clean(d.socials);
  Object.assign(body, sectionsPatch(s.sections, d.sections));
  return body;
}

const select =
  'h-10 rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** Edit everything on your profile. Saves to the server; every device and viewer updates live. */
export function ProfileEditor({
  open,
  onOpenChange,
  initialTab = 'basics',
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialTab?: Tab;
}) {
  const me = useMyProfile();
  const { state } = useEngine();
  const online = state.connectivity !== 'offline';
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>(initialTab);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      if (me.data) setDraft(toDraft(me.data));
    } else setDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab]);
  React.useEffect(() => {
    if (open && !draft && me.data) setDraft(toDraft(me.data));
  }, [open, draft, me.data]);

  const body = me.data && draft ? diff(me.data, draft) : {};
  const dirty = Object.keys(body).length > 0;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  const save = async () => {
    if (!dirty) return onOpenChange(false);
    setSaving(true);
    setError(null);
    try {
      const v = await me.update(body);
      setDraft(toDraft(v));
      toast({ title: 'Profile saved', description: 'Everyone sees it now.', tone: 'success' });
      onOpenChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Edit profile"
        description="Show people who you are. Choose who sees each part under Privacy."
        className="w-[min(860px,calc(100vw-2rem))]"
      >
        {!me.data || !draft ? (
          <p className="text-label text-text-muted">Loading your profile…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-surface-sunken p-1">
              {TABS.filter((t) => !isConnect() || t.id !== 'social').map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-label transition',
                    tab === t.id
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'basics' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" htmlFor="pe-name">
                  <Input
                    id="pe-name"
                    value={draft.displayName}
                    maxLength={80}
                    onChange={(e) => set('displayName', e.target.value)}
                  />
                </Field>
                <Field label="Pronouns" htmlFor="pe-pronouns" hint="Optional">
                  <Input
                    id="pe-pronouns"
                    value={draft.pronouns}
                    maxLength={30}
                    placeholder="she/her, he/him, they/them"
                    onChange={(e) => set('pronouns', e.target.value)}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field
                    label="Headline"
                    htmlFor="pe-headline"
                    hint={`${draft.headline.length}/160`}
                  >
                    <Input
                      id="pe-headline"
                      value={draft.headline}
                      maxLength={160}
                      placeholder="Insights Director · Qual and quant in 12 markets"
                      onChange={(e) => set('headline', e.target.value)}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Bio" htmlFor="pe-bio" hint={`${draft.bio.length}/1000`}>
                    <Textarea
                      id="pe-bio"
                      rows={4}
                      value={draft.bio}
                      maxLength={1000}
                      placeholder="What you do, what you love, what people can talk to you about…"
                      onChange={(e) => set('bio', e.target.value)}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-label text-text">Mood</p>
                  <p className="text-meta text-text-muted">
                    Shows beside your name everywhere in SampConnect.
                  </p>
                  <div
                    className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10"
                    role="radiogroup"
                    aria-label="Mood"
                  >
                    {MOOD_SUGGESTIONS.map((m) => {
                      const on = draft.moodEmoji === m.emoji;
                      return (
                        <button
                          key={m.emoji}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          title={m.text}
                          onClick={() =>
                            setDraft((d) =>
                              d
                                ? on
                                  ? { ...d, moodEmoji: '', moodText: '' }
                                  : { ...d, moodEmoji: m.emoji, moodText: m.text }
                                : d,
                            )
                          }
                          className={cn(
                            'flex aspect-square items-center justify-center rounded-xl border text-[22px] transition hover:scale-110',
                            on
                              ? 'border-accent bg-accent-soft shadow-md'
                              : 'border-border bg-surface-raised',
                          )}
                        >
                          {m.emoji}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[120px_1fr_auto]">
                    <Input
                      aria-label="Mood emoji"
                      value={draft.moodEmoji}
                      maxLength={16}
                      placeholder="Any emoji"
                      onChange={(e) => set('moodEmoji', e.target.value.trim())}
                    />
                    <Input
                      aria-label="Mood text"
                      value={draft.moodText}
                      maxLength={40}
                      placeholder="How you feel, e.g. Productive"
                      onChange={(e) => set('moodText', e.target.value)}
                    />
                    {draft.moodEmoji ? (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft((d) => (d ? { ...d, moodEmoji: '', moodText: '' } : d))
                        }
                      >
                        Clear mood
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === 'photos' ? <PhotosTab me={me} online={online} /> : null}

            {tab === 'contact' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {/* SAM Connect profiles carry no way to reach someone outside it. */}
                {isConnect() ? null : (
                  <>
                    <EmailField me={me} online={online} />
                    <Field label="Phone" htmlFor="pe-phone">
                      <Input
                        id="pe-phone"
                        type="tel"
                        value={draft.phone}
                        maxLength={32}
                        placeholder="+91 98765 43210"
                        onChange={(e) => set('phone', e.target.value)}
                      />
                    </Field>
                  </>
                )}
                <Field label="Location" htmlFor="pe-location">
                  <Input
                    id="pe-location"
                    value={draft.location}
                    maxLength={100}
                    placeholder="Mumbai, India"
                    onChange={(e) => set('location', e.target.value)}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <PlaceFields
                    value={draft.sections.place}
                    onChange={(place) =>
                      setDraft((d) => (d ? { ...d, sections: { ...d.sections, place } } : d))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <p className="text-label text-text">Birthday</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Birthday day"
                      className={select}
                      value={draft.bDay}
                      onChange={(e) => set('bDay', e.target.value)}
                    >
                      <option value="">Day</option>
                      {Array.from({ length: 31 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Birthday month"
                      className={select}
                      value={draft.bMonth}
                      onChange={(e) => set('bMonth', e.target.value)}
                    >
                      <option value="">Month</option>
                      {MONTHS.map((m, i) => (
                        <option key={m} value={i + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <Input
                      aria-label="Birth year (optional)"
                      className="w-28"
                      inputMode="numeric"
                      value={draft.bYear}
                      maxLength={4}
                      placeholder="Year"
                      onChange={(e) => set('bYear', e.target.value.replace(/\D/g, ''))}
                    />
                    <label className="flex items-center gap-2 text-label font-normal text-text-muted">
                      <input
                        type="checkbox"
                        checked={draft.showYear}
                        disabled={!draft.bYear}
                        onChange={(e) => set('showYear', e.target.checked)}
                      />
                      Show the year
                    </label>
                    {draft.bDay || draft.bMonth ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDraft((d) =>
                            d ? { ...d, bDay: '', bMonth: '', bYear: '', showYear: false } : d,
                          )
                        }
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === 'social' ? (
              <div className="space-y-6">
                {(['career', 'social'] as const).map((side) => (
                  <SocialLinksEditor
                    key={side}
                    side={side}
                    value={draft.socials}
                    onChange={(socials) => setDraft((d) => (d ? { ...d, socials } : d))}
                  />
                ))}
              </div>
            ) : null}

            {tab === 'work' || tab === 'education' || tab === 'more'
              ? (() => {
                  const Section =
                    tab === 'work' ? WorkTab : tab === 'education' ? EducationTab : MoreTab;
                  return (
                    <div className="max-h-[52dvh] overflow-y-auto pr-1">
                      <Section
                        value={draft.sections}
                        onChange={(patch) =>
                          setDraft((d) => (d ? { ...d, sections: { ...d.sections, ...patch } } : d))
                        }
                      />
                    </div>
                  );
                })()
              : null}

            {tab === 'career' ? (
              <div className="max-h-[52dvh] overflow-y-auto pr-1">
                <CareerTabEditor
                  me={me.data}
                  value={draft.sections}
                  onChange={(patch) =>
                    setDraft((d) => (d ? { ...d, sections: { ...d.sections, ...patch } } : d))
                  }
                />
              </div>
            ) : null}

            {tab === 'modes' ? (
              <ModesTab me={me.data} online={online} onSaved={(v) => me.put(v)} />
            ) : null}

            {tab === 'privacy' ? <PrivacyTab me={me} online={online} /> : null}

            {error ? (
              <p role="alert" className="text-label text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              {!online ? (
                <span className="mr-auto text-meta text-warning">
                  You’re offline. Saving needs a connection.
                </span>
              ) : null}
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {dirty ? 'Cancel' : 'Close'}
              </Button>
              {tab !== 'photos' && tab !== 'privacy' && tab !== 'modes' ? (
                <Button
                  onClick={() => void save()}
                  loading={saving}
                  disabled={!dirty || !online || !draft.displayName.trim()}
                  data-testid="profile-save"
                >
                  Save profile
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Me = ReturnType<typeof useMyProfile>;

function PhotosTab({ me, online }: { me: Me; online: boolean }) {
  const { toast } = useToast();
  const p = me.data!;
  const [crop, setCrop] = React.useState<{ src: string; kind: 'photo' | 'banner' } | null>(null);
  const [busy, setBusy] = React.useState<'photo' | 'banner' | null>(null);
  const photoRef = React.useRef<HTMLInputElement>(null);
  const pick = (kind: 'photo' | 'banner') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/'))
      return toast({ title: 'Choose a photo (PNG, JPEG or WebP)', tone: 'danger' });
    setCrop({ src: URL.createObjectURL(f), kind });
  };
  const run = async (kind: 'photo' | 'banner', fn: () => Promise<unknown>, ok: string) => {
    setBusy(kind);
    try {
      await fn();
      toast({ title: ok, tone: 'success' });
    } catch (e) {
      toast({ title: 'Not saved', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const banner = avatarUrl(p.bannerUrl);
  const cover = useCoverFlow(me);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-label text-text">Cover photo</p>
        <p className="text-meta text-text-muted">
          Your whole picture is kept. Fill the width or show all of it, drag to reposition and zoom.
        </p>
        <ProfileCover
          url={banner}
          framing={p.bannerFraming}
          seed={p.displayName + p.userId}
          className="mt-2 rounded-2xl border border-border"
          rounded={false}
          testId="editor-cover"
        >
          <div className="absolute bottom-2 right-2 flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!online}
              onClick={cover.pick}
              data-testid="editor-cover-change"
            >
              <ImagePlus /> {banner ? 'Change cover' : 'Add cover photo'}
            </Button>
            {banner ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={!online}
                onClick={cover.reframe}
                data-testid="editor-cover-reframe"
              >
                <Move /> Reposition
              </Button>
            ) : null}
            {banner ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label="Remove cover photo"
                disabled={!online || !!busy}
                onClick={() => void run('banner', () => me.removeBanner(), 'Cover photo removed')}
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
        </ProfileCover>
        {cover.element}
      </div>
      <div className="flex items-center gap-4">
        <Avatar
          name={p.displayName}
          src={avatarUrl(p.avatarUrl)}
          size="lg"
          className="[&>span:first-child]:size-24 [&>span:first-child]:text-h2"
        />
        <div className="flex flex-col gap-2">
          <p className="text-label text-text">Profile photo</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!online}
              loading={busy === 'photo'}
              onClick={() => photoRef.current?.click()}
            >
              <Camera /> {p.avatarUrl ? 'Change photo' : 'Add photo'}
            </Button>
            {p.avatarUrl ? (
              <Button
                size="sm"
                variant="ghost"
                aria-label="Remove profile photo"
                disabled={!online || !!busy}
                onClick={() => void run('photo', () => me.removeAvatar(), 'Profile photo removed')}
              >
                <Trash2 /> Remove
              </Button>
            ) : null}
          </div>
        </div>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Choose a profile photo"
          tabIndex={-1}
          onChange={pick('photo')}
        />
      </div>
      <CropDialog
        src={crop?.src ?? null}
        shape={undefined}
        onClose={() => {
          if (crop) URL.revokeObjectURL(crop.src);
          setCrop(null);
        }}
        onDone={(d) => {
          const kind = crop!.kind;
          void run(
            kind,
            () => (kind === 'banner' ? me.setBanner(d) : me.setAvatar(d)),
            kind === 'banner' ? 'Cover photo updated' : 'Profile photo updated',
          );
        }}
      />
    </div>
  );
}

function EmailField({ me, online }: { me: Me; online: boolean }) {
  const { toast } = useToast();
  const [editing, setEditing] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const current = me.data!.email ?? '';
  if (!editing)
    return (
      <Field label="Email" htmlFor="pe-email">
        <div className="flex gap-2">
          <Input id="pe-email" value={current} readOnly className="flex-1" />
          <Button
            variant="secondary"
            disabled={!online}
            onClick={() => {
              setEmail(current);
              setPassword('');
              setError(null);
              setEditing(true);
            }}
          >
            Change
          </Button>
        </div>
      </Field>
    );
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-sunken p-3 sm:col-span-2">
      <Field label="New email" htmlFor="pe-new-email">
        <Input
          id="pe-new-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label="Your password" htmlFor="pe-email-pw" hint="To confirm it’s you">
        <Input
          id="pe-email-pw"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button
          loading={busy}
          disabled={!email.includes('@') || !password}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await me.changeEmail(email, password);
              toast({
                title: 'Email changed',
                description: `Sign in with ${email} from now on.`,
                tone: 'success',
              });
              setEditing(false);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Change email
        </Button>
      </div>
    </div>
  );
}

const AUDIENCES: { id: ProfileAudience; label: string; icon: React.ReactNode }[] = [
  { id: 'everyone', label: 'Everyone', icon: <Globe className="size-3.5" /> },
  { id: 'connections', label: 'Connections', icon: <UserCheck className="size-3.5" /> },
  { id: 'nobody', label: 'Only me', icon: <Lock className="size-3.5" /> },
];

/** Privacy saves at once on every change (like a settings screen). */
function PrivacyTab({ me, online }: { me: Me; online: boolean }) {
  const { toast } = useToast();
  const { directory } = useEngine();
  const p = me.data!;
  const [busy, setBusy] = React.useState(false);
  const save = async (body: UpdateRichProfile) => {
    setBusy(true);
    try {
      await me.update(body);
      toast({ title: 'Privacy updated', tone: 'success' });
    } catch (e) {
      toast({ title: 'Not saved', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const people = [...directory.values()]
    .filter((u) => u.userId !== p.userId && u.status === 'active')
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const vis = p.visibility;
  return (
    <div className="flex flex-col gap-4" aria-busy={busy}>
      <NetworkListingCard />
      <PersonalNetworkLinkCard />
      <section className="rounded-2xl border border-border bg-surface-raised p-4">
        <p className="text-label text-text">Who can see your full profile</p>
        <p className="text-meta text-text-muted">
          Anyone else sees only your name, and your photo if its setting allows. “Connections” are
          people you’re connected with (in your organization: full members, not guests).
        </p>
        <div
          className="mt-3 grid gap-2 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Profile visibility"
        >
          {(
            [
              ['everyone', 'Everyone', <Globe key="g" className="size-4" />],
              ['connections', 'My connections', <Users key="u" className="size-4" />],
              ['selected', 'Selected people', <UserCheck key="c" className="size-4" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              role="radio"
              aria-checked={vis.audience === id}
              disabled={!online || busy}
              onClick={() => void save({ visibility: { audience: id } })}
              className={cn(
                'flex items-center gap-2 rounded-xl border px-3 py-2 text-label transition',
                vis.audience === id
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {icon} {label}
            </button>
          ))}
        </div>
        {vis.audience === 'selected' ? (
          <PeoplePick
            label="People who can see it"
            people={people}
            value={vis.selectedUserIds}
            disabled={!online || busy}
            onChange={(ids) => void save({ visibility: { selectedUserIds: ids } })}
          />
        ) : null}
        <PeoplePick
          label="Hide my profile from"
          people={people}
          value={vis.hiddenFromUserIds}
          disabled={!online || busy}
          onChange={(ids) => void save({ visibility: { hiddenFromUserIds: ids } })}
        />
      </section>
      <section className="rounded-2xl border border-border bg-surface-raised p-4">
        <p className="text-label text-text">Who can see each part</p>
        <ul className="mt-2 divide-y divide-border">
          {PROFILE_FIELDS.map((f: ProfileField) => (
            <li key={f} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="text-label text-text">{PROFILE_FIELD_LABELS[f].label}</p>
                <p className="text-meta text-text-muted">{PROFILE_FIELD_LABELS[f].hint}</p>
              </div>
              <div
                className="flex rounded-lg bg-surface-sunken p-0.5"
                role="radiogroup"
                aria-label={`Who can see: ${PROFILE_FIELD_LABELS[f].label}`}
              >
                {AUDIENCES.map((a) => (
                  <button
                    key={a.id}
                    role="radio"
                    aria-checked={p.privacy[f] === a.id}
                    disabled={!online || busy}
                    onClick={() => void save({ privacy: { [f]: a.id } })}
                    className={cn(
                      'flex items-center gap-1 rounded-md px-2.5 py-1 text-meta transition',
                      p.privacy[f] === a.id
                        ? 'bg-surface text-text shadow-sm'
                        : 'text-text-muted hover:text-text',
                    )}
                  >
                    {a.icon} {a.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function PeoplePick({
  label,
  people,
  value,
  disabled,
  onChange,
}: {
  label: string;
  people: { userId: string; displayName: string; avatarUrl?: string | null }[];
  value: string[];
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = React.useState('');
  const byId = new Map(people.map((u) => [u.userId, u]));
  const matches = q.trim()
    ? people
        .filter(
          (u) =>
            !value.includes(u.userId) &&
            u.displayName.toLowerCase().includes(q.trim().toLowerCase()),
        )
        .slice(0, 6)
    : [];
  return (
    <div className="mt-3">
      <p className="text-meta text-text-muted">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {value.map((id) => (
          <span
            key={id}
            className="flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-meta text-text"
          >
            {byId.get(id)?.displayName ?? 'Someone'}
            <button
              aria-label={`Remove ${byId.get(id)?.displayName ?? 'person'}`}
              disabled={disabled}
              onClick={() => onChange(value.filter((v) => v !== id))}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <Input
        className="mt-2"
        placeholder="Type a name"
        aria-label={label}
        value={q}
        disabled={disabled}
        onChange={(e) => setQ(e.target.value)}
      />
      {matches.length ? (
        <ul className="mt-1 rounded-xl border border-border bg-surface">
          {matches.map((u) => (
            <li key={u.userId}>
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-label hover:bg-surface-raised"
                onClick={() => {
                  onChange([...value, u.userId]);
                  setQ('');
                }}
              >
                <Avatar name={u.displayName} src={avatarUrl(u.avatarUrl)} size="xs" />
                <PersonLink userId={u.userId} name={u.displayName} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
