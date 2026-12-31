'use client';
import * as React from 'react';
import {
  Accessibility,
  ArrowLeft,
  ArrowLeftRight,
  Crown,
  Dices,
  Download,
  Eye,
  Footprints,
  Image as ImageIcon,
  Palette,
  Pause,
  Pencil,
  Redo2,
  RotateCcw,
  Scissors,
  Shirt,
  Smile,
  Sparkles,
  Trash2,
  Undo2,
  UserRound,
  Wand2,
} from 'lucide-react';
import {
  CHARACTER_BACK,
  CHARACTER_BEARDS,
  CHARACTER_BOTTOMS,
  CHARACTER_BROWS,
  CHARACTER_EXPRESSIONS,
  CHARACTER_EYES,
  CHARACTER_FACES,
  CHARACTER_FACE_WEAR,
  CHARACTER_HAIR,
  CHARACTER_HATS,
  CHARACTER_HOLD,
  CHARACTER_NAME_MAX,
  CHARACTER_NECK,
  CHARACTER_OVER,
  CHARACTER_PATTERNS,
  CHARACTER_POSES,
  CHARACTER_SHOES,
  CHARACTER_TOPS,
  CHARACTER_WRIST,
  CharacterSchema,
  type Character,
  type LookPaletteId,
  type SavedCharacter,
  type SavedCharacters,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { COVER_DESIGNS } from '@/lib/look/catalogue';
import { characterSvg, type CharacterCrop } from '@/lib/look/character';
import {
  backdropCss,
  backdropUrl,
  characterCover,
  characterPhoto,
  characterPicture,
} from '@/lib/look/character-draw';
import {
  BODIES,
  CLOTH_COLOURS,
  EYE_COLOURS,
  HAIR_COLOURS,
  OUTFITS,
  READY,
  SKINS,
  surprise,
} from '@/lib/look/character-sets';
import { svgUrl } from '@/lib/look/render';
import { useProfileViewer } from '../profile/profile-viewer';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { Chip, Label, Swatches, focus } from './parts';
import { WalkingFigure } from './walking-figure';

/**
 * The 2D character studio (docs/avatar-cover-studio.md → Characters): a whole body from head to
 * toe, dressed and posed part by part. What you make is kept on this device while you work, saved
 * to your account when you say so, and goes to your photo or cover through the Avatar & Cover
 * Studio, where you still see it before you apply.
 */
export type CharacterArt =
  { kind: 'photo'; src: string; palette: LookPaletteId } | { kind: 'cover'; blob: Blob };

type Option = { id: string; name: string; group?: string };
type Part =
  | {
      kind: 'options';
      key: keyof Character;
      title?: string;
      options: readonly Option[];
      crop: CharacterCrop;
    }
  | {
      kind: 'sets';
      title?: string;
      sets: { id: string; name: string; look: Partial<Character> }[];
      crop: CharacterCrop;
    }
  | {
      kind: 'colour';
      key: keyof Character;
      title: string;
      colours: string[];
      none?: string;
      when?: (c: Character) => boolean;
    }
  | { kind: 'slider'; key: keyof Character; title: string; ends: [string, string] }
  | { kind: 'scene' };
const options = (
  key: keyof Character,
  list: readonly Option[],
  crop: CharacterCrop,
  title?: string,
): Part => ({ kind: 'options', key, options: list, crop, title });
const colour = (
  key: keyof Character,
  title: string,
  colours: string[],
  when?: (c: Character) => boolean,
  none?: string,
): Part => ({ kind: 'colour', key, title, colours, when, none });
const slider = (key: keyof Character, title: string, ends: [string, string]): Part => ({
  kind: 'slider',
  key,
  title,
  ends,
});
/** An accessory and its colour, which shows once it is worn. */
const wear = (
  key: keyof Character,
  c: keyof Character,
  list: readonly Option[],
  crop: CharacterCrop,
  title: string,
): Part[] => [
  options(key, list, crop, title),
  colour(c, `${title}: colour`, CLOTH_COLOURS, (x) => x[key] !== 'none'),
];

const SECTIONS: { id: string; name: string; icon: React.ReactNode; parts: Part[] }[] = [
  {
    id: 'ready',
    name: 'Characters',
    icon: <Sparkles />,
    parts: [{ kind: 'sets', sets: READY, crop: 'full' }],
  },
  {
    id: 'face',
    name: 'Face',
    icon: <UserRound />,
    parts: [
      colour('skin', 'Skin', SKINS),
      options('face', CHARACTER_FACES, 'face', 'Shape'),
      slider('faceWidth', 'Width', ['Narrow', 'Wide']),
      slider('faceHeight', 'Height', ['Short', 'Long']),
      options('beard', CHARACTER_BEARDS, 'face', 'Facial hair'),
      colour('bc', 'Facial hair: colour', HAIR_COLOURS, (c) => c.beard !== 'none', 'Like the hair'),
    ],
  },
  {
    id: 'eyes',
    name: 'Eyes',
    icon: <Eye />,
    parts: [
      options('eyes', CHARACTER_EYES, 'face'),
      colour('eye', 'Colour', EYE_COLOURS),
      slider('eyeSize', 'Size', ['Small', 'Big']),
      options('brows', CHARACTER_BROWS, 'face', 'Eyebrows'),
    ],
  },
  {
    id: 'mood',
    name: 'Mood',
    icon: <Smile />,
    parts: [options('exp', CHARACTER_EXPRESSIONS, 'face')],
  },
  {
    id: 'hair',
    name: 'Hair',
    icon: <Scissors />,
    parts: [
      colour('hc', 'Colour', HAIR_COLOURS),
      colour('hc2', 'Colour at the tips', HAIR_COLOURS, undefined, 'One colour'),
      options('hair', CHARACTER_HAIR, 'face', 'Style'),
    ],
  },
  {
    id: 'body',
    name: 'Body',
    icon: <Accessibility />,
    parts: [
      { kind: 'sets', sets: BODIES, crop: 'full' },
      slider('build', 'Build', ['Slim', 'Strong']),
      slider('shoulder', 'Shoulders', ['Narrow', 'Wide']),
      slider('legs', 'Legs', ['Short', 'Long']),
      slider('head', 'Head', ['Small', 'Big']),
    ],
  },
  {
    id: 'outfits',
    name: 'Outfits',
    icon: <Wand2 />,
    parts: [{ kind: 'sets', sets: OUTFITS, crop: 'full' }],
  },
  {
    id: 'top',
    name: 'Tops',
    icon: <Shirt />,
    parts: [
      colour('tc', 'Colour', CLOTH_COLOURS),
      colour('tc2', 'Second colour', CLOTH_COLOURS),
      options('top', CHARACTER_TOPS, 'body', 'Top'),
      options('pat', CHARACTER_PATTERNS, 'body', 'Pattern'),
      ...wear('over', 'oc', CHARACTER_OVER, 'body', 'Over it'),
    ],
  },
  {
    id: 'low',
    name: 'Bottoms',
    icon: <Footprints />,
    parts: [
      colour('lc', 'Colour', CLOTH_COLOURS),
      options('low', CHARACTER_BOTTOMS, 'legs', 'Bottoms'),
      options('shoe', CHARACTER_SHOES, 'feet', 'Shoes'),
      colour('sc', 'Shoes: colour', CLOTH_COLOURS, (c) => c.shoe !== 'barefoot'),
    ],
  },
  {
    id: 'extras',
    name: 'Accessories',
    icon: <Crown />,
    parts: [
      ...wear('hat', 'hatc', CHARACTER_HATS, 'face', 'Head'),
      ...wear('wear', 'wearc', CHARACTER_FACE_WEAR, 'face', 'Face'),
      ...wear('neck', 'neckc', CHARACTER_NECK, 'body', 'Neck'),
      ...wear('hold', 'holdc', CHARACTER_HOLD, 'full', 'In the hand'),
      ...wear('back', 'backc', CHARACTER_BACK, 'full', 'Back'),
      ...wear('wrist', 'wristc', CHARACTER_WRIST, 'full', 'Hands'),
    ],
  },
  {
    id: 'pose',
    name: 'Poses',
    icon: <Pencil />,
    parts: [options('pose', CHARACTER_POSES, 'full')],
  },
  { id: 'scene', name: 'Scene', icon: <ImageIcon />, parts: [{ kind: 'scene' }] },
];
const VIEWS: { id: CharacterCrop; name: string }[] = [
  { id: 'full', name: 'Whole body' },
  { id: 'half', name: 'Half' },
  { id: 'face', name: 'Face' },
];

interface Draft {
  look: Character;
  /** The saved character this one started from. */
  id: string | null;
  name: string;
}
const readDraft = (key: string): Draft | null => {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null;
    const look = CharacterSchema.safeParse(d?.look);
    return d && look.success
      ? { id: d.id ?? null, name: String(d.name ?? ''), look: look.data }
      : null;
  } catch {
    return null;
  }
};

function useCharacters() {
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<SavedCharacter[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const call = React.useCallback(
    async (method: string, path = '', body?: unknown) => {
      const r = await apiRequest<SavedCharacters>(method, `/v1/me/characters${path}`, {
        token: await getAccessToken(),
        body,
      });
      setItems(r.items);
      return r.items;
    },
    [getAccessToken],
  );
  React.useEffect(() => void call('GET').catch((e: Error) => setError(e.message)), [call]);
  return { items, error, call };
}

export default function CharacterStudio({
  onClose,
  onUse,
  onOpen3d,
  base,
}: {
  /** Somebody's avatar, or one from a file, to start from. */
  base?: Character;
  onClose: () => void;
  /** To the Avatar & Cover Studio, to see and apply it there. */
  onUse: (art: CharacterArt) => void;
  onOpen3d?: () => void;
}) {
  const { session } = useAuth();
  const { toast } = useToast();
  const saved = useCharacters();
  const key = `sampconnect.character.${session?.user.userId ?? ''}`;
  const [draft, setDraft] = React.useState<Draft | null>(() =>
    base ? { look: base, id: null, name: '' } : null,
  );
  const [kept] = React.useState(() => readDraft(key));
  const fail = (title: string, e: unknown) =>
    toast({ title, description: (e as Error).message, tone: 'danger' });
  // Closing by mistake loses nothing, not even the last change.
  const latest = React.useRef(draft);
  latest.current = draft;
  React.useEffect(() => {
    const keep = () => {
      try {
        if (latest.current) localStorage.setItem(key, JSON.stringify(latest.current));
      } catch {
        /* storage is full or blocked: saving to the account still works */
      }
    };
    const t = setTimeout(keep, 250);
    window.addEventListener('pagehide', keep);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pagehide', keep);
      keep();
    };
  }, [draft, key]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="2D Character Studio"
        titleClassName="shrink-0 px-4 pt-3.5 pe-14 font-display text-h3 font-extrabold md:px-6 md:pt-5 md:text-h2"
        className="flex h-[100dvh] max-h-[100dvh] w-screen flex-col overflow-hidden rounded-none p-0 md:h-[min(880px,calc(100dvh-2rem))] md:w-[min(1240px,calc(100vw-2rem))] md:rounded-3xl"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
        data-testid="character-studio"
      >
        {draft ? (
          <Editor
            draft={draft}
            onDraft={setDraft}
            onHome={() => setDraft(null)}
            onUse={onUse}
            onSave={async (d, asNew) => {
              try {
                const items =
                  d.id && !asNew && saved.items?.some((i) => i.id === d.id)
                    ? await saved.call('PATCH', `/${d.id}`, { name: d.name, look: d.look })
                    : await saved.call('POST', '', { name: d.name, look: d.look });
                setDraft({ ...d, id: items[0]!.id });
                toast({ title: `“${d.name}” is saved`, tone: 'success' });
                return true;
              } catch (e) {
                fail('Not saved', e);
                return false;
              }
            }}
            onError={fail}
          />
        ) : (
          <Start
            saved={saved.items}
            error={saved.error}
            kept={kept}
            onStart={setDraft}
            onOpen3d={onOpen3d}
            onDelete={(id) => saved.call('DELETE', `/${id}`).catch((e) => fail('Not deleted', e))}
            onCopy={(c) =>
              saved
                .call('POST', '', {
                  name: `${c.name} copy`.slice(0, CHARACTER_NAME_MAX),
                  look: c.look,
                })
                .catch((e) => fail('Not copied', e))
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const Figure = React.memo(function Figure({
  look,
  crop = 'full',
  className,
}: {
  look: Character;
  crop?: CharacterCrop;
  className?: string;
}) {
  const src = React.useMemo(() => svgUrl(characterSvg(look, { crop })), [look, crop]);
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img src={src} alt="" draggable={false} className={cn('size-full object-contain', className)} />
  );
});

function Backdrop({
  look,
  thumb,
}: {
  look: Pick<Character, 'scene' | 'palette'>;
  thumb?: boolean;
}) {
  const { scene, palette } = look;
  const url = React.useMemo(() => backdropUrl({ scene, palette }, thumb), [scene, palette, thumb]);
  return (
    <span
      aria-hidden
      className={cn('absolute inset-0', scene === 'none' && 'sc-clear')}
      style={{ background: backdropCss(look) }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" draggable={false} className="size-full object-cover" />
      ) : null}
    </span>
  );
}

function Start({
  saved,
  error,
  kept,
  onStart,
  onOpen3d,
  onDelete,
  onCopy,
}: {
  saved: SavedCharacter[] | null;
  error: string | null;
  kept: Draft | null;
  onStart: (d: Draft) => void;
  onOpen3d?: () => void;
  onDelete: (id: string) => Promise<unknown>;
  onCopy: (c: SavedCharacter) => Promise<unknown>;
}) {
  const [sure, setSure] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = async (p: Promise<unknown>) => {
    setBusy(true);
    await p;
    setBusy(false);
    setSure(null);
  };
  const card =
    'relative block aspect-[3/4] w-full overflow-hidden rounded-2xl border border-border text-start transition hover:border-accent hover:shadow-lg hover:ring-2 hover:ring-accent active:scale-[.98] motion-reduce:active:scale-100';
  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5';
  const heading = 'mb-3 mt-6 font-display text-h3 font-extrabold text-text first:mt-0';
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 md:px-6" data-testid="character-start">
      <div className="mb-5 flex flex-wrap gap-2">
        {kept ? (
          <Button onClick={() => onStart(kept)} data-testid="character-continue">
            <Pencil /> Continue where you stopped
          </Button>
        ) : null}
        <Button
          variant={kept ? 'secondary' : 'primary'}
          onClick={() => onStart({ look: surprise(), id: null, name: '' })}
          data-testid="character-surprise"
        >
          <Dices /> Surprise me
        </Button>
        {onOpen3d ? (
          <Button variant="secondary" onClick={onOpen3d}>
            Make a 3D avatar instead
          </Button>
        ) : null}
      </div>
      {error ? <p className="mb-3 text-label text-danger">{error}</p> : null}
      {saved?.length ? (
        <>
          <h3 className={heading}>My characters</h3>
          <ul className={grid} data-testid="my-characters">
            {saved.map((c) => (
              <li key={c.id} className="min-w-0">
                <button
                  type="button"
                  className={cn(card, focus)}
                  onClick={() => onStart({ look: c.look, id: c.id, name: c.name })}
                  aria-label={`Edit ${c.name}`}
                >
                  <Backdrop look={c.look} thumb />
                  <span className="absolute inset-2">
                    <Figure look={c.look} />
                  </span>
                </button>
                <p className="mt-1.5 truncate text-label font-semibold text-text">{c.name}</p>
                <div className="flex gap-1">
                  {sure === c.id ? (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busy}
                        onClick={() => void run(onDelete(c.id))}
                      >
                        Delete
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSure(null)}>
                        Keep
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void run(onCopy(c))}
                      >
                        Copy
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => setSure(c.id)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h3 className={heading}>Choose somebody to start with</h3>
      <p className="-mt-2 mb-3 text-label font-normal text-text-muted">
        Tap one to open it. Then change everything: face, hair, clothes, pose and scene.
      </p>
      <div className={grid}>
        {READY.map((r) => (
          <button
            key={r.id}
            type="button"
            className={cn(card, focus)}
            onClick={() => onStart({ look: r.look, id: null, name: '' })}
            data-testid={`character-ready-${r.id}`}
          >
            <Backdrop look={r.look} thumb />
            <span className="absolute inset-2 bottom-7">
              <Figure look={r.look} />
            </span>
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-black/55 px-3 py-1.5 text-label font-semibold text-white">
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <Pencil className="size-4 shrink-0" aria-hidden />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Editor({
  draft,
  onDraft,
  onHome,
  onSave,
  onUse,
  onError,
}: {
  draft: Draft;
  onDraft: (d: Draft) => void;
  onHome: () => void;
  onSave: (d: Draft, asNew: boolean) => Promise<boolean>;
  onUse: (art: CharacterArt) => void;
  onError: (title: string, e: unknown) => void;
}) {
  const { look } = draft;
  const { openShare } = useProfileViewer();
  const [first] = React.useState(look);
  const [past, setPast] = React.useState<Character[]>([]);
  const [next, setNext] = React.useState<Character[]>([]);
  const [tab, setTab] = React.useState('ready');
  const [view, setView] = React.useState<CharacterCrop>('full');
  const calm = useReducedMotion();
  /** What the Walk button was last set to. Untouched, the walking pose walks by itself. */
  const [walk, setWalk] = React.useState<boolean | null>(null);
  const walks = walk ?? (look.pose === 'walk' && !calm);
  const [walking, setWalking] = React.useState(false);
  React.useEffect(() => (walks ? undefined : setWalking(false)), [walks]);
  const [panel, setPanel] = React.useState<'save' | 'use' | null>(null);
  const [busy, setBusy] = React.useState(false);
  /** One step back for a whole drag of a slider, not one for each pixel. */
  const last = React.useRef<{ part: string; at: number }>({ part: '', at: 0 });
  const go = (l: Character) => onDraft({ ...draft, look: l });
  const change = (set: Partial<Character>, part = '') => {
    const now = Date.now();
    if (!part || last.current.part !== part || now - last.current.at > 900) {
      setPast((p) => [...p.slice(-59), look]);
      setNext([]);
    }
    last.current = { part, at: now };
    // Another pose is there to be looked at, and Walking to be seen walking.
    if (set.pose) setWalk(null);
    go({ ...look, ...set });
  };
  const undo = () => {
    const p = past.at(-1);
    if (!p) return;
    setPast(past.slice(0, -1));
    setNext([look, ...next]);
    go(p);
  };
  const redo = () => {
    const n = next[0];
    if (!n) return;
    setNext(next.slice(1));
    setPast([...past, look]);
    go(n);
  };
  const section = SECTIONS.find((s) => s.id === tab)!;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      onError('That did not work', e);
    } finally {
      setBusy(false);
    }
  };
  const download = (clear: boolean) =>
    run(async () => {
      const url = URL.createObjectURL(await characterPicture(look, clear));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(draft.name || 'my-character').replace(/[^\p{L}\p{N}]+/gu, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
  const tool =
    'grid size-10 place-items-center rounded-full bg-surface/90 text-text shadow disabled:opacity-40 [&>svg]:size-[18px]';
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[38dvh_minmax(0,1fr)] md:grid-cols-[minmax(300px,5fr)_minmax(0,7fr)] md:grid-rows-1">
        <div className="relative mx-4 overflow-hidden rounded-3xl border border-border md:mb-5 md:ms-6 md:me-0">
          <Backdrop look={look} />
          <div
            className="absolute inset-0 grid place-items-center p-2 md:p-4"
            data-testid="character-preview"
            data-pose={look.pose}
            data-walking={walks}
          >
            <Figure
              look={look}
              crop={view}
              className={cn('sc-idle absolute inset-0 p-2 md:p-4', walks && walking && 'opacity-0')}
            />
            {walks ? (
              <WalkingFigure
                look={look}
                crop={view}
                width={540}
                onReady={() => setWalking(true)}
                className="absolute inset-0 p-2 md:p-4"
              />
            ) : null}
          </div>
          <div className="absolute inset-x-2 top-2 flex justify-between md:inset-x-3 md:top-3">
            <button
              type="button"
              className={cn(tool, focus)}
              aria-label="All characters"
              title="All characters"
              onClick={onHome}
            >
              <ArrowLeft />
            </button>
            <span className="flex gap-1.5">
              <button
                type="button"
                className={cn(tool, focus)}
                aria-label="Undo"
                title="Undo"
                onClick={undo}
                disabled={!past.length}
                data-testid="character-undo"
              >
                <Undo2 />
              </button>
              <button
                type="button"
                className={cn(tool, focus)}
                aria-label="Redo"
                title="Redo"
                onClick={redo}
                disabled={!next.length}
                data-testid="character-redo"
              >
                <Redo2 />
              </button>
            </span>
          </div>
          <div className="absolute bottom-2 end-2 flex flex-col gap-1.5 md:bottom-3 md:end-3">
            <button
              type="button"
              className={cn(tool, focus)}
              aria-label={walks ? 'Stop walking' : 'Walk'}
              title={walks ? 'Stop walking' : 'Walk'}
              onClick={() => setWalk(!walks)}
              data-testid="character-walk"
            >
              {walks ? <Pause /> : <Footprints />}
            </button>
            <button
              type="button"
              className={cn(tool, focus)}
              aria-label="Surprise me"
              title="Surprise me"
              onClick={() => change(surprise())}
            >
              <Dices />
            </button>
            <button
              type="button"
              className={cn(tool, focus)}
              aria-label="Turn to the other side"
              title="Turn to the other side"
              onClick={() => change({ flip: !look.flip })}
            >
              <ArrowLeftRight />
            </button>
            <button
              type="button"
              className={cn(tool, focus)}
              aria-label="Start again"
              title="Start again"
              disabled={look === first}
              onClick={() => change(first)}
              data-testid="character-reset"
            >
              <RotateCcw />
            </button>
          </div>
          <div
            className="absolute bottom-2 start-2 flex flex-col gap-1 md:bottom-3 md:start-3 md:flex-row"
            role="group"
            aria-label="View"
          >
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-meta font-semibold shadow',
                  focus,
                  view === v.id ? 'bg-accent text-accent-fg' : 'bg-surface/90 text-text',
                )}
              >
                {v.name}
              </button>
            ))}
          </div>
        </div>
        <section className="flex min-h-0 flex-col pt-2 md:flex-row md:pt-0">
          <div
            role="tablist"
            aria-label="What to change"
            className="flex shrink-0 gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:w-[104px] md:flex-col md:overflow-y-auto md:overflow-x-hidden md:px-3 md:pb-5"
          >
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={tab === s.id}
                onClick={() => setTab(s.id)}
                data-testid={`character-tab-${s.id}`}
                className={cn(
                  'flex min-w-[70px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-[11.5px] leading-4 transition-colors md:min-w-0 [&>svg]:size-5',
                  focus,
                  tab === s.id
                    ? 'bg-accent font-semibold text-accent-fg'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                {s.icon}
                {s.name}
              </button>
            ))}
          </div>
          <div
            key={tab}
            role="tabpanel"
            aria-label={section.name}
            className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6 pt-1 md:border-s md:border-border md:px-5"
          >
            {section.parts.map((p, i) => (
              <PartView key={i} part={p} look={look} onChange={change} />
            ))}
          </div>
        </section>
      </div>
      <footer className="shrink-0 border-t border-border bg-surface px-4 py-3 md:px-6">
        {panel === 'save' ? (
          <SavePanel
            draft={draft}
            busy={busy}
            onCancel={() => setPanel(null)}
            onSave={(name, asNew) =>
              void run(async () => {
                if (await onSave({ ...draft, name }, asNew)) setPanel(null);
              })
            }
          />
        ) : panel === 'use' ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="character-use-panel">
            {(
              [
                ['face', 'Photo: face'],
                ['half', 'Photo: half'],
                ['full', 'Photo: whole body'],
              ] as const
            ).map(([crop, label]) => (
              <Button
                key={crop}
                size="sm"
                disabled={busy}
                data-testid={`character-photo-${crop}`}
                onClick={() =>
                  void run(async () =>
                    onUse({
                      kind: 'photo',
                      src: await characterPhoto(look, crop),
                      palette: look.palette,
                    }),
                  )
                }
              >
                {label}
              </Button>
            ))}
            <Button
              size="sm"
              disabled={busy}
              data-testid="character-cover"
              onClick={() =>
                void run(async () => onUse({ kind: 'cover', blob: await characterCover(look) }))
              }
            >
              Cover
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void download(false)}
              data-testid="character-download"
            >
              <Download /> Picture
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void download(true)}
            >
              <Download /> Without background
            </Button>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setPanel(null)}>
              Back
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <p className="hidden min-w-0 flex-1 truncate text-meta text-text-muted sm:block">
              {draft.id ? draft.name : 'Your work is kept on this device until you save it.'}
            </p>
            <Button
              variant="ghost"
              className="ms-auto"
              onClick={() =>
                openShare({ parts: { kind: '2d', look }, name: draft.name || 'My avatar' })
              }
              data-testid="character-share"
            >
              Share
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPanel('save')}
              data-testid="character-save"
            >
              Save
            </Button>
            <Button onClick={() => setPanel('use')} data-testid="character-use">
              Use it
            </Button>
          </div>
        )}
      </footer>
    </>
  );
}

function SavePanel({
  draft,
  busy,
  onSave,
  onCancel,
}: {
  draft: Draft;
  busy: boolean;
  onSave: (name: string, asNew: boolean) => void;
  onCancel: () => void;
}) {
  const [name, setName] = React.useState(draft.name);
  const ready = !!name.trim() && !busy;
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSave(name.trim(), !draft.id);
      }}
    >
      <Input
        autoFocus
        value={name}
        maxLength={CHARACTER_NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name, such as My weekend avatar"
        aria-label="Name of this character"
        className="min-w-0 flex-[1_1_200px]"
        data-testid="character-name"
      />
      <Button type="button" variant="ghost" onClick={onCancel}>
        Back
      </Button>
      {draft.id ? (
        <Button
          type="button"
          variant="secondary"
          disabled={!ready}
          onClick={() => onSave(name.trim(), true)}
          data-testid="character-save-new"
        >
          Save as new
        </Button>
      ) : null}
      <Button type="submit" disabled={!ready} loading={busy} data-testid="character-save-now">
        Save
      </Button>
    </form>
  );
}

function PartView({
  part,
  look,
  onChange,
}: {
  part: Part;
  look: Character;
  onChange: (set: Partial<Character>, part?: string) => void;
}) {
  // The big preview answers at once; the small pictures follow.
  const calm = React.useDeferredValue(look);
  if (part.kind === 'colour') {
    if (part.when && !part.when(look)) return null;
    const value = look[part.key] as string | null;
    return (
      <div>
        <Label>{part.title}</Label>
        <div className="flex flex-wrap gap-2" role="group" aria-label={part.title}>
          {part.none ? (
            <Chip on={value === null} onClick={() => onChange({ [part.key]: null })}>
              {part.none}
            </Chip>
          ) : null}
          {part.colours.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={value === c}
              onClick={() => onChange({ [part.key]: c })}
              data-testid={`character-${String(part.key)}-${c.slice(1)}`}
              className={cn(
                'size-9 rounded-full border border-border ring-offset-2 ring-offset-surface',
                focus,
                value === c && 'ring-2 ring-accent',
              )}
              style={{ background: c }}
            />
          ))}
          <label
            className={cn(
              'relative grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-[conic-gradient(#f44,#fc3,#3c6,#3cf,#64f,#f4a,#f44)] text-white focus-within:ring-2 focus-within:ring-accent',
            )}
            title="Any colour"
          >
            <Palette className="size-4 drop-shadow" aria-hidden />
            <input
              type="color"
              value={value ?? '#7c4dff'}
              onChange={(e) =>
                onChange({ [part.key]: e.target.value.toLowerCase() }, String(part.key))
              }
              aria-label={`${part.title}: any colour`}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    );
  }
  if (part.kind === 'slider')
    return (
      <label className="block max-w-[460px]">
        <Label>{part.title}</Label>
        <span className="flex items-center gap-3 text-meta text-text-muted">
          <span className="w-14 shrink-0">{part.ends[0]}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={look[part.key] as number}
            onChange={(e) => onChange({ [part.key]: Number(e.target.value) }, String(part.key))}
            aria-label={part.title}
            className="min-w-0 flex-1 accent-[var(--sc-accent)]"
            data-testid={`character-${String(part.key)}`}
          />
          <span className="w-14 shrink-0 text-end">{part.ends[1]}</span>
        </span>
      </label>
    );
  if (part.kind === 'scene') return <SceneView look={look} onChange={onChange} />;
  const list =
    part.kind === 'sets'
      ? part.sets
      : part.options.map((o) => ({ ...o, look: { [part.key]: o.id } as Partial<Character> }));
  const groups =
    part.kind === 'options' && part.options[0]?.group
      ? [...new Set(part.options.map((o) => o.group!))]
      : [null];
  return (
    <>
      {groups.map((g) => (
        <div key={g ?? ''}>
          {(g ?? part.title) ? <Label>{g ?? part.title}</Label> : null}
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] gap-2 md:grid-cols-[repeat(auto-fill,minmax(98px,1fr))]"
            role="group"
            aria-label={g ?? part.title ?? 'Choices'}
          >
            {list
              .filter((o) => !g || (o as Option).group === g)
              .map((o) => {
                const on = Object.entries(o.look).every(
                  ([k, v]) => look[k as keyof Character] === v,
                );
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange(o.look)}
                    data-testid={`character-${part.kind === 'sets' ? 'set' : String(part.key)}-${o.id}`}
                    className={cn(
                      'min-w-0 overflow-hidden rounded-xl border bg-surface-sunken pb-1.5 text-center text-meta transition-colors hover:border-accent',
                      focus,
                      on
                        ? 'border-accent font-semibold text-accent ring-1 ring-accent'
                        : 'border-border text-text-muted',
                    )}
                  >
                    <Thumb look={calm} set={o.look} crop={part.crop} />
                    <span className="block truncate px-1">{o.name}</span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </>
  );
}

/** Drawn when it comes into view: a list of forty faces is a lot at once on a phone. */
function Thumb({
  look,
  set,
  crop,
}: {
  look: Character;
  set: Partial<Character>;
  crop: CharacterCrop;
}) {
  const box = React.useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = React.useState(false);
  React.useEffect(() => {
    if (seen || !box.current) return;
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), {
      rootMargin: '200px',
    });
    o.observe(box.current);
    return () => o.disconnect();
  }, [seen]);
  const whole = crop === 'full';
  const all = React.useMemo(
    () => ({
      ...look,
      // A raised arm or something in the hand would cover the part this picture is about.
      ...(whole ? null : { pose: 'stand' as const, hold: 'none' as const, flip: false }),
      ...set,
    }),
    [look, set, whole],
  );
  return (
    <span
      ref={box}
      className={cn('block w-full bg-[#cfdaf2]', whole ? 'aspect-[3/4]' : 'aspect-square')}
    >
      {seen ? <Figure look={all} crop={crop} /> : null}
    </span>
  );
}

function SceneView({
  look,
  onChange,
}: {
  look: Character;
  onChange: (set: Partial<Character>) => void;
}) {
  const plain = [
    { id: 'plain', name: 'Colour', shelf: '' },
    { id: 'none', name: 'See-through', shelf: '' },
  ];
  return (
    <>
      <div className="max-w-[460px]">
        <Label>Colour</Label>
        <Swatches value={look.palette} onChange={(palette) => onChange({ palette })} />
      </div>
      <div>
        <Label>Behind the character</Label>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" role="group" aria-label="Scene">
          {[...plain, ...COVER_DESIGNS].map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={look.scene === d.id}
              onClick={() => onChange({ scene: d.id })}
              data-testid={`character-scene-${d.id}`}
              className={cn('min-w-0 rounded-xl text-start text-meta', focus)}
            >
              <span
                className={cn(
                  'relative block aspect-[2/1] overflow-hidden rounded-xl border border-border',
                  look.scene === d.id && 'ring-2 ring-accent',
                )}
              >
                <Backdrop look={{ scene: d.id, palette: look.palette }} thumb />
              </span>
              <span
                className={cn(
                  'mt-1 block truncate',
                  look.scene === d.id ? 'font-semibold text-accent' : 'text-text-muted',
                )}
              >
                {d.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
