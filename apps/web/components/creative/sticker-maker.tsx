'use client';
import * as React from 'react';
import { ArrowLeft, ImagePlus, Save, Send } from 'lucide-react';
import {
  CREATIVE_IMAGE_TYPES,
  EMOJI_EFFECTS,
  STICKER_BACKS,
  STICKER_CAPTION_MAX,
  STICKER_COLORS,
  STICKER_PALETTE,
  STICKER_SHAPES,
  STICKER_TEXT_STYLES,
  type CreativeStickerItem,
  type EmojiArtItem,
  type StickerSpec,
} from '@sampledge/contracts';
import { Button, Switch, cn, useToast } from '@sampledge/ui';
import {
  prepareStickerImage,
  type EmojiLibraryModule,
  type useCreativeItems,
} from '@/lib/creative';
import { EmojiArt } from './emoji-art';
import { StickerArt } from './sticker';

export const NEW_STICKER: StickerSpec = {
  art: { e: '🥳', s: 'anim' },
  around: [{ e: '✨', s: '3d' }],
  caption: 'Your words',
  style: 'pop',
  color: 'grape',
  back: 'burst',
  motion: 'bounce',
};
const STYLE_NAMES = {
  pop: 'Pop',
  plate: 'Label',
  bubble: 'Speech',
  neon: 'Neon',
  ribbon: 'Ribbon',
} as const;
const BACK_NAMES = {
  none: 'Nothing',
  circle: 'Circle',
  burst: 'Burst',
  rays: 'Rays',
  blob: 'Splash',
  heart: 'Heart',
  cloud: 'Cloud',
  confetti: 'Confetti',
} as const;
const SHAPE_NAMES = { free: 'As it is', rounded: 'Rounded', circle: 'Circle' } as const;

/** Makes a sticker from a photo or a 3D emoji. Photos are prepared on this device first. */
export function StickerMaker({
  start,
  editing,
  lib,
  items,
  offline,
  onDone,
  onSend,
}: {
  start: StickerSpec;
  /** Your sticker being changed, or null for a new one. */
  editing: CreativeStickerItem | null;
  lib: EmojiLibraryModule | null;
  items: Pick<ReturnType<typeof useCreativeItems>, 'save' | 'upload'>;
  offline: boolean;
  /** Back to the stickers; `saved` opens My stickers. */
  onDone: (saved: boolean) => void;
  /** Left out in the Console, where a sticker is only saved. */
  onSend?: (ref: string | null, spec: StickerSpec) => Promise<void>;
}) {
  const { toast } = useToast();
  const [spec, setSpec] = React.useState(start);
  const [photo, setPhoto] = React.useState<{ file: File; ready: Blob; url: string } | null>(null);
  const [cutOut, setCutOut] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [adding, setAdding] = React.useState<'main' | 'around'>('main');
  const [busy, setBusy] = React.useState<'send' | 'save' | null>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const set = (part: Partial<StickerSpec>) => setSpec((s) => ({ ...s, ...part }));
  React.useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const usePhoto = async (file: File, cut: boolean) => {
    try {
      const ready = await prepareStickerImage(file, cut);
      const url = URL.createObjectURL(ready);
      setPhoto({ file, ready, url });
      setSpec((s) => ({
        ...s,
        art: { img: url, shape: cut ? 'free' : 'img' in s.art ? s.art.shape : 'rounded' },
      }));
    } catch (e) {
      toast({ title: 'Can’t use that picture', description: (e as Error).message, tone: 'danger' });
    }
  };
  const emoji = React.useMemo(() => {
    if (!lib) return [];
    const list = query.trim()
      ? lib.searchEmojiLibrary(query, '3d', 48)
      : adding === 'main'
        ? lib.emojiInCategory('smileys', 'anim').slice(0, 48)
        : lib
            .searchEmojiLibrary('celebration', '3d', 24)
            .concat(lib.searchEmojiLibrary('heart', '3d', 24));
    return list.map((x): EmojiArtItem => ({ e: x.e, s: x.animated ? 'anim' : '3d' }));
  }, [lib, query, adding]);

  const finish = async (what: 'send' | 'save') => {
    setBusy(what);
    try {
      let done: StickerSpec = { ...spec, caption: spec.caption.trim() };
      if ('img' in done.art && photo?.url === done.art.img) {
        const url = await items.upload(photo.ready, photo.file.name || 'sticker.webp');
        done = { ...done, art: { ...done.art, img: url } };
        setSpec(done);
      }
      if (what === 'save') {
        await items.save(
          { kind: 'sticker', name: done.caption || 'My sticker', data: done },
          editing?.id,
        );
        onDone(true);
      } else await onSend!(null, done);
    } catch (e) {
      toast({
        title: what === 'save' ? 'Not saved' : 'Couldn’t send',
        description: (e as Error).message,
        tone: 'danger',
      });
      setBusy(null);
    }
  };

  const options = <T extends string>(
    label: string,
    ids: readonly T[],
    name: (id: T) => string,
    value: T,
    pick: (id: T) => void,
  ) => (
    <fieldset>
      <legend className="mb-1.5 text-meta font-semibold text-text-muted">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => pick(id)}
            className={cn(
              'h-8 rounded-full border px-3 text-meta font-semibold transition-colors',
              value === id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface-raised text-text-muted hover:text-text',
            )}
          >
            {name(id)}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const needsNet = 'img' in spec.art && spec.art.img.startsWith('blob:');

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row" data-testid="sticker-maker">
      <div className="flex shrink-0 flex-col items-center gap-3 border-b border-border bg-surface-raised p-4 md:w-80 md:justify-center md:border-b-0 md:border-r">
        <button
          type="button"
          onClick={() => onDone(false)}
          className="flex items-center gap-1.5 self-start text-label text-text-muted hover:text-text md:mb-auto"
        >
          <ArrowLeft className="size-4" /> Back to stickers
        </button>
        <div className="hidden md:block">
          <StickerArt spec={spec} size={248} />
        </div>
        <div className="md:hidden">
          <StickerArt spec={spec} size={140} />
        </div>
        <div className="flex w-full gap-2 md:mt-auto">
          <Button
            variant="secondary"
            className="flex-1"
            loading={busy === 'save'}
            disabled={!!busy || offline}
            onClick={() => void finish('save')}
            data-testid="maker-save"
          >
            <Save /> Save
          </Button>
          {onSend ? (
            <Button
              className="flex-1"
              loading={busy === 'send'}
              disabled={!!busy || (offline && needsNet)}
              onClick={() => void finish('send')}
              data-testid="maker-send"
            >
              <Send /> Send
            </Button>
          ) : null}
        </div>
        {offline ? <p className="text-meta text-text-muted">Saving needs a connection.</p> : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5">
        <section className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
              <ImagePlus /> Use a photo or GIF
            </Button>
            <input
              ref={picker}
              type="file"
              accept={CREATIVE_IMAGE_TYPES.join(',')}
              className="hidden"
              data-testid="maker-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void usePhoto(f, cutOut);
              }}
            />
            {photo && photo.file.type !== 'image/gif' ? (
              <label className="flex items-center gap-2 text-label text-text">
                <Switch
                  checked={cutOut}
                  onChange={(on) => {
                    setCutOut(on);
                    void usePhoto(photo.file, on);
                  }}
                  label="Remove plain background"
                />
                Remove plain background
              </label>
            ) : null}
          </div>
          {'img' in spec.art
            ? options(
                'Photo shape',
                STICKER_SHAPES,
                (x) => SHAPE_NAMES[x],
                spec.art.shape,
                (shape) =>
                  setSpec((s) => ('img' in s.art ? { ...s, art: { ...s.art, shape } } : s)),
              )
            : null}
          <div className="rounded-lg border border-border p-2.5">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {(['main', 'around'] as const).map((x) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={adding === x}
                  data-testid={`maker-${x}`}
                  onClick={() => setAdding(x)}
                  className={cn(
                    'h-8 rounded-full px-3 text-meta font-semibold',
                    adding === x
                      ? 'bg-accent-soft text-text ring-1 ring-accent'
                      : 'text-text-muted',
                  )}
                >
                  {x === 'main' ? 'Main picture' : `Around it (${spec.around.length} of 3)`}
                </button>
              ))}
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 3D emoji"
                aria-label="Search 3D emoji"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2.5 text-label text-text outline-none focus:border-accent"
              />
            </div>
            <div className="grid max-h-32 grid-cols-[repeat(auto-fill,minmax(2.6rem,1fr))] gap-1 overflow-y-auto">
              {emoji.map((x) => {
                const on =
                  adding === 'main'
                    ? 'e' in spec.art && spec.art.e === x.e
                    : spec.around.some((a) => a.e === x.e);
                return (
                  <button
                    key={x.e}
                    type="button"
                    aria-label={lib?.libraryEmoji(x.e)?.name ?? x.e}
                    aria-pressed={on}
                    onClick={() =>
                      adding === 'main'
                        ? set({ art: x })
                        : set({
                            around: on
                              ? spec.around.filter((a) => a.e !== x.e)
                              : [...spec.around, { e: x.e, s: '3d' as const }].slice(-3),
                          })
                    }
                    className={cn(
                      'flex h-10 items-center justify-center rounded-md hover:bg-surface-raised',
                      on && 'bg-accent-soft ring-1 ring-accent',
                    )}
                  >
                    <EmojiArt emoji={x.e} style="3d" size={30} />
                  </button>
                );
              })}
            </div>
          </div>
        </section>
        <label className="flex flex-col gap-1.5 text-meta font-semibold text-text-muted">
          Words
          <input
            value={spec.caption}
            onChange={(e) => set({ caption: e.target.value })}
            maxLength={STICKER_CAPTION_MAX}
            placeholder="No words"
            data-testid="maker-words"
            className="h-10 rounded-lg border border-border bg-surface px-3 text-label font-normal text-text outline-none focus:border-accent"
          />
        </label>
        {options(
          'Lettering',
          STICKER_TEXT_STYLES,
          (x) => STYLE_NAMES[x],
          spec.style,
          (style) => set({ style }),
        )}
        <fieldset>
          <legend className="mb-1.5 text-meta font-semibold text-text-muted">Colour</legend>
          <div className="flex flex-wrap gap-2.5">
            {STICKER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={STICKER_PALETTE[c].name}
                title={STICKER_PALETTE[c].name}
                aria-pressed={spec.color === c}
                onClick={() => set({ color: c })}
                className={cn(
                  'size-8 rounded-full ring-offset-2 ring-offset-surface',
                  spec.color === c && 'ring-2 ring-accent',
                )}
                style={{
                  background: `linear-gradient(135deg, ${STICKER_PALETTE[c].from}, ${STICKER_PALETTE[c].to})`,
                }}
              />
            ))}
          </div>
        </fieldset>
        {options(
          'Behind it',
          STICKER_BACKS,
          (x) => BACK_NAMES[x],
          spec.back,
          (back) => set({ back }),
        )}
        {options(
          'Movement',
          EMOJI_EFFECTS.map((x) => x.id),
          (x) => EMOJI_EFFECTS.find((e) => e.id === x)!.name,
          spec.motion,
          (motion) => set({ motion }),
        )}
      </div>
    </div>
  );
}
