'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import { Camera, ImagePlus, Move, Sparkles, Trash2, Users, Globe, UserCheck } from 'lucide-react';
import {
  MOOD_SUGGESTIONS,
  type MyRichProfile,
  type SocialAccount,
  type UpdateRichProfile,
  EMPTY_PROFILE_SECTIONS,
  socialSide,
  type ProfileSections,
} from '@sampledge/contracts';
import { sectionsPatch } from '@sampledge/contracts';
import { NetworkListingCard, PersonalNetworkLinkCard } from '../network/discover';
import { Avatar, Button, Field, Input, cn, useToast } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { CropDialog } from '@/components/workspace/profile-card';
import { useEngine } from '@/lib/engine';
import { useMyProfile } from '@/lib/profile';
import { PeoplePick } from './people-pick';
import { ProfileCover } from './profile-cover';
import { useCoverFlow } from './cover-editor';
import { useProfileViewer } from './profile-viewer';

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC' }),
);

export interface ProfileDraftValues {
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

export function toDraft(p: MyRichProfile): ProfileDraftValues {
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
export function draftPatch(p: MyRichProfile, d: ProfileDraftValues): UpdateRichProfile {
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

type Me = ReturnType<typeof useMyProfile>;

export function PhotosTab({ me, online }: { me: Me; online: boolean }) {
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
  const { openLook, available } = useProfileViewer();
  return (
    <div className="flex flex-col gap-4">
      {available ? (
        <Button
          variant="secondary"
          disabled={!online}
          onClick={() => openLook('photo')}
          data-testid="editor-open-look"
        >
          <Sparkles /> Choose from ready photos, covers and frames
        </Button>
      ) : null}
      <div>
        <p className="text-label text-text">Cover photo</p>
        <p className="text-meta text-text-muted">
          Your whole picture is kept. Fill the width or show all of it, drag to reposition and zoom.
        </p>
        <ProfileCover
          url={banner}
          framing={p.bannerFraming}
          seed={p.displayName + p.userId}
          className="mt-2 max-h-[150px] rounded-2xl border border-border"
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

export function EmailField({ me, online }: { me: Me; online: boolean }) {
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

/** Who may open the profile at all. Saves at once on every change (like a settings screen). */
export function WholeProfilePrivacy({ me, online }: { me: Me; online: boolean }) {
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
      {isConnect() ? null : (
        <>
          <NetworkListingCard />
          <PersonalNetworkLinkCard />
        </>
      )}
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
    </div>
  );
}

const select =
  'h-10 rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

type Draft = ProfileDraftValues;
interface FormProps {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
}

export function BirthdayFields({ draft, setDraft }: FormProps) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  return (
    <div>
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
              setDraft((d) => (d ? { ...d, bDay: '', bMonth: '', bYear: '', showYear: false } : d))
            }
          >
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function MoodFields({ draft, setDraft }: FormProps) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  return (
    <div>
      <p className="text-label text-text">Mood</p>
      <p className="text-meta text-text-muted">Shows beside your name everywhere in SampConnect.</p>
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
                'flex aspect-square items-center justify-center rounded-full border text-[20px] transition hover:-translate-y-0.5',
                on ? 'border-accent bg-accent-soft shadow-md' : 'border-border bg-surface-raised',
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
            onClick={() => setDraft((d) => (d ? { ...d, moodEmoji: '', moodText: '' } : d))}
          >
            Clear mood
          </Button>
        ) : null}
      </div>
    </div>
  );
}
