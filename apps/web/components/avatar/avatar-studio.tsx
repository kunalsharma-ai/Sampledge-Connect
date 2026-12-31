'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { inConnect } from '@/lib/connect-mode';
import { isConnect } from '@/lib/connect-mode';
import { useProfileViewer } from '../profile/profile-viewer';
import {
  Camera,
  Check,
  Download,
  History,
  ImageUp,
  Lock,
  Activity,
  X,
  Redo2,
  RotateCcw,
  Send,
  Save,
  Shirt,
  Shuffle,
  Smile,
  Sparkles,
  Trash2,
  Undo2,
  UserRound,
  WandSparkles,
  PersonStanding,
  PartyPopper,
  Play,
  Search,
} from 'lucide-react';
import {
  AVATAR_ANIMATIONS,
  AVATAR_BACKGROUNDS,
  AVATAR_BG_COLORS,
  AVATAR_BROWS,
  AVATAR_COLORS,
  AVATAR_EARRINGS,
  AVATAR_EXPRESSIONS,
  AVATAR_EYES,
  AVATAR_EYE_COLORS,
  AVATAR_FACE_MARKS,
  AVATAR_FACE_SHAPES,
  AVATAR_FACIAL_HAIR,
  AVATAR_FESTIVALS,
  AVATAR_FRAMES,
  AVATAR_GLASSES,
  AVATAR_HAIR,
  AVATAR_HAIR_COLORS,
  AVATAR_HEADPHONES,
  AVATAR_HEADWEAR,
  AVATAR_LIGHTING,
  AVATAR_LIP_COLORS,
  AVATAR_LOOK_PRESETS,
  AVATAR_MOUTHS,
  AVATAR_NECKWEAR,
  AVATAR_NOSES,
  AVATAR_POSE_GROUPS,
  AVATAR_POSES,
  AVATAR_SKIN_TONES,
  AVATAR_STARTERS,
  AVATAR_STICKERS,
  AVATAR_REACTION_CATEGORIES,
  AVATAR_STICKER_PACKS,
  searchAvatarStickers,
  AVATAR_TOPS,
  MAX_AVATAR_LOOKS,
  describeAvatar,
  festivalLook,
  stickerAnimation,
  upcomingFestivalPacks,
  type AvatarAnimation,
  randomAvatar,
  renderAvatarSvg,
  sameAvatar,
  type AvatarAudience,
  type AvatarPrivacy,
  type AvatarPose,
  type AvatarSpec,
  type AvatarStickerInfo,
  type AvatarStudioState,
  avatarPacksAllowed,
  featureUsable,
  AVATAR_STATUSES,
  avatar3dFrom2d,
  randomAvatar3d,
  withBody3d,
  AVATAR_STATUS_DURATIONS,
  avatarStatusInfo,
  avatarStatusSticker,
  avatarStatusUntil,
  type AvatarStatusDuration,
} from '@sampledge/contracts';
import { No3dNotice } from './no-3d';
import { SendGreetingDialog } from './send-greeting';
import { ShownPicture } from './shown-avatar';
import { useMyEntitlements } from '@/components/plans/usage';
import {
  Switch,
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useAuth } from '@/lib/auth';
import { Create3d, Editor3d } from './studio-3d';
import {
  AvatarImage,
  avatarPng,
  downloadFile,
  useAvatarApi,
  useAvatarMotion,
  useAvatarStudio,
  usePublicAvatar,
} from '@/lib/avatar';

/** Its artwork loads with it, not with the app. */
const AvatarGallery = dynamic(() => import('./gallery').then((m) => m.AvatarGallery), {
  ssr: false,
});

type Tab = 'studio' | 'gallery' | 'looks' | 'stickers' | 'status' | 'history' | 'privacy';
type Cat =
  | 'face'
  | 'hair'
  | 'eyes'
  | 'clothing'
  | 'accessories'
  | 'background'
  | 'frame'
  | 'expressions'
  | 'poses'
  | 'festival'
  | 'looks';

const CATS: { id: Cat; label: string; simple?: boolean }[] = [
  { id: 'face', label: 'Face', simple: true },
  { id: 'hair', label: 'Hair', simple: true },
  { id: 'eyes', label: 'Eyes' },
  { id: 'clothing', label: 'Clothing', simple: true },
  { id: 'accessories', label: 'Accessories' },
  { id: 'background', label: 'Background', simple: true },
  { id: 'frame', label: 'Frame & light' },
  { id: 'expressions', label: 'Expressions', simple: true },
  { id: 'poses', label: 'Poses & motion' },
  { id: 'festival', label: 'Festival mode', simple: true },
  { id: 'looks', label: 'Saved looks' },
];

/** Where the shortcuts lead in the 3D studio. */
const PART_3D: Partial<Record<Cat, string>> = {
  clothing: 'outfits',
  expressions: 'expressions',
  poses: 'moves',
  festival: 'festival',
};

const TABS: { id: Tab; label: string; icon: typeof Smile }[] = [
  { id: 'studio', label: 'Studio', icon: WandSparkles },
  { id: 'looks', label: 'Saved looks', icon: Shirt },
  { id: 'gallery', label: 'Gallery', icon: Sparkles },
  { id: 'stickers', label: 'Greetings', icon: Smile },
  { id: 'status', label: 'Status', icon: Activity },
  { id: 'history', label: 'History', icon: History },
  { id: 'privacy', label: 'Privacy', icon: Lock },
];

/** Undo/redo for the draft. */
export function useDraft() {
  const [state, setState] = React.useState<{
    past: AvatarSpec[];
    now: AvatarSpec | null;
    next: AvatarSpec[];
  }>({
    past: [],
    now: null,
    next: [],
  });
  const set = React.useCallback((s: AvatarSpec) => {
    setState((st) =>
      // Same avatar once cleaned (e.g. a space just typed at the end of the nameplate): keep the
      // typed text in the draft so the input does not snap back, but add no undo step.
      st.now && sameAvatar(st.now, s)
        ? { ...st, now: s }
        : { past: st.now ? [...st.past, st.now].slice(-50) : [], now: s, next: [] },
    );
  }, []);
  const reset = React.useCallback(
    (s: AvatarSpec | null) => setState({ past: [], now: s, next: [] }),
    [],
  );
  const undo = React.useCallback(
    () =>
      setState((st) =>
        st.past.length
          ? { past: st.past.slice(0, -1), now: st.past.at(-1)!, next: [st.now!, ...st.next] }
          : st,
      ),
    [],
  );
  const redo = React.useCallback(
    () =>
      setState((st) =>
        st.next.length
          ? { past: [...st.past, st.now!], now: st.next[0]!, next: st.next.slice(1) }
          : st,
      ),
    [],
  );
  return {
    draft: state.now,
    set,
    reset,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.next.length > 0,
  };
}

/**
 * Avatar Studio (docs/avatar-studio.md): create and edit your avatar from original vector
 * layers, keep saved looks and history, use it as your profile picture, send it as stickers,
 * and choose who sees it. The recipe is drawn on this device; the server keeps only JSON.
 */
export function AvatarStudio({
  directChat,
}: {
  /** Your chat with somebody, started when there is none yet. */
  directChat: (userId: string) => Promise<string | null>;
}) {
  const { data, error, setData } = useAvatarStudio();
  const studioOn = featureUsable(useMyEntitlements({ skipUsage: true }), 'avatar.studio');
  const api = useAvatarApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const mood = usePublicAvatar(session?.user.userId ?? null);
  const d = useDraft();
  const [tab, setTab] = React.useState<Tab>('studio');
  const [cat, setCat] = React.useState<Cat>('face');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [part, setPart] = React.useState('people');
  const t = useT();
  // null = not known yet. Devices without 3D keep the drawn studio.
  const [with3d, setWith3d] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    import('@/lib/avatar3d/snapshot')
      .then((m) => setWith3d(m.can3d()))
      .catch(() => setWith3d(false));
  }, []);
  const no3d = React.useCallback(() => setWith3d(false), []);

  // Load the saved avatar into the editor once, and again when another device changes it while
  // there are no unsaved edits here.
  const saved = data?.avatar ?? null;
  const dirty = !!d.draft && !sameAvatar(d.draft, saved);
  const keepDrawn = React.useRef(false);
  const dirtyRef = React.useRef(dirty);
  dirtyRef.current = dirty;
  React.useEffect(() => {
    if (saved && !dirtyRef.current) d.reset(saved);
    // A drawn avatar is offered in 3D straight away. Nothing changes until it is saved.
    if (saved && !saved.body3d && with3d && !keepDrawn.current && !dirtyRef.current)
      d.set(withBody3d(saved, avatar3dFrom2d(saved)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved && JSON.stringify(saved), with3d]);

  // Keyboard: Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z or Ctrl+Y redo.
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.closest('input,textarea')) return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) d.redo();
        else d.undo();
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        d.redo();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [d]);

  const run = async (label: string, fn: () => Promise<AvatarStudioState>, done?: string) => {
    setBusy(label);
    try {
      const s = await fn();
      setData(s);
      if (done) toast({ title: done, tone: 'success' });
      return s;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!d.draft) return;
    const s = await run('save', () => api.save(d.draft!), 'Avatar saved');
    if (s?.usedAsPhoto && s.privacy.syncPhoto) await run('photo', () => api.useAsPhoto(d.draft!));
    setCreating(false);
  };

  const privacy = data?.privacy;
  const simple = !!privacy?.simpleMode;
  const shown = d.draft ?? saved;
  const in3d = !!d.draft?.body3d && with3d === true;
  const offered = in3d && !!saved && !saved.body3d;

  if (error && !data)
    return (
      <StateView
        state="error"
        title={inConnect('3D Avatar Studio didn’t load')}
        description={error}
      />
    );

  return (
    <main className="min-h-0 flex-1 overflow-y-auto" data-testid="avatar-studio">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
        {!studioOn ? (
          <p
            role="status"
            data-testid="avatar-studio-off"
            className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-small text-text"
          >
            {inConnect('3D Avatar Studio')} is switched off in this workspace, so changes can’t be
            saved. You can still change your privacy, download your avatar or delete it (Privacy
            tab).
          </p>
        ) : null}
        <Hero
          small={tab === 'studio' && (in3d || (!saved && !d.draft))}
          with3d={with3d === true}
          spec={shown}
          moodExpression={mood?.moodExpression ?? null}
          usedAsPhoto={!!data?.usedAsPhoto}
          busy={busy}
          onEdit={(c) => {
            setTab('studio');
            setCat(c);
            setPart(PART_3D[c] ?? 'people');
          }}
          onUseAsPhoto={
            shown
              ? () =>
                  run(
                    'photo',
                    () => api.useAsPhoto(saved && !dirty ? saved : shown),
                    'Your avatar is now your profile picture',
                  )
              : undefined
          }
          onDownload={
            shown
              ? async () =>
                  downloadFile(
                    'my-sampconnect-avatar.png',
                    await avatarPng(shown, 1024, { nameplate: true }),
                  )
              : undefined
          }
        />
        {data && tab === 'studio' && with3d === false ? (
          <No3dNotice mine={!!shown?.body3d} onBack={() => setWith3d(true)} />
        ) : null}
        {!data ? (
          <div className="h-96 animate-pulse rounded-2xl bg-surface-raised" aria-busy="true" />
        ) : !saved && !d.draft && !creating ? (
          <CreateView
            in3d={with3d !== false}
            onPick={(s) => {
              d.reset(null);
              d.set(s);
              setCreating(true);
              setTab('studio');
              setCat('face');
              setPart('people');
            }}
          />
        ) : (
          <>
            <nav
              className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 scroll-fade-x"
              aria-label={inConnect('3D Avatar Studio')}
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-current={tab === t.id ? 'page' : undefined}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-label font-semibold transition-colors',
                    tab === t.id
                      ? 'bg-accent text-accent-fg shadow-sm'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  <t.icon className="size-4" aria-hidden />
                  {t.label}
                </button>
              ))}
            </nav>
            {tab === 'studio' && offered ? (
              <div
                role="status"
                data-testid="avatar-upgrade"
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3"
              >
                <Sparkles className="size-5 shrink-0 text-accent" aria-hidden />
                <p className="min-w-0 flex-1 basis-60 text-small">
                  <span className="font-semibold">{t('Meet your avatar in 3D.')}</span>{' '}
                  {t(
                    'We kept your skin, hair, clothes and glasses. Save to use it everywhere, or keep the drawn one.',
                  )}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    keepDrawn.current = true;
                    d.reset(saved);
                  }}
                >
                  {t('Keep the drawn one')}
                </Button>
              </div>
            ) : null}
            {tab === 'studio' && d.draft && !d.draft.body3d && with3d ? (
              <Button
                variant="secondary"
                className="self-start"
                onClick={() => d.set(withBody3d(d.draft!, avatar3dFrom2d(d.draft!)))}
              >
                <Sparkles aria-hidden /> {t('Turn my avatar into 3D')}
              </Button>
            ) : null}
            {tab === 'studio' && d.draft && in3d ? (
              <Editor3d
                spec={d.draft}
                onChange={d.set}
                tab={part}
                setTab={setPart}
                moving={privacy?.animate !== false}
                onFail={no3d}
                actions={
                  <Actions3d
                    d={d}
                    dirty={dirty || !saved}
                    busy={busy}
                    onSave={save}
                    onDiscard={() => {
                      if (saved && !saved.body3d) keepDrawn.current = true;
                      d.reset(saved);
                      if (!saved) setCreating(false);
                    }}
                    looks={data.looks.length}
                    onSaveLook={(name) =>
                      run('look', () => api.addLook(name, d.draft!), `Saved “${name}”`)
                    }
                  />
                }
              />
            ) : null}
            {tab === 'studio' && d.draft && !d.draft.body3d && with3d !== null ? (
              <Editor
                d={d}
                cat={cat}
                setCat={setCat}
                simple={simple}
                dirty={dirty || !saved}
                busy={busy}
                onSave={save}
                onDiscard={() => {
                  d.reset(saved);
                  if (!saved) setCreating(false);
                }}
                looks={data.looks.length}
                onSaveLook={(name) =>
                  run('look', () => api.addLook(name, d.draft!), `Saved “${name}”`)
                }
                lookPanel={<LooksPanel data={data} run={run} onEdit={(s) => d.set(s)} compact />}
              />
            ) : null}
            {tab === 'looks' ? (
              <LooksPanel data={data} run={run} onEdit={(s) => (d.set(s), setTab('studio'))} />
            ) : null}
            {tab === 'gallery' ? (
              <div className="rounded-3xl border border-border bg-surface pt-4">
                <AvatarGallery />
              </div>
            ) : null}
            {tab === 'stickers' && saved ? (
              <StickersPanel spec={saved} directChat={directChat} />
            ) : null}
            {tab === 'stickers' && !saved ? (
              <Empty icon={Smile} title={t('Save your avatar first')}>
                {t('Your greetings are drawn with your saved avatar.')}
                <Button
                  className="mx-auto mt-4 flex"
                  loading={busy === 'save'}
                  disabled={!d.draft || !studioOn}
                  onClick={() => void save()}
                >
                  {t('Save my avatar')}
                </Button>
              </Empty>
            ) : null}
            {tab === 'status' ? <StatusPanel data={data} run={run} /> : null}
            {tab === 'history' ? <HistoryPanel data={data} run={run} /> : null}
            {tab === 'privacy' && privacy ? <PrivacyPanel data={data} run={run} /> : null}
          </>
        )}
      </div>
    </main>
  );
}

/** Undo, surprise, discard and save, under the live 3D avatar. */
export function Actions3d({
  d,
  dirty,
  busy,
  onSave,
  onDiscard,
  looks,
  onSaveLook,
}: {
  d: ReturnType<typeof useDraft>;
  dirty: boolean;
  busy: string | null;
  onSave: () => void;
  onDiscard: () => void;
  looks: number;
  onSaveLook: (name: string) => void;
}) {
  const t = useT();
  const [lookOpen, setLookOpen] = React.useState(false);
  const { openShare, available } = useProfileViewer();
  const s = d.draft!;
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Undo')}
        title={t('Undo')}
        disabled={!d.canUndo}
        onClick={d.undo}
      >
        <Undo2 aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Redo')}
        title={t('Redo')}
        disabled={!d.canRedo}
        onClick={d.redo}
      >
        <Redo2 aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Surprise me')}
        title={t('Surprise me')}
        onClick={() => d.set(withBody3d(s, randomAvatar3d()))}
      >
        <Shuffle aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Discard changes')}
        title={t('Discard changes')}
        disabled={!dirty}
        onClick={onDiscard}
      >
        <RotateCcw aria-hidden />
      </Button>
      <span className="flex-1" />
      {available ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            openShare({ parts: { kind: '3d', spec: s }, name: s.nameplate || 'My 3D avatar' })
          }
          data-testid="avatar-share"
        >
          <Send aria-hidden /> <span className="hidden sm:inline">{t('Share')}</span>
          <span className="sr-only sm:hidden">{t('Share')}</span>
        </Button>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        disabled={looks >= MAX_AVATAR_LOOKS}
        onClick={() => setLookOpen(true)}
        aria-label={t('Save as a look')}
        title={t('Save as a look')}
      >
        <Shirt aria-hidden /> <span className="hidden sm:inline">{t('Save as a look')}</span>
      </Button>
      <Button
        size="sm"
        onClick={onSave}
        disabled={!dirty}
        loading={busy === 'save'}
        data-testid="avatar-save"
      >
        <Save aria-hidden /> {t('Save')}
      </Button>
      <SaveLookDialog open={lookOpen} onOpenChange={setLookOpen} onSave={onSaveLook} />
    </div>
  );
}

// ─── hero ─────────────────────────────────────────────────────────────────────

function Hero({
  small,
  with3d,
  spec,
  moodExpression,
  usedAsPhoto,
  busy,
  onEdit,
  onUseAsPhoto,
  onDownload,
}: {
  /** One slim line: the live avatar below is the hero. */
  small: boolean;
  with3d: boolean;
  spec: AvatarSpec | null;
  moodExpression: AvatarSpec['expression'] | null;
  usedAsPhoto: boolean;
  busy: string | null;
  onEdit: (c: Cat) => void;
  onUseAsPhoto?: () => void;
  onDownload?: () => void;
}) {
  const motion = useAvatarMotion();
  const festival = upcomingFestivalPacks()[0] ?? null;
  const t = useT();
  const { openCharacter } = useProfileViewer();
  const make2d = (
    <HeroButton onClick={openCharacter} icon={PersonStanding}>
      {t('2D character')}
    </HeroButton>
  );
  const slim = (
    <header
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-white shadow-md sm:px-5',
        !small && 'sm:hidden',
      )}
      style={{ background: 'linear-gradient(120deg,#0B4F40 0%,#1F8A70 45%,#5B4FD9 100%)' }}
    >
      <div className="min-w-0 flex-1 basis-56">
        <h1 className="text-title font-black leading-tight">{inConnect(t('3D Avatar Studio'))}</h1>
        <p className="text-small text-white/85">{t('Your Identity. Your Avatar. Your World.')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onUseAsPhoto ? (
          <HeroButton onClick={onUseAsPhoto} icon={Camera} busy={busy === 'photo'} solid>
            {t('Use as profile picture')}
          </HeroButton>
        ) : null}
        {onDownload ? (
          <HeroButton onClick={onDownload} icon={Download}>
            {t('Download')}
          </HeroButton>
        ) : null}
        {make2d}
      </div>
    </header>
  );
  if (small) return slim;
  // On a phone the big card would push the open tab off the screen.
  return (
    <>
      {slim}
      <section
        className="relative hidden overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:block sm:p-7"
        style={{ background: 'linear-gradient(135deg,#0B4F40 0%,#1F8A70 45%,#5B4FD9 100%)' }}
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-white/10 blur-2xl"
          aria-hidden
        />
        <div className="relative flex flex-col items-center gap-6 sm:flex-row">
          <div className="shrink-0 rounded-[2rem] bg-white/15 p-2 shadow-xl ring-1 ring-white/25 backdrop-blur">
            {spec?.body3d && with3d ? (
              <span role="img" aria-label={describeAvatar(spec)} className="block w-[220px]">
                <ShownPicture
                  parts={{ kind: '3d', spec }}
                  auto={motion}
                  className="rounded-[1.6rem]"
                />
              </span>
            ) : spec ? (
              <AvatarImage
                spec={spec}
                size={220}
                nameplate
                animate={motion ? 'idle' : 'none'}
                idPrefix="hero"
                alt={describeAvatar(spec)}
                className="rounded-[1.6rem]"
              />
            ) : (
              <div className="flex size-[220px] items-center justify-center rounded-[1.6rem] bg-white/10">
                <UserRound className="size-20 opacity-70" aria-hidden />
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-3 text-center sm:items-start sm:text-left">
            <span className="rounded-full bg-white/15 px-3 py-1 text-meta font-semibold uppercase tracking-wider">
              {inConnect(t('3D Avatar Studio'))}
            </span>
            <h1 className="text-display font-black leading-tight">
              Your Identity. Your Avatar. Your World.
            </h1>
            <p className="max-w-xl text-body text-white/85">
              Design an avatar that is unmistakably you, wear it across {inConnect('SampConnect')},
              and send it as stickers in any chat.
            </p>
            <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
              {usedAsPhoto ? (
                <Chip>
                  <Check className="size-3.5" aria-hidden /> Your profile picture
                </Chip>
              ) : null}
              {moodExpression ? (
                <Chip>
                  <Sparkles className="size-3.5" aria-hidden /> Mood avatar on
                </Chip>
              ) : null}
            </div>
            {spec ? (
              <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
                <HeroButton onClick={() => onEdit('face')} icon={WandSparkles}>
                  Edit avatar
                </HeroButton>
                <HeroButton onClick={() => onEdit('clothing')} icon={Shirt}>
                  Change outfit
                </HeroButton>
                <HeroButton onClick={() => onEdit('expressions')} icon={Smile}>
                  Expressions
                </HeroButton>
                <HeroButton onClick={() => onEdit('poses')} icon={Sparkles}>
                  Poses & motion
                </HeroButton>
                {festival ? (
                  <HeroButton onClick={() => onEdit('festival')} icon={PartyPopper}>
                    {festival.emoji} {festival.name} look
                  </HeroButton>
                ) : null}
                {onUseAsPhoto ? (
                  <HeroButton onClick={onUseAsPhoto} icon={Camera} busy={busy === 'photo'} solid>
                    Use as profile picture
                  </HeroButton>
                ) : null}
                {onDownload ? (
                  <HeroButton onClick={onDownload} icon={Download}>
                    Download
                  </HeroButton>
                ) : null}
                {make2d}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-meta font-semibold">
      {children}
    </span>
  );
}

function HeroButton({
  children,
  icon: Icon,
  onClick,
  busy,
  solid,
}: {
  children: React.ReactNode;
  icon: typeof Smile;
  onClick: () => void;
  busy?: boolean;
  solid?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        'inline-flex h-9 items-center gap-2 rounded-full px-4 text-label font-semibold transition hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 disabled:opacity-60',
        solid
          ? 'bg-white text-[#0B4F40] shadow-md'
          : 'bg-white/15 ring-1 ring-white/30 hover:bg-white/25',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {busy ? 'Working…' : children}
    </button>
  );
}

// ─── create ───────────────────────────────────────────────────────────────────

function CreateView({ onPick, in3d }: { onPick: (s: AvatarSpec) => void; in3d: boolean }) {
  const t = useT();
  const [drawn, setDrawn] = React.useState(false);
  if (in3d && !drawn)
    return (
      <>
        <Create3d onPick={onPick} />
        <button
          type="button"
          onClick={() => setDrawn(true)}
          className="self-center text-small font-semibold text-text-muted underline hover:text-text"
        >
          {t('Prefer a drawn avatar?')}
        </button>
      </>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-title font-bold">Create my avatar</h2>
        <p className="mt-1 text-small text-text-muted">
          Pick a starting point. You can change every detail next.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {AVATAR_STARTERS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onPick(s.spec)}
              aria-label={`Start from avatar ${i + 1}: ${describeAvatar(s.spec)}`}
              className="overflow-hidden rounded-2xl border border-border bg-surface-raised transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <AvatarImage spec={s.spec} size={180} alt="" className="h-auto w-full" />
            </button>
          ))}
        </div>
        <Button variant="secondary" className="mt-4" onClick={() => onPick(randomAvatar())}>
          <Shuffle aria-hidden /> Surprise me
        </Button>
      </section>
      {/* SampConnect in a panel makes avatars by hand only: no photo is ever sent away. */}
      {isConnect() ? null : (
        <section className="flex flex-col gap-3 rounded-2xl border border-dashed border-border-strong bg-surface p-5">
          <div className="flex size-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <ImageUp className="size-5" aria-hidden />
          </div>
          <h2 className="text-title font-bold">Upload a photo and create my avatar</h2>
          <p className="text-small text-text-muted">
            Photo-to-avatar needs an image AI service, which your workspace owner can add in
            Settings → Integrations. It isn’t set up yet, so for now please build your avatar by
            hand: it takes about a minute.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-small text-text-muted">
            <li>Only photos of yourself, with your clear consent each time.</li>
            <li>
              Your photo is deleted after the avatar is made, and you can delete every version.
            </li>
            <li>Never used to imitate anyone else.</li>
          </ul>
          <Button variant="outline" disabled className="mt-auto">
            <Lock aria-hidden /> Not available yet
          </Button>
        </section>
      )}
    </div>
  );
}

// ─── editor ───────────────────────────────────────────────────────────────────

function Editor({
  d,
  cat,
  setCat,
  simple,
  dirty,
  busy,
  onSave,
  onDiscard,
  looks,
  onSaveLook,
  lookPanel,
}: {
  d: ReturnType<typeof useDraft>;
  cat: Cat;
  setCat: (c: Cat) => void;
  simple: boolean;
  dirty: boolean;
  busy: string | null;
  onSave: () => void;
  onDiscard: () => void;
  looks: number;
  onSaveLook: (name: string) => void;
  lookPanel: React.ReactNode;
}) {
  const s = d.draft!;
  const set = (patch: Partial<AvatarSpec>) => d.set({ ...s, ...patch });
  const [lookOpen, setLookOpen] = React.useState(false);
  const motion = useAvatarMotion();
  // Motion is a preview only: stickers and cards pick their own; nothing about it is saved.
  const [anim, setAnim] = React.useState<AvatarAnimation>('idle');
  const previewAnim: AvatarAnimation = !motion || simple ? 'none' : cat === 'poses' ? anim : 'idle';
  const cats = simple ? CATS.filter((c) => c.simple) : CATS;
  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <aside className="flex flex-col gap-3 self-start rounded-2xl border border-border bg-surface p-4 lg:sticky lg:top-4">
        <div className="overflow-hidden rounded-2xl bg-surface-raised" aria-live="polite">
          <AvatarImage
            spec={s}
            size={330}
            nameplate
            animate={previewAnim}
            idPrefix="editor"
            alt={describeAvatar(s)}
            className="h-auto w-full transition-opacity motion-reduce:transition-none"
          />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            disabled={!d.canUndo}
            onClick={d.undo}
          >
            <Undo2 aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            disabled={!d.canRedo}
            onClick={d.redo}
          >
            <Redo2 aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => d.set({ ...randomAvatar(), nameplate: s.nameplate })}
          >
            <Shuffle aria-hidden /> Surprise me
          </Button>
          <Button variant="ghost" size="sm" disabled={!dirty} onClick={onDiscard}>
            <RotateCcw aria-hidden /> Discard
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={onSave} disabled={!dirty} loading={busy === 'save'}>
            <Save aria-hidden /> Save avatar
          </Button>
          <Button
            variant="secondary"
            onClick={() => setLookOpen(true)}
            disabled={looks >= MAX_AVATAR_LOOKS}
          >
            <Shirt aria-hidden /> Save as a look
          </Button>
        </div>
        {dirty ? (
          <p className="text-center text-meta text-text-muted">You have unsaved changes.</p>
        ) : null}
      </aside>
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="What to change">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={cat === c.id}
              onClick={() => setCat(c.id)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-label font-semibold transition-colors',
                cat === c.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div
          className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 sm:p-5"
          role="tabpanel"
        >
          {cat === 'face' ? (
            <>
              <Options
                label="Face shape"
                options={AVATAR_FACE_SHAPES}
                value={s.face}
                make={(v) => ({ ...s, face: v })}
                onPick={(face) => set({ face })}
                zoom
                simple={simple}
              />
              <Colors
                label="Skin tone"
                colors={AVATAR_SKIN_TONES}
                value={s.skin}
                onPick={(skin) => set({ skin })}
                custom
              />
              {!simple ? (
                <>
                  <Chips
                    label="Face details"
                    options={AVATAR_FACE_MARKS}
                    value={s.mark}
                    onPick={(mark) => set({ mark })}
                  />
                  <div className="flex flex-wrap gap-4">
                    <Toggle
                      label="Freckles"
                      checked={s.freckles}
                      onChange={(freckles) => set({ freckles })}
                    />
                    <Toggle
                      label="Rosy cheeks"
                      checked={s.blush}
                      onChange={(blush) => set({ blush })}
                    />
                  </div>
                </>
              ) : null}
            </>
          ) : null}
          {cat === 'hair' ? (
            <>
              <Options
                label="Hairstyle"
                options={AVATAR_HAIR}
                value={s.hair}
                make={(v) => ({
                  ...s,
                  hair: v,
                  headwear: s.headwear === 'hijab' ? 'none' : s.headwear,
                })}
                onPick={(hair) =>
                  set({ hair, ...(s.headwear === 'hijab' ? { headwear: 'none' as const } : {}) })
                }
                zoom
                simple={simple}
              />
              <Colors
                label="Hair colour"
                colors={AVATAR_HAIR_COLORS}
                value={s.hairColor}
                onPick={(hairColor) => set({ hairColor })}
                custom
              />
              {!simple ? (
                <Colors
                  label="Highlights"
                  colors={AVATAR_HAIR_COLORS}
                  value={s.highlight}
                  onPick={(highlight) => set({ highlight })}
                  allowNone
                  custom
                />
              ) : null}
              <Options
                label="Facial hair"
                options={AVATAR_FACIAL_HAIR}
                value={s.facialHair}
                make={(v) => ({ ...s, facialHair: v })}
                onPick={(facialHair) => set({ facialHair })}
                zoom
                simple={simple}
              />
            </>
          ) : null}
          {cat === 'eyes' ? (
            <>
              <Options
                label="Eye shape"
                options={AVATAR_EYES}
                value={s.eyes}
                make={(v) => ({ ...s, eyes: v })}
                onPick={(eyes) => set({ eyes })}
                zoom="eyes"
              />
              <Colors
                label="Eye colour"
                colors={AVATAR_EYE_COLORS}
                value={s.eyeColor}
                onPick={(eyeColor) => set({ eyeColor })}
                custom
              />
              <Toggle label="Lashes" checked={s.lashes} onChange={(lashes) => set({ lashes })} />
              <Options
                label="Eyebrows"
                options={AVATAR_BROWS}
                value={s.brows}
                make={(v) => ({ ...s, brows: v })}
                onPick={(brows) => set({ brows })}
                zoom="eyes"
              />
              <Options
                label="Nose"
                options={AVATAR_NOSES}
                value={s.nose}
                make={(v) => ({ ...s, nose: v })}
                onPick={(nose) => set({ nose })}
                zoom
              />
              <Options
                label="Lips"
                options={AVATAR_MOUTHS}
                value={s.mouth}
                make={(v) => ({ ...s, mouth: v, expression: 'neutral' })}
                onPick={(mouth) => set({ mouth })}
                zoom
              />
              <Colors
                label="Lip colour"
                colors={AVATAR_LIP_COLORS}
                value={s.lipColor}
                onPick={(lipColor) => set({ lipColor })}
                custom
              />
            </>
          ) : null}
          {cat === 'clothing' ? (
            <>
              <Options
                label="Outfit"
                options={AVATAR_TOPS}
                value={s.top}
                make={(v) => ({ ...s, top: v })}
                onPick={(top) => set({ top })}
                simple={simple}
              />
              <Colors
                label="Main colour"
                colors={AVATAR_COLORS}
                value={s.topColor}
                onPick={(topColor) => set({ topColor })}
                custom
              />
              <Colors
                label="Second colour"
                colors={AVATAR_COLORS}
                value={s.topAccent}
                onPick={(topAccent) => set({ topAccent })}
                custom
              />
            </>
          ) : null}
          {cat === 'accessories' ? (
            <>
              <Options
                label="Glasses"
                options={AVATAR_GLASSES}
                value={s.glasses}
                make={(v) => ({ ...s, glasses: v })}
                onPick={(glasses) => set({ glasses })}
                zoom="eyes"
              />
              {s.glasses !== 'none' ? (
                <Colors
                  label="Frame colour"
                  colors={AVATAR_COLORS}
                  value={s.glassesColor}
                  onPick={(glassesColor) => set({ glassesColor })}
                  custom
                />
              ) : null}
              <Options
                label="Hats and head wear"
                options={AVATAR_HEADWEAR}
                value={s.headwear}
                make={(v) => ({ ...s, headwear: v })}
                onPick={(headwear) => set({ headwear })}
                zoom
              />
              {s.headwear !== 'none' ? (
                <Colors
                  label="Head wear colour"
                  colors={AVATAR_COLORS}
                  value={s.headwearColor}
                  onPick={(headwearColor) => set({ headwearColor })}
                  custom
                />
              ) : null}
              <Chips
                label="Earrings"
                options={AVATAR_EARRINGS}
                value={s.earrings}
                onPick={(earrings) => set({ earrings })}
              />
              <Options
                label="Neck"
                options={AVATAR_NECKWEAR}
                value={s.neckwear}
                make={(v) => ({ ...s, neckwear: v })}
                onPick={(neckwear) => set({ neckwear })}
              />
              {s.neckwear !== 'none' ? (
                <Colors
                  label="Neck colour"
                  colors={AVATAR_COLORS}
                  value={s.neckColor}
                  onPick={(neckColor) => set({ neckColor })}
                  custom
                />
              ) : null}
              <Chips
                label="Headphones"
                options={AVATAR_HEADPHONES}
                value={s.headphones}
                onPick={(headphones) => set({ headphones })}
              />
              <div className="flex flex-wrap gap-4">
                <Toggle
                  label="Watch (shows in poses)"
                  checked={s.watch}
                  onChange={(watch) => set({ watch })}
                />
                <Toggle label="Bag strap" checked={s.bag} onChange={(bag) => set({ bag })} />
              </div>
            </>
          ) : null}
          {cat === 'background' ? (
            <>
              <Options
                label="Background"
                options={AVATAR_BACKGROUNDS}
                value={s.background}
                make={(v) => ({ ...s, background: v })}
                onPick={(background) => set({ background })}
                simple={simple}
              />
              <div>
                <h3 className="mb-2 text-label font-semibold">Colours</h3>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_BG_COLORS.map(([a, b]) => (
                    <button
                      key={a + b}
                      type="button"
                      aria-label={`Background colours ${a} and ${b}`}
                      aria-pressed={s.bg1 === a && s.bg2 === b}
                      onClick={() => set({ bg1: a, bg2: b })}
                      className={cn(
                        'size-9 rounded-full ring-offset-2 ring-offset-surface',
                        s.bg1 === a && s.bg2 === b && 'ring-2 ring-accent',
                      )}
                      style={{ background: `linear-gradient(135deg,${a},${b})` }}
                    />
                  ))}
                  <ColorInput
                    label="Custom first colour"
                    value={s.bg1}
                    onChange={(bg1) => set({ bg1 })}
                  />
                  <ColorInput
                    label="Custom second colour"
                    value={s.bg2}
                    onChange={(bg2) => set({ bg2 })}
                  />
                </div>
              </div>
            </>
          ) : null}
          {cat === 'frame' ? (
            <>
              <Options
                label="Profile frame"
                options={AVATAR_FRAMES}
                value={s.frame}
                make={(v) => ({ ...s, frame: v })}
                onPick={(frame) => set({ frame })}
              />
              {s.frame !== 'none' ? (
                <Colors
                  label="Frame colour"
                  colors={AVATAR_COLORS}
                  value={s.frameColor}
                  onPick={(frameColor) => set({ frameColor })}
                  custom
                />
              ) : null}
              <Chips
                label="Lighting"
                options={AVATAR_LIGHTING}
                value={s.lighting}
                onPick={(lighting) => set({ lighting })}
              />
              <label className="flex max-w-sm flex-col gap-1.5">
                <span className="text-label font-semibold">Nameplate</span>
                <Input
                  value={s.nameplate ?? ''}
                  maxLength={24}
                  placeholder="A name or a few words"
                  onChange={(e) => set({ nameplate: e.target.value || null })}
                />
                <span className="text-meta text-text-muted">
                  Shows on avatar cards and downloads, not on the round profile picture.
                </span>
              </label>
            </>
          ) : null}
          {cat === 'expressions' ? (
            <Options
              label="Expression"
              options={AVATAR_EXPRESSIONS}
              value={s.expression}
              make={(v) => ({ ...s, expression: v })}
              onPick={(expression) => set({ expression })}
              zoom
              simple={simple}
            />
          ) : null}
          {cat === 'poses' ? (
            <>
              <PosePicker
                value={s.pose}
                make={(pose) => ({ ...s, pose })}
                onPick={(pose) => set({ pose })}
              />
              <div>
                <h3 className="mb-2 text-label font-semibold">Motion preview</h3>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="radiogroup"
                  aria-label="Motion preview"
                >
                  {AVATAR_ANIMATIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={anim === a.id}
                      onClick={() => setAnim(a.id)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-small font-medium',
                        anim === a.id
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border bg-surface-raised hover:border-accent',
                      )}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-meta text-text-muted">
                  {motion
                    ? 'Your stickers move like this in chats, comments and status replies. Motion stops when your device asks for reduced motion.'
                    : 'Animations are off in Privacy → Studio, so your avatar stays still.'}
                </p>
              </div>
            </>
          ) : null}
          {cat === 'festival' ? (
            <FestivalPanel s={s} onPick={(spec) => d.set(spec)} simple={simple} />
          ) : null}
          {cat === 'looks' ? lookPanel : null}
        </div>
      </section>
      <SaveLookDialog open={lookOpen} onOpenChange={setLookOpen} onSave={onSaveLook} />
    </div>
  );
}

/**
 * Poses tab: large cards on your own avatar, grouped (Everyday / Say hello / Cheer), with a
 * hint, a check on the chosen pose and a gentle lift on hover. Theme colours only, so it
 * follows light, dark and every palette; motion stops when the device asks for less.
 */
function PosePicker({
  value,
  make,
  onPick,
}: {
  value: AvatarPose;
  make: (v: AvatarPose) => AvatarSpec;
  onPick: (v: AvatarPose) => void;
}) {
  const current = AVATAR_POSES.find((p) => p.id === value);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-title font-semibold">Pose</h3>
          <p className="text-meta text-text-muted">
            Pick a gesture for your avatar card, downloads and stickers.
          </p>
        </div>
        {current ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-meta font-semibold text-text">
            <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
            {current.name}
          </span>
        ) : null}
      </div>
      {AVATAR_POSE_GROUPS.map((g) => (
        <section key={g.id} aria-labelledby={`pose-group-${g.id}`}>
          <h4
            id={`pose-group-${g.id}`}
            className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-muted"
          >
            {g.name}
          </h4>
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
            role="radiogroup"
            aria-labelledby={`pose-group-${g.id}`}
          >
            {g.poses.map((p) => {
              const on = value === p.id;
              const name = AVATAR_POSES.find((o) => o.id === p.id)?.name ?? p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${name}: ${p.hint}`}
                  onClick={() => onPick(p.id)}
                  className={cn(
                    'group relative flex flex-col overflow-hidden rounded-2xl border bg-surface-raised text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none',
                    on
                      ? 'border-accent shadow-lg shadow-accent/20 ring-2 ring-accent/40'
                      : 'border-border hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md motion-reduce:hover:translate-y-0',
                  )}
                >
                  <span className="block overflow-hidden bg-gradient-to-br from-accent/10 to-accent-2/10">
                    <span className="block transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                      <Thumb spec={make(p.id)} />
                    </span>
                  </span>
                  <span
                    className={cn(
                      'flex flex-col gap-0.5 px-3 py-2',
                      on ? 'bg-accent-soft' : undefined,
                    )}
                  >
                    <span className="text-label font-semibold text-text">{name}</span>
                    <span className="line-clamp-1 text-meta text-text-muted">{p.hint}</span>
                  </span>
                  {on ? (
                    <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-accent text-accent-fg shadow-md">
                      <Check className="h-4 w-4" aria-hidden />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** A grid of options, each previewed on your own avatar. */
function Options<T extends string>({
  label,
  options,
  value,
  make,
  onPick,
  zoom,
  simple,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  make: (v: T) => AvatarSpec;
  onPick: (v: T) => void;
  zoom?: boolean | 'eyes';
  simple?: boolean;
}) {
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div
        className={cn(
          'grid gap-2',
          simple ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3 sm:grid-cols-5 xl:grid-cols-6',
        )}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onPick(o.id)}
            className={cn(
              'group flex flex-col items-center gap-1 rounded-xl border bg-surface-raised p-1.5 text-meta font-medium transition motion-reduce:transition-none',
              value === o.id
                ? 'border-accent ring-2 ring-accent/40'
                : 'border-border hover:border-border-strong',
            )}
          >
            <span className="block w-full overflow-hidden rounded-lg">
              <Thumb spec={make(o.id)} zoom={zoom} />
            </span>
            <span className="line-clamp-1">{o.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const Thumb = React.memo(function Thumb({
  spec,
  zoom,
}: {
  spec: AvatarSpec;
  zoom?: boolean | 'eyes';
}) {
  const src = React.useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderAvatarSvg(spec))}`,
    [spec],
  );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      className="aspect-square h-auto w-full"
      style={
        zoom
          ? {
              transform:
                zoom === 'eyes' ? 'scale(2.1) translateY(4%)' : 'scale(1.55) translateY(6%)',
              transformOrigin: '50% 40%',
            }
          : undefined
      }
    />
  );
});

function Chips<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onPick(o.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-small',
              value === o.id
                ? 'border-accent bg-accent/10 font-semibold text-accent'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Colors({
  label,
  colors,
  value,
  onPick,
  custom,
  allowNone,
}: {
  label: string;
  colors: readonly string[];
  value: string | null;
  onPick: (c: string) => void;
  custom?: boolean;
  allowNone?: boolean;
}) {
  const pick = onPick as (c: string | null) => void;
  return (
    <div>
      <h3 className="mb-2 text-label font-semibold">{label}</h3>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label}>
        {allowNone ? (
          <button
            type="button"
            role="radio"
            aria-checked={value === null}
            onClick={() => pick(null)}
            className={cn(
              'h-9 rounded-full border px-3 text-small',
              value === null
                ? 'border-accent font-semibold text-accent'
                : 'border-border text-text-muted',
            )}
          >
            None
          </button>
        ) : null}
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value?.toLowerCase() === c.toLowerCase()}
            aria-label={c}
            onClick={() => onPick(c)}
            className={cn(
              'size-9 rounded-full border border-black/10 ring-offset-2 ring-offset-surface',
              value?.toLowerCase() === c.toLowerCase() && 'ring-2 ring-accent',
            )}
            style={{ background: c }}
          />
        ))}
        {custom ? (
          <ColorInput
            label={`Custom ${label.toLowerCase()}`}
            value={value ?? '#888888'}
            onChange={onPick}
          />
        ) : null}
      </div>
    </div>
  );
}

function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <label
      className="relative size-9 cursor-pointer overflow-hidden rounded-full border border-dashed border-border-strong"
      title={label}
    >
      <span className="sr-only">{label}</span>
      <span
        className="absolute inset-0"
        style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}
        aria-hidden
      />
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <Switch checked={checked} label={label} onChange={() => onChange(!checked)} />
      <span className="flex flex-col">
        <span className="text-small font-medium">{label}</span>
        {hint ? <span className="text-meta text-text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

function SaveLookDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (n: string) => void;
}) {
  const [name, setName] = React.useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Save as a look" description="Keep this outfit to switch back any time.">
        <div className="flex flex-wrap gap-1.5">
          {AVATAR_LOOK_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setName(p)}
              className={cn(
                'rounded-full border px-3 py-1 text-small',
                name === p ? 'border-accent text-accent' : 'border-border text-text-muted',
              )}
            >
              {p}
            </button>
          ))}
        </div>
        <Input
          className="mt-3"
          value={name}
          maxLength={30}
          placeholder="Name this look"
          onChange={(e) => setName(e.target.value)}
          aria-label="Look name"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim()}
            onClick={() => {
              onSave(name.trim());
              setName('');
              onOpenChange(false);
            }}
          >
            Save look
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── looks, stickers, history, privacy ───────────────────────────────────────

type Run = (
  label: string,
  fn: () => Promise<AvatarStudioState>,
  done?: string,
) => Promise<AvatarStudioState | null>;

function LooksPanel({
  data,
  run,
  onEdit,
  compact,
}: {
  data: AvatarStudioState;
  run: Run;
  onEdit: (s: AvatarSpec) => void;
  compact?: boolean;
}) {
  const api = useAvatarApi();
  if (!data.looks.length)
    return (
      <Empty icon={Shirt} title="No saved looks yet">
        Dress your avatar for work, gaming, a party or a festival, then press <b>Save as a look</b>{' '}
        to switch with one tap.
      </Empty>
    );
  return (
    <section className={cn(!compact && 'rounded-2xl border border-border bg-surface p-4 sm:p-5')}>
      {!compact ? (
        <h2 className="mb-3 text-title font-bold">
          Saved looks{' '}
          <span className="text-text-muted">
            ({data.looks.length}/{MAX_AVATAR_LOOKS})
          </span>
        </h2>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {data.looks.map((l) => {
          const wearing = sameAvatar(l.spec, data.avatar);
          return (
            <article
              key={l.id}
              className="flex flex-col gap-2 rounded-2xl border border-border bg-surface-raised p-2"
            >
              <AvatarImage
                spec={l.spec}
                size={200}
                alt={`${l.name}: ${describeAvatar(l.spec)}`}
                className="h-auto w-full rounded-xl"
              />
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="truncate text-small font-semibold">{l.name}</span>
                {wearing ? (
                  <span className="rounded-full bg-accent/10 px-2 py-0.5 text-meta font-semibold text-accent">
                    Wearing
                  </span>
                ) : null}
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={wearing}
                  onClick={() => run('wear', () => api.wearLook(l.id), `Wearing “${l.name}”`)}
                >
                  Wear
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onEdit(l.spec)}
                  aria-label={`Edit ${l.name} in the studio`}
                >
                  Edit
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Delete ${l.name}`}
                  onClick={() => run('del', () => api.deleteLook(l.id), 'Look deleted')}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function StickersPanel({
  spec,
  directChat,
}: {
  spec: AvatarSpec;
  directChat: (userId: string) => Promise<string | null>;
}) {
  const motion = useAvatarMotion();
  const [filter, setFilter] = React.useState<string>('all');
  const [query, setQuery] = React.useState('');
  const [sending, setSending] = React.useState<AvatarStickerInfo | null>(null);
  const rights = useMyEntitlements({ skipUsage: true });
  const t = useT();
  const list = query.trim()
    ? searchAvatarStickers(query)
    : filter === 'all'
      ? AVATAR_STICKERS
      : filter === 'animated'
        ? AVATAR_STICKERS.filter((x) => x.motion)
        : filter.startsWith('pack:')
          ? AVATAR_STICKERS.filter((x) => x.packs.includes(filter.slice(5) as never))
          : AVATAR_STICKERS.filter((x) => x.category === filter);
  const chip = (on: boolean) =>
    cn(
      'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold transition',
      on
        ? 'border-accent bg-accent text-accent-fg'
        : 'border-border bg-surface-raised text-text-muted hover:border-accent hover:text-text',
    );
  return (
    <section
      className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
      data-testid="avatar-reaction-library"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-title font-bold">{t('Greetings and stickers')}</h2>
          <p className="mt-1 text-small text-text-muted">
            {t(
              'Your avatar in {count} greetings, {moving} of them moving. Tap one to send it with your own words. In a chat, use the avatar button in the message box.',
              {
                count: AVATAR_STICKERS.length,
                moving: AVATAR_STICKERS.filter((x) => x.motion).length,
              },
            )}
          </p>
        </div>
        <label className="flex h-9 w-full items-center gap-2 rounded-md border border-border bg-surface-raised px-2 sm:w-64">
          <Search className="size-4 text-text-muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search reactions"
            aria-label="Search avatar reactions"
            className="min-w-0 flex-1 bg-transparent text-small outline-none"
          />
        </label>
      </div>
      {query.trim() ? null : (
        <div
          className="scroll-fade-x mt-3 flex gap-1.5 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Reaction categories"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={chip(filter === 'all')}
          >
            All
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'animated'}
            onClick={() => setFilter('animated')}
            className={chip(filter === 'animated')}
          >
            <Play className="size-3.5" /> Animated
          </button>
          {AVATAR_REACTION_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={chip(filter === c.id)}
            >
              <span aria-hidden>{c.icon}</span>
              {c.name}
            </button>
          ))}
          <span aria-hidden className="mx-1 w-px shrink-0 bg-border" />
          {AVATAR_STICKER_PACKS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={filter === `pack:${p.id}`}
              onClick={() => setFilter(`pack:${p.id}`)}
              className={chip(filter === `pack:${p.id}`)}
            >
              <span aria-hidden>{p.icon}</span>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {list.length ? null : (
        <p className="py-8 text-center text-small text-text-muted">
          No reactions match that search.
        </p>
      )}
      <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {list.map((st) => (
          <button
            key={st.id}
            type="button"
            title={st.caption}
            aria-label={t('Send “{caption}”', { caption: st.caption })}
            onClick={() => setSending(st)}
            className="group relative rounded-xl border border-border bg-surface-raised p-1 transition hover:-translate-y-0.5 hover:border-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <AvatarImage
              spec={spec}
              sticker={st}
              animate={
                motion && filter === 'animated' && !query.trim() ? stickerAnimation(st.id) : 'none'
              }
              idPrefix={`panel-${st.id}`}
              size={120}
              alt=""
              lazy
              className="aspect-square h-auto w-full"
            />
            {st.motion && filter !== 'animated' ? (
              <span
                aria-label="Animated"
                className="absolute bottom-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-surface/90 text-accent shadow"
              >
                <Play className="size-3 fill-current" />
              </span>
            ) : null}
            <Send
              className="absolute right-1.5 top-1.5 size-4 text-text-muted opacity-0 group-hover:opacity-100"
              aria-hidden
            />
          </button>
        ))}
      </div>
      {sending ? (
        <SendGreetingDialog
          spec={spec}
          sticker={sending}
          directChat={directChat}
          canSend={
            featureUsable(rights, 'avatar.stickers') && avatarPacksAllowed(rights, sending.packs)
          }
          onClose={() => setSending(null)}
        />
      ) : null}
    </section>
  );
}

function HistoryPanel({ data, run }: { data: AvatarStudioState; run: Run }) {
  const api = useAvatarApi();
  if (!data.versions.length)
    return (
      <Empty icon={History} title="No history yet">
        Every time you save, the version is kept here (the last 30).
      </Empty>
    );
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-title font-bold">Your avatar timeline</h2>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => run('clear', () => api.clearVersions(), 'History cleared')}
        >
          <Trash2 aria-hidden /> Clear history
        </Button>
      </div>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {data.versions.map((v, i) => (
          <li
            key={v.id}
            className="flex flex-col gap-1.5 rounded-2xl border border-border bg-surface-raised p-2"
          >
            <AvatarImage
              spec={v.spec}
              size={160}
              alt={describeAvatar(v.spec)}
              className="h-auto w-full rounded-xl"
            />
            <span className="px-1 text-meta text-text-muted">
              {new Date(v.createdAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
            {v.note ? <span className="px-1 text-meta font-medium">{v.note}</span> : null}
            <div className="flex gap-1">
              {i === 0 ? (
                <span className="flex-1 px-1 py-1 text-meta font-semibold text-accent">
                  Current
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => run('restore', () => api.restoreVersion(v.id), 'Version restored')}
                >
                  Restore
                </Button>
              )}
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Delete this version"
                onClick={() => run('delv', () => api.deleteVersion(v.id))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const AUDIENCES: { id: AvatarAudience; name: string }[] = [
  { id: 'everyone', name: 'Everyone' },
  { id: 'connections', name: 'My connections' },
  { id: 'nobody', name: 'Only me' },
];

/**
 * Status avatar: pick how you are (In a meeting, On leave…) for a while, or let your avatar
 * follow your presence badge, and choose who sees it.
 */
function StatusPanel({ data, run }: { data: AvatarStudioState; run: Run }) {
  const api = useAvatarApi();
  const motion = useAvatarMotion();
  const p = data.privacy;
  const [duration, setDuration] = React.useState<AvatarStatusDuration>('today');
  const current = avatarStatusInfo(data.status?.id);
  const set = (patch: Partial<AvatarPrivacy>) => run('privacy', () => api.setPrivacy(patch));
  const spec = data.avatar;
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-title font-bold">Status avatar</h2>
            <p className="text-small text-text-muted" data-testid="avatar-status-current">
              {current
                ? `${current.emoji} ${current.label}${data.status?.until ? ` until ${new Date(data.status.until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`
                : p.statusFromPresence
                  ? 'Following your presence badge'
                  : 'No status picked'}
            </p>
          </div>
          {current ? (
            <Button
              variant="secondary"
              onClick={() => run('status', () => api.setStatus(null), 'Status cleared')}
            >
              <X aria-hidden /> Clear status
            </Button>
          ) : null}
        </div>
        {!spec ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-small text-text-muted">
            Create your avatar first. Your status shows on it.
          </p>
        ) : null}
        <Chips
          label="Show it for"
          options={AVATAR_STATUS_DURATIONS.map((d) => ({ id: d.id, name: d.label }))}
          value={duration}
          onPick={setDuration}
        />
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
          role="radiogroup"
          aria-label="Status"
        >
          {AVATAR_STATUSES.map((st) => {
            const on = data.status?.id === st.id;
            return (
              <button
                key={st.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!spec}
                data-testid={`avatar-status-${st.id}`}
                onClick={() =>
                  run(
                    'status',
                    () => api.setStatus(st.id, avatarStatusUntil(duration)),
                    `Status: ${st.label}`,
                  )
                }
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl border bg-surface-raised p-2 text-small transition disabled:opacity-50',
                  on ? 'border-accent ring-2 ring-accent/40' : 'border-border hover:border-accent',
                )}
              >
                {spec ? (
                  <AvatarImage
                    spec={spec}
                    sticker={avatarStatusSticker(st.id)}
                    caption={false}
                    animate={motion && on ? stickerAnimation(st.sticker) : 'none'}
                    idPrefix={`status-${st.id}`}
                    size={96}
                    alt=""
                    lazy
                    className="aspect-square h-auto w-full"
                  />
                ) : (
                  <span className="py-6 text-3xl" aria-hidden>
                    {st.emoji}
                  </span>
                )}
                <span className={cn('font-semibold', on && 'text-accent')}>{st.label}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-title font-bold">Who sees it</h2>
        <Chips
          label="Who sees my status avatar"
          options={AUDIENCES}
          value={p.statusAudience}
          onPick={(statusAudience) => set({ statusAudience })}
        />
        <Toggle
          label="Follow my presence"
          hint="With no status picked, your avatar shows Available, Busy, In a meeting, Away or Do not disturb from your presence badge. Off unless you turn it on."
          checked={p.statusFromPresence}
          onChange={(statusFromPresence) => set({ statusFromPresence })}
        />
        <p className="text-meta text-text-muted">
          People who can’t see your presence badge never see it through your avatar either.
        </p>
      </section>
    </div>
  );
}

function PrivacyPanel({ data, run }: { data: AvatarStudioState; run: Run }) {
  const api = useAvatarApi();
  const { toast } = useToast();
  const p = data.privacy;
  const [confirmReset, setConfirmReset] = React.useState(false);
  const [removeSent, setRemoveSent] = React.useState(false);
  const set = (patch: Partial<AvatarPrivacy>) => run('privacy', () => api.setPrivacy(patch));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-title font-bold">Who can see and use it</h2>
        <Chips
          label="Who can see my avatar card"
          options={AUDIENCES}
          value={p.visibility}
          onPick={(visibility) => set({ visibility })}
        />
        <p className="-mt-2 text-meta text-text-muted">
          Your profile picture keeps its own setting in your profile privacy.
        </p>
        <Chips
          label="Who can include my avatar in shared pictures"
          options={AUDIENCES}
          value={p.allowUse}
          onPick={(allowUse) => set({ allowUse })}
        />
        <Toggle
          label="Show my avatar next to my name in lists"
          hint="A small avatar beside your name in members, People, Contacts and birthdays. Your profile picture never changes."
          checked={p.showInLists}
          onChange={(showInLists) => set({ showInLists })}
        />
        <Toggle
          label="Avatar invitations"
          hint="Let people invite your avatar into duos, group pictures and challenges. You always approve first."
          checked={p.invitations}
          onChange={(invitations) => set({ invitations })}
        />
        <Toggle
          label="Avatar collaborations"
          hint="Collaborative avatar stories and creations."
          checked={p.collaborations}
          onChange={(collaborations) => set({ collaborations })}
        />
      </section>
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-title font-bold">Mood avatar</h2>
        <Toggle
          label="Match my avatar to my mood"
          hint="Uses only the mood you set on your profile, never a guess. Off unless you turn it on."
          checked={p.moodAvatar}
          onChange={(moodAvatar) => set({ moodAvatar })}
        />
        {p.moodAvatar ? (
          <Chips
            label="Who sees the mood expression"
            options={AUDIENCES}
            value={p.moodAudience}
            onPick={(moodAudience) => set({ moodAudience })}
          />
        ) : null}
        <h2 className="pt-2 text-title font-bold">Studio</h2>
        <Toggle
          label="Keep my profile picture in step"
          hint="When your avatar is your profile picture, saving updates the picture too."
          checked={p.syncPhoto}
          onChange={(syncPhoto) => set({ syncPhoto })}
        />
        <Toggle
          label="Simple mode"
          hint="Fewer, larger choices and less motion."
          checked={p.simpleMode}
          onChange={(simpleMode) => set({ simpleMode })}
        />
        <Toggle
          label="Play avatar animations"
          hint="Stickers and avatars move gently. Your device’s reduced-motion setting always stops them."
          checked={p.animate}
          onChange={(animate) => set({ animate })}
        />
      </section>
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-2">
        <h2 className="text-title font-bold">Your avatar data</h2>
        <p className="text-small text-text-muted">
          We keep your avatar as a small recipe, your saved looks and the last 30 versions. No
          photos are stored by Avatar Studio.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              const json = await api.exportJson();
              downloadFile(
                'my-avatar.json',
                `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(json, null, 2))}`,
              );
            }}
          >
            <Download aria-hidden /> Export (JSON)
          </Button>
          {data.avatar && !data.avatar.body3d ? (
            <Button
              variant="secondary"
              onClick={() =>
                downloadFile(
                  'my-avatar.svg',
                  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderAvatarSvg(data.avatar!, { nameplate: true }))}`,
                )
              }
            >
              <Download aria-hidden /> Download SVG
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => run('clear', () => api.clearVersions(), 'History deleted')}
          >
            <Trash2 aria-hidden /> Delete history
          </Button>
          <Button variant="danger" onClick={() => setConfirmReset(true)}>
            <RotateCcw aria-hidden /> Reset avatar
          </Button>
        </div>
      </section>
      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent
          title="Reset your avatar?"
          description="Your avatar, saved looks and history are deleted. Your profile picture stays until you change it."
        >
          <label className="mt-3 flex items-start gap-3 rounded-xl border border-border p-3 text-label">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--sc-accent)]"
              checked={removeSent}
              onChange={(e) => setRemoveSent(e.target.checked)}
              data-testid="reset-remove-sent"
            />
            <span>
              <span className="font-semibold text-text">
                Also remove my avatar from stickers I sent
              </span>
              <span className="mt-0.5 block text-meta text-text-muted">
                Each one turns into its words, like “👋 Hi”, in chats, comments and status replies,
                so conversations stay readable. Chats under a legal hold keep theirs. Left off,
                stickers you sent stay as they are.
              </span>
            </span>
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                setConfirmReset(false);
                let note = 'Avatar reset';
                const done = await run('reset', async () => {
                  const r = await api.reset(removeSent);
                  if (removeSent)
                    note = `Avatar reset and removed from ${r.stickersRemoved ?? 0} sent sticker${r.stickersRemoved === 1 ? '' : 's'}${r.stickersKept ? ` (${r.stickersKept} kept under a legal hold)` : ''}`;
                  return r;
                });
                if (done) toast({ title: note, tone: 'success' });
                setRemoveSent(false);
              }}
            >
              Reset
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Smile;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
      <Icon className="size-8 text-text-muted" aria-hidden />
      <h2 className="text-title font-bold">{title}</h2>
      <p className="max-w-md text-small text-text-muted">{children}</p>
    </section>
  );
}

// ─── festival mode ────────────────────────────────────────────────────────────

/** Festival decorations and a matching scene. The person stays the same; saving is a choice. */
function FestivalPanel({
  s,
  onPick,
  simple,
}: {
  s: AvatarSpec;
  onPick: (spec: AvatarSpec) => void;
  simple: boolean;
}) {
  const soon = upcomingFestivalPacks();
  return (
    <div className="flex flex-col gap-4">
      {soon.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-raised p-3">
          <PartyPopper className="size-4 text-accent" aria-hidden />
          <span className="text-small font-semibold">Coming up:</span>
          {soon.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onPick(festivalLook(s, f.id))}
              className={cn(
                'rounded-full border px-3 py-1 text-small',
                s.festival === f.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface hover:border-accent',
              )}
            >
              {f.emoji} {f.name}
            </button>
          ))}
        </div>
      ) : null}
      <Options
        label="Festival"
        options={AVATAR_FESTIVALS}
        value={s.festival}
        make={(v) => festivalLook(s, v)}
        onPick={(v) => onPick(festivalLook(s, v))}
        simple={simple}
      />
      <p className="text-meta text-text-muted">
        Festival mode adds decorations and a matching scene. Your face, hair and outfit stay the
        same, and nothing changes until you press Save. Pick None to take the decorations off, and
        change the scene under Background (or restore an earlier version from History).
      </p>
    </div>
  );
}
