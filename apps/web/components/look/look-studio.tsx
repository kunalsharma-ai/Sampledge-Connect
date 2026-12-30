'use client';
import * as React from 'react';
import {
  Check,
  Crop,
  Heart,
  ImagePlus,
  Palette,
  Pin,
  PinOff,
  Search,
  Shirt,
  Sparkles,
  Trash2,
  Type,
  UserRound,
} from 'lucide-react';
import {
  COVER_TEXT_ALIGNS,
  LOOK_FRAMES,
  LOOK_IDENTITIES,
  LOOK_MOTIONS,
  LOOK_PALETTES,
  LOOK_PALETTE_IDS,
  WARDROBE_LIMITS,
  type CoverFraming,
  type CoverLook,
  type LookPaletteId,
  type PhotoLook,
  type WardrobeItem,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn, initials, useToast } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { CropDialog } from '@/components/workspace/profile-card';
import {
  COVER_DESIGNS,
  COVER_SHELVES,
  LOOK_MOODS,
  PHOTO_DESIGNS,
  PHOTO_SHELVES,
  coverDesign,
  photoDesign,
  type CoverDesign,
  type PhotoDesign,
} from '@/lib/look/catalogue';
import { readPicture, useKeptPicture, useLook } from '@/lib/look/client';
import { frameOf } from '@/lib/look/frames';
import { coverBlob, drawCover, drawPhoto, paletteCss, photoData, svgUrl } from '@/lib/look/render';
import { scene } from '@/lib/look/scenes';
import { prepareCover, useMyProfile } from '@/lib/profile';
import { CoverEditor } from '../profile/cover-editor';
import { ProfileCover } from '../profile/profile-cover';

/**
 * Avatar & Cover Studio (docs/avatar-cover-studio.md): click your photo or cover, choose, see it
 * on your profile, apply. Nothing is sent before Apply, and the picture that is replaced goes to
 * the Wardrobe.
 */
export type LookTab = 'photo' | 'cover' | 'identity' | 'wardrobe';

const TABS: { id: LookTab; label: string; icon: React.ReactNode }[] = [
  { id: 'photo', label: 'Photo', icon: <UserRound /> },
  { id: 'cover', label: 'Cover', icon: <ImagePlus /> },
  { id: 'identity', label: 'Themes', icon: <Sparkles /> },
  { id: 'wardrobe', label: 'Wardrobe', icon: <Shirt /> },
];

type CoverDraft =
  | { kind: 'design'; look: CoverLook }
  | {
      kind: 'upload';
      blob: Blob;
      src: string;
      size: { width: number; height: number };
      framing: CoverFraming;
    };

const PAGE = 48;
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

export default function LookStudio({
  start,
  onClose,
  onOpen3d,
}: {
  start: LookTab;
  onClose: () => void;
  /** The 3D Avatar Studio, where it is switched on. */
  onOpen3d?: () => void;
}) {
  const me = useMyProfile();
  const look = useLook();
  const { toast } = useToast();
  const p = me.data;
  const name = p?.displayName ?? '';
  const [tab, setTab] = React.useState<LookTab>(start);
  const [styling, setStyling] = React.useState(false);
  const [photo, setPhoto] = React.useState<PhotoLook | null>(null);
  const [upload, setUpload] = React.useState<string | null>(null);
  const [cover, setCover] = React.useState<CoverDraft | null>(null);
  const [crop, setCrop] = React.useState<string | null>(null);
  const [framing, setFraming] = React.useState<{
    src: string;
    size: { width: number; height: number };
    blob: Blob | null;
    initial: CoverFraming | null;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const photoFile = React.useRef<HTMLInputElement>(null);
  const coverFile = React.useRef<HTMLInputElement>(null);
  const dirty = !!photo || !!cover;
  const fail = (title: string, e: unknown) =>
    toast({ title, description: (e as Error).message, tone: 'danger' });

  // ── the live preview: the same canvases that Apply sends ──
  const [photoShot, setPhotoShot] = React.useState<HTMLCanvasElement | null>(null);
  const [coverShot, setCoverShot] = React.useState<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    if (!photo) return setPhotoShot(null);
    let on = true;
    drawPhoto(photo, { name, upload })
      .then((c) => on && setPhotoShot(c))
      .catch((e) => on && fail('That design could not be drawn', e));
    return () => void (on = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, upload, name]);
  const coverLook = cover?.kind === 'design' ? cover.look : null;
  React.useEffect(() => {
    if (!coverLook) return setCoverShot(null);
    let on = true;
    const t = setTimeout(
      () =>
        void drawCover(coverLook)
          .then((c) => on && setCoverShot(c))
          .catch((e) => on && fail('That cover could not be drawn', e)),
      60,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverLook]);
  const photoSrc = React.useMemo(() => photoShot?.toDataURL('image/webp', 0.9), [photoShot]);
  const coverSrc = React.useMemo(() => coverShot?.toDataURL('image/jpeg', 0.85), [coverShot]);

  const chosen = photo ?? look.data?.photo ?? null;
  const choose = (d: PhotoDesign) =>
    setPhoto({
      design: d.id,
      palette: d.palette,
      frame: chosen?.frame ?? 'none',
      motion: d.motion !== 'none' ? d.motion : (chosen?.motion ?? 'none'),
    });
  const useInitials = () =>
    setPhoto({
      design: 'initials',
      palette: chosen?.palette ?? 'blue',
      frame: chosen?.frame ?? 'none',
      motion: chosen?.motion ?? 'none',
    });

  /** A frame, colour or movement on whatever the photo is now. */
  const style = async (set: Partial<Omit<PhotoLook, 'design'>>) => {
    if (photo) return setPhoto({ ...photo, ...set });
    const now = look.data?.photo;
    if (now && now.design !== 'upload') return setPhoto({ ...now, ...set });
    const plain = { palette: 'blue', frame: 'none', motion: 'none', ...now } as const;
    if (!p?.avatarUrl) return setPhoto({ ...plain, design: 'initials', ...set });
    if (now && now.frame !== 'none')
      return toast({
        title: 'Choose your photo again',
        description: 'This photo already has a frame drawn on it. Upload it again to change that.',
      });
    try {
      setUpload(await readPicture(avatarUrl(p.avatarUrl)!));
      setPhoto({ ...plain, design: 'upload', ...set });
    } catch (e) {
      fail('Your photo could not be opened', e);
    }
  };

  const pickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type))
      return toast({ title: 'Choose a JPG, PNG or WebP picture', tone: 'danger' });
    setCrop(URL.createObjectURL(f));
  };
  const pickCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type))
      return toast({ title: 'Choose a JPG, PNG or WebP picture', tone: 'danger' });
    try {
      const r = await prepareCover(f);
      setFraming({ src: URL.createObjectURL(r.blob), size: r, blob: r.blob, initial: null });
    } catch (err) {
      fail('That picture can’t be used', err);
    }
  };
  const reposition = () => {
    if (cover?.kind === 'upload')
      return setFraming({ ...cover, initial: cover.framing, blob: cover.blob });
    const f = p?.bannerFraming;
    if (p?.bannerUrl && f)
      setFraming({
        src: avatarUrl(p.bannerUrl)!,
        size: { width: f.width, height: f.height },
        blob: null,
        initial: { x: f.x, y: f.y, zoom: f.zoom, fit: f.fit },
      });
  };
  const framed = async (f: CoverFraming) => {
    if (!framing) return;
    if (framing.blob) {
      setCover({ kind: 'upload', blob: framing.blob, src: framing.src, size: framing.size, framing: f }); // prettier-ignore
      return setFraming(null);
    }
    setBusy(true);
    try {
      await me.frameBanner(f);
      setFraming(null);
      toast({ title: 'Cover position saved', tone: 'success' });
    } catch (e) {
      fail('Not saved', e);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPhoto(null);
    setUpload(null);
    setCover(null);
  };
  const apply = async () => {
    setBusy(true);
    try {
      if (photo) {
        await me.setAvatar(photoData(await drawPhoto(photo, { name, upload })), photo);
        setPhoto(null);
        setUpload(null);
      }
      if (cover) {
        if (cover.kind === 'upload') await me.uploadBanner(cover.blob, cover.framing);
        else
          await me.uploadBanner(
            await coverBlob(await drawCover(cover.look)),
            { x: 50, y: 50, zoom: 1, fit: 'cover' },
            cover.look,
          );
        setCover(null);
      }
      toast({ title: 'Your profile is updated', tone: 'success' });
      onClose();
    } catch (e) {
      // What was saved stays saved; the rest is still here to try again.
      fail('Not saved', e);
      void look.reload();
    } finally {
      setBusy(false);
    }
  };
  const close = () => (busy ? undefined : dirty && !leaving ? setLeaving(true) : onClose());
  React.useEffect(() => setLeaving(false), [photo, cover, tab]);

  const motionId = chosen?.motion ?? 'none';
  const uploaded = cover?.kind === 'upload' ? cover : null;
  const preview = (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-surface"
      data-testid="look-preview"
    >
      <ProfileCover
        url={uploaded?.src ?? coverSrc ?? avatarUrl(p?.bannerUrl)}
        framing={
          uploaded
            ? { ...uploaded.framing, ...uploaded.size }
            : coverSrc
              ? { x: 50, y: 50, zoom: 1, fit: 'cover', width: 1500, height: 500 }
              : p?.bannerFraming
        }
        seed={name + (p?.userId ?? '')}
        rounded={false}
        className="aspect-auto h-[72px] md:h-[104px]"
      />
      <div className="flex items-end gap-3 px-3 pb-3 md:flex-col md:items-center md:gap-1.5 md:text-center">
        <span
          className={cn(
            'relative -mt-8 grid size-[76px] shrink-0 place-items-center overflow-hidden rounded-full border-[3px] border-surface bg-surface md:-mt-14 md:size-[124px]',
            motionId !== 'none' && `sc-look-${motionId}`,
          )}
        >
          <Face src={photoSrc ?? avatarUrl(p?.avatarUrl)} name={name} />
        </span>
        <span className="min-w-0 flex-1 pt-1.5 md:w-full md:pt-0">
          <span className="block truncate font-display text-h3 font-extrabold text-text">
            {name}
          </span>
          <span className="block text-meta text-text-muted" role="status">
            {dirty ? 'Preview. Not saved yet.' : 'How your profile looks now'}
          </span>
        </span>
      </div>
    </div>
  );

  const styleReady = tab === 'photo' || tab === 'cover';
  const styles =
    tab === 'photo' ? (
      <PhotoStyle
        now={chosen}
        colours={!!chosen && chosen.design !== 'upload'}
        onChange={(s) => void style(s)}
      />
    ) : tab === 'cover' ? (
      <CoverStyle
        draft={cover}
        canMove={cover?.kind === 'upload' || (!cover && !!p?.bannerUrl)}
        name={name}
        onLook={(l) => setCover({ kind: 'design', look: l })}
        onReposition={reposition}
      />
    ) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent
        title="Avatar & Cover Studio"
        titleClassName="shrink-0 px-4 pt-3.5 pe-14 font-display text-h3 font-extrabold md:px-6 md:pt-5 md:text-h2"
        className="flex h-[100dvh] max-h-[100dvh] w-screen flex-col overflow-hidden rounded-none p-0 md:h-[min(820px,calc(100dvh-2rem))] md:w-[min(1160px,calc(100vw-2rem))] md:rounded-3xl"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
        data-testid="look-studio"
      >
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[300px_minmax(0,1fr)] md:grid-rows-1">
          <aside className="min-h-0 px-4 pb-2 md:overflow-y-auto md:px-6 md:pb-5">
            {preview}
            {styles ? <div className="mt-4 hidden md:block">{styles}</div> : null}
          </aside>
          <section className="flex min-h-0 flex-col md:border-s md:border-border">
            <div
              role="tablist"
              aria-label="What to change"
              className="flex shrink-0 gap-1 px-4 pb-2 md:px-5"
            >
              {TABS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  onClick={() => (setTab(x.id), setStyling(false))}
                  data-testid={`look-tab-${x.id}`}
                  className={cn(
                    'flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1.5 text-label transition-colors md:flex-none md:px-4 [&>svg]:size-4 [&>svg]:shrink-0 max-[420px]:[&>svg]:hidden',
                    focus,
                    tab === x.id
                      ? 'bg-accent font-semibold text-accent-fg'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  {x.icon}
                  <span className="truncate">{x.label}</span>
                </button>
              ))}
            </div>
            {styleReady ? (
              <div className="flex shrink-0 gap-2 px-4 pb-2 md:hidden">
                <Chip on={!styling} onClick={() => setStyling(false)}>
                  Designs
                </Chip>
                <Chip on={styling} onClick={() => setStyling(true)}>
                  <Palette className="size-3.5" aria-hidden />
                  {tab === 'photo' ? 'Colour, frame, movement' : 'Colour, text, position'}
                </Chip>
              </div>
            ) : null}
            {styling && styles ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 md:hidden">{styles}</div>
            ) : null}
            <div
              className={cn('min-h-0 flex-1 flex-col', styling ? 'hidden md:flex' : 'flex')}
              role="tabpanel"
              aria-label={TABS.find((x) => x.id === tab)!.label}
            >
              {tab === 'photo' ? (
                <PhotoShelves
                  name={name}
                  chosen={chosen?.design ?? null}
                  favourites={look.data?.favourites ?? []}
                  recent={look.data?.recent ?? []}
                  onChoose={choose}
                  onFavourite={(id, on) =>
                    void look.favourite(id, on).catch((e) => fail('Not saved', e))
                  }
                  onUpload={() => photoFile.current?.click()}
                  onInitials={useInitials}
                  onOpen3d={onOpen3d}
                />
              ) : tab === 'cover' ? (
                <CoverShelves
                  chosen={coverLook?.design ?? (cover ? null : (look.data?.cover?.design ?? null))}
                  onChoose={(d) =>
                    setCover({
                      kind: 'design',
                      look: {
                        design: d.id,
                        palette: d.palette,
                        text: coverLook?.text ?? null,
                        align: coverLook?.align ?? 'left',
                      },
                    })
                  }
                  onUpload={() => coverFile.current?.click()}
                />
              ) : tab === 'identity' ? (
                <Identities
                  base={chosen}
                  name={name}
                  onChoose={(t) => {
                    // Your own uploaded photo stays yours: the theme goes on the cover then.
                    const own = chosen?.design === 'upload' || (!chosen && !!p?.avatarUrl);
                    if (!own || photo?.design === 'upload')
                      setPhoto({
                        design: chosen?.design ?? 'initials',
                        palette: t.palette,
                        frame: t.frame,
                        motion: t.motion,
                      });
                    else void style({ palette: t.palette, frame: t.frame, motion: t.motion });
                    setCover({
                      kind: 'design',
                      look: { design: t.cover, palette: t.palette, text: null, align: 'left' },
                    });
                  }}
                />
              ) : (
                <Wardrobe
                  look={look}
                  onWorn={async (kind) => {
                    if (kind === 'photo') setPhoto(null);
                    else setCover(null);
                    // The preview above shows it at once.
                    await me.reload();
                  }}
                  onError={(e) => fail('Not saved', e)}
                />
              )}
            </div>
          </section>
        </div>
        <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-surface px-4 py-3 md:px-6">
          {leaving ? (
            <>
              <p className="min-w-0 flex-1 text-label text-text" role="alert">
                Leave without applying?
              </p>
              <Button variant="secondary" onClick={() => setLeaving(false)}>
                Keep editing
              </Button>
              <Button variant="danger" onClick={onClose} data-testid="look-leave">
                Leave
              </Button>
            </>
          ) : (
            <>
              <p className="hidden min-w-0 flex-1 text-meta text-text-muted sm:block">
                Your old photo and cover are kept in your Wardrobe.
              </p>
              <Button
                variant="ghost"
                className="ms-auto"
                onClick={reset}
                disabled={!dirty || busy}
                data-testid="look-reset"
              >
                Reset
              </Button>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                {dirty ? 'Cancel' : 'Close'}
              </Button>
              <Button
                onClick={() => void apply()}
                disabled={!dirty || !p}
                loading={busy}
                data-testid="look-apply"
              >
                Apply
              </Button>
            </>
          )}
        </footer>
        <input
          ref={photoFile}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Choose a photo"
          tabIndex={-1}
          onChange={pickPhoto}
          data-testid="look-photo-file"
        />
        <input
          ref={coverFile}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Choose a cover picture"
          tabIndex={-1}
          onChange={(e) => void pickCover(e)}
          data-testid="look-cover-file"
        />
        <CropDialog
          src={crop}
          onClose={() => {
            if (crop) URL.revokeObjectURL(crop);
            setCrop(null);
          }}
          onDone={(d) => {
            setUpload(d);
            setPhoto({
              design: 'upload',
              palette: chosen?.palette ?? 'blue',
              frame: chosen?.frame ?? 'none',
              motion: chosen?.motion ?? 'none',
            });
          }}
        />
        <CoverEditor
          open={!!framing}
          src={framing?.src ?? null}
          size={framing?.size ?? null}
          initial={framing?.initial}
          busy={busy}
          saveLabel={framing?.blob ? 'Use this cover' : undefined}
          onCancel={() => setFraming(null)}
          onSave={(f) => void framed(f)}
          onPickAnother={() => coverFile.current?.click()}
        />
      </DialogContent>
    </Dialog>
  );
}

function Face({ src, name }: { src: string | null | undefined; name: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-full rounded-full object-cover" />
  ) : (
    <span
      className="grid size-full place-items-center rounded-full font-display text-h2 font-extrabold text-white"
      style={{ background: paletteCss('blue') }}
    >
      {initials(name)}
    </span>
  );
}

function Chip({
  on,
  children,
  ...rest
}: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...rest}
      className={cn(
        'flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-label transition-colors',
        focus,
        on
          ? 'border-accent bg-accent-soft font-semibold text-accent'
          : 'border-border text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}

/** A row that scrolls sideways inside itself, never the page. */
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div
    role="group"
    aria-label={label}
    className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-2.5 pt-0.5 [scrollbar-width:thin] md:px-5"
  >
    {children}
  </div>
);

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-1.5 text-label font-semibold text-text">{children}</p>
);

function Swatches({
  value,
  onChange,
}: {
  value: LookPaletteId | null;
  onChange: (p: LookPaletteId) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-2" role="group" aria-label="Colour">
      {LOOK_PALETTE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-label={id}
          title={id}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'grid h-9 place-items-center rounded-xl text-white ring-offset-2 ring-offset-surface',
            focus,
            value === id && 'ring-2 ring-accent',
          )}
          style={{ background: paletteCss(id) }}
        >
          {value === id ? <Check className="size-4 drop-shadow" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}

function PhotoStyle({
  now,
  colours,
  onChange,
}: {
  now: PhotoLook | null;
  colours: boolean;
  onChange: (s: Partial<Omit<PhotoLook, 'design'>>) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {colours ? (
        <div>
          <Label>Colour</Label>
          <Swatches value={now?.palette ?? null} onChange={(palette) => onChange({ palette })} />
        </div>
      ) : null}
      <div>
        <Label>Frame</Label>
        <div
          className="grid grid-cols-5 gap-x-1 gap-y-2 md:grid-cols-4"
          role="group"
          aria-label="Frame"
        >
          {LOOK_FRAMES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={(now?.frame ?? 'none') === f.id}
              onClick={() => onChange({ frame: f.id })}
              data-testid={`look-frame-${f.id}`}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] leading-4 text-text-muted hover:bg-surface-raised',
                focus,
                (now?.frame ?? 'none') === f.id &&
                  'bg-accent-soft font-semibold text-accent ring-1 ring-accent',
              )}
            >
              <span
                className="grid size-9 place-items-center overflow-hidden rounded-full"
                style={{ background: LOOK_PALETTES[now?.palette ?? 'blue'][0] }}
              >
                {f.id === 'none' ? null : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={svgUrl(frameOf(f.id)!.svg)} alt="" className="size-full" />
                )}
              </span>
              <span className="max-w-full truncate">{f.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <Label>Movement</Label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Movement">
          {LOOK_MOTIONS.map((m) => (
            <Chip
              key={m.id}
              on={(now?.motion ?? 'none') === m.id}
              onClick={() => onChange({ motion: m.id })}
              data-testid={`look-motion-${m.id}`}
            >
              {m.name}
            </Chip>
          ))}
        </div>
        <p className="mt-1.5 text-meta text-text-muted">
          It moves on your profile page. In chats and lists it stays still.
        </p>
      </div>
    </div>
  );
}

function CoverStyle({
  draft,
  canMove,
  name,
  onLook,
  onReposition,
}: {
  draft: CoverDraft | null;
  canMove: boolean;
  name: string;
  onLook: (l: CoverLook) => void;
  onReposition: () => void;
}) {
  const look = draft?.kind === 'design' ? draft.look : null;
  const drawn = look ? !coverDesign(look.design)?.photo : false;
  return (
    <div className="flex flex-col gap-4">
      {canMove ? (
        <Button variant="secondary" onClick={onReposition} data-testid="look-reposition">
          <Crop /> Move and zoom
        </Button>
      ) : null}
      {look ? (
        <>
          {drawn ? (
            <div>
              <Label>Colour</Label>
              <Swatches value={look.palette} onChange={(palette) => onLook({ ...look, palette })} />
            </div>
          ) : null}
          <div>
            <Label>Words on the cover</Label>
            <Input
              value={look.text ?? ''}
              maxLength={40}
              placeholder="Your name or a short line"
              aria-label="Words on the cover"
              onChange={(e) => onLook({ ...look, text: e.target.value.trimStart() || null })}
              data-testid="look-cover-text"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {look.text ? (
                COVER_TEXT_ALIGNS.map((a) => (
                  <Chip key={a} on={look.align === a} onClick={() => onLook({ ...look, align: a })}>
                    {{ left: 'Left', center: 'Centre', right: 'Right' }[a]}
                  </Chip>
                ))
              ) : (
                <Chip on={false} onClick={() => onLook({ ...look, text: name.slice(0, 40) })}>
                  <Type className="size-3.5" aria-hidden /> Add my name
                </Chip>
              )}
            </div>
          </div>
        </>
      ) : (
        <p className="text-meta text-text-muted">
          Choose a design to change its colours or to write on it.
        </p>
      )}
    </div>
  );
}

const drawn = new Map<string, string>();
const thumbOf = (id: string, make: () => string) => {
  let u = drawn.get(id);
  if (!u) drawn.set(id, (u = svgUrl(make())));
  return u;
};

const DesignFace = React.memo(function DesignFace({ d }: { d: PhotoDesign }) {
  const art = d.art;
  return (
    <span
      className="relative block aspect-square w-full overflow-hidden rounded-full"
      style={{ background: paletteCss(d.palette) }}
    >
      {art.kind === 'stack' ? (
        art.src.map((s, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={i}
            src={s}
            alt=""
            loading="lazy"
            decoding="async"
            className={
              [
                'absolute left-[21%] top-[27%] z-[1] w-[58%]',
                'absolute left-[12%] top-[12%] w-[30%]',
                'absolute left-[60%] top-[14%] w-[27%]',
              ][i]
            }
          />
        ))
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={art.kind === 'image' ? art.src : thumbOf(d.id, art.svg)}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute"
          style={
            art.kind === 'image' && art.inset
              ? { inset: `${art.inset * 100}%`, width: `${100 - art.inset * 200}%` }
              : { inset: 0, width: '100%', height: '100%' }
          }
        />
      )}
    </span>
  );
});

type Shelf = (typeof PHOTO_SHELVES)[number]['id'] | 'all' | 'favourites' | 'recent';

/** All: a few of each kind in turn, so the first screen shows what there is. */
const MIXED: PhotoDesign[] = (() => {
  const by = PHOTO_SHELVES.map((s) => PHOTO_DESIGNS.filter((d) => d.shelf === s.id));
  const out: PhotoDesign[] = [];
  for (let i = 0; out.length < PHOTO_DESIGNS.length; i++)
    for (const list of by) if (list[i]) out.push(list[i]!);
  return out;
})();

function PhotoShelves({
  name,
  chosen,
  favourites,
  recent,
  onChoose,
  onFavourite,
  onUpload,
  onInitials,
  onOpen3d,
}: {
  name: string;
  chosen: string | null;
  favourites: string[];
  recent: string[];
  onChoose: (d: PhotoDesign) => void;
  onFavourite: (id: string, on: boolean) => void;
  onUpload: () => void;
  onInitials: () => void;
  onOpen3d?: () => void;
}) {
  const [shelf, setShelf] = React.useState<Shelf>('all');
  const [q, setQ] = React.useState('');
  const [mood, setMood] = React.useState('');
  const [colour, setColour] = React.useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = React.useMemo(() => {
    const from =
      shelf === 'all'
        ? MIXED
        : shelf === 'favourites' || shelf === 'recent'
          ? (shelf === 'recent' ? recent : favourites).flatMap((id) => photoDesign(id) ?? [])
          : PHOTO_DESIGNS.filter((d) => d.shelf === shelf);
    return from.filter(
      (d) =>
        (!mood || d.mood === mood) &&
        (!colour || d.palette === colour) &&
        words.every((w) => `${d.name} ${d.shelf} ${d.mood} ${d.palette}`.toLowerCase().includes(w)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelf, q, mood, colour, favourites, recent]);
  const plain = shelf === 'all' && !words.length && !mood && !colour;
  const select =
    'h-10 min-w-0 rounded-md border border-border bg-surface px-2 text-label capitalize text-text';
  return (
    <>
      <div className="flex shrink-0 gap-2 px-4 pb-2.5 md:px-5">
        <span className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search"
            aria-label="Search designs"
            className="ps-9"
            data-testid="look-search"
          />
        </span>
        <select
          className={cn(select, focus)}
          value={mood}
          onChange={(e) => setMood(e.target.value)}
          aria-label="Mood"
        >
          <option value="">Mood</option>
          {LOOK_MOODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          className={cn(select, focus)}
          value={colour}
          onChange={(e) => setColour(e.target.value)}
          aria-label="Colour of the design"
        >
          <option value="">Colour</option>
          {LOOK_PALETTE_IDS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <Row label="Collections">
        {(
          [
            { id: 'all', name: 'All' },
            ...PHOTO_SHELVES,
            { id: 'favourites', name: 'Favourites' },
            { id: 'recent', name: 'Recent' },
          ] as { id: Shelf; name: string }[]
        ).map((s) => (
          <Chip
            key={s.id}
            on={shelf === s.id}
            onClick={() => setShelf(s.id)}
            data-testid={`look-shelf-${s.id}`}
          >
            {s.name}
          </Chip>
        ))}
      </Row>
      <Paged
        key={`${shelf}|${q}|${mood}|${colour}`}
        items={list}
        className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-x-3 gap-y-3.5 md:grid-cols-[repeat(auto-fill,minmax(104px,1fr))]"
        empty={
          shelf === 'favourites' && !favourites.length
            ? 'Press the heart on a design to keep it here.'
            : shelf === 'recent' && !recent.length
              ? 'The designs you use show here.'
              : 'No design matches. Try another word.'
        }
        before={
          plain ? (
            <>
              <Tile label="Upload photo" onClick={onUpload} testId="look-upload-photo">
                <span className="grid aspect-square w-full place-items-center rounded-full border-2 border-dashed border-accent bg-accent-soft text-accent">
                  <ImagePlus className="size-7" aria-hidden />
                </span>
              </Tile>
              <Tile
                label="My initials"
                onClick={onInitials}
                on={chosen === 'initials'}
                testId="look-initials"
              >
                <span
                  className="grid aspect-square w-full place-items-center rounded-full font-display text-[26px] font-extrabold text-white"
                  style={{ background: paletteCss('blue') }}
                >
                  {initials(name)}
                </span>
              </Tile>
              {onOpen3d ? (
                <Tile label="3D Avatar Studio" onClick={onOpen3d} testId="look-open-3d">
                  <span
                    className="grid aspect-square w-full place-items-center rounded-full font-display text-[24px] font-extrabold text-white"
                    style={{ background: paletteCss('violet') }}
                  >
                    3D
                  </span>
                </Tile>
              ) : null}
            </>
          ) : null
        }
      >
        {(d) => {
          const fav = favourites.includes(d.id);
          return (
            <div key={d.id} className="relative">
              <Tile
                label={d.name}
                onClick={() => onChoose(d)}
                on={chosen === d.id}
                testId={`look-design-${d.id}`}
              >
                <DesignFace d={d} />
              </Tile>
              <button
                type="button"
                aria-label={
                  fav ? `Remove ${d.name} from favourites` : `Add ${d.name} to favourites`
                }
                aria-pressed={fav}
                onClick={() => onFavourite(d.id, !fav)}
                className={cn(
                  'absolute -end-1 -top-1 grid size-8 place-items-center rounded-full border border-border bg-surface shadow-sm',
                  focus,
                  fav ? 'text-danger' : 'text-text-subtle hover:text-danger',
                )}
              >
                <Heart className={cn('size-3.5', fav && 'fill-current')} aria-hidden />
              </button>
            </div>
          );
        }}
      </Paged>
    </>
  );
}

function Tile({
  label,
  on,
  onClick,
  testId,
  children,
}: {
  label: string;
  on?: boolean;
  onClick: () => void;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!on}
      data-testid={testId}
      className={cn('group block w-full rounded-2xl text-center', focus)}
    >
      <span
        className={cn(
          'block rounded-full p-[3px] transition-transform motion-safe:group-hover:scale-[1.04]',
          on && 'ring-[3px] ring-accent',
        )}
      >
        {children}
      </span>
      <span
        className={cn(
          'mt-1 line-clamp-2 px-0.5 text-meta',
          on ? 'font-semibold text-accent' : 'text-text-muted',
        )}
      >
        {label}
      </span>
    </button>
  );
}

/** Long shelves are drawn a page at a time, the next one when the end comes into view. */
function Paged<T>({
  items,
  children,
  before,
  empty,
  className,
}: {
  items: readonly T[];
  children: (item: T) => React.ReactNode;
  before?: React.ReactNode;
  empty: string;
  className: string;
}) {
  const [shown, setShown] = React.useState(PAGE);
  const end = React.useRef<HTMLDivElement>(null);
  const more = shown < items.length;
  React.useEffect(() => {
    if (!more || !end.current) return;
    const o = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && setShown((n) => n + PAGE),
      { rootMargin: '300px' },
    );
    o.observe(end.current);
    return () => o.disconnect();
  }, [more, shown]);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2 md:px-5">
      {items.length || before ? (
        <div className={className}>
          {before}
          {items.slice(0, shown).map(children)}
        </div>
      ) : null}
      {items.length ? null : (
        <p className="py-10 text-center text-label text-text-muted">{empty}</p>
      )}
      {more ? <div ref={end} className="h-4" /> : null}
    </div>
  );
}

function CoverShelves({
  chosen,
  onChoose,
  onUpload,
}: {
  chosen: string | null;
  onChoose: (d: CoverDesign) => void;
  onUpload: () => void;
}) {
  const [shelf, setShelf] = React.useState<string>('All');
  const list = COVER_DESIGNS.filter((d) => shelf === 'All' || d.shelf === shelf);
  return (
    <>
      <Row label="Cover collections">
        {['All', ...COVER_SHELVES].map((s) => (
          <Chip key={s} on={shelf === s} onClick={() => setShelf(s)}>
            {s}
          </Chip>
        ))}
      </Row>
      <Paged
        key={shelf}
        items={list}
        empty=""
        className="grid grid-cols-2 gap-3 lg:grid-cols-3"
        before={
          <CoverTile label="Upload picture" onClick={onUpload} testId="look-upload-cover">
            <span className="grid aspect-[3/1] w-full place-items-center rounded-xl border-2 border-dashed border-accent bg-accent-soft text-accent">
              <ImagePlus className="size-6" aria-hidden />
            </span>
          </CoverTile>
        }
      >
        {(d) => (
          <CoverTile
            key={d.id}
            label={d.name}
            on={chosen === d.id}
            onClick={() => onChoose(d)}
            testId={`look-cover-${d.id}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={d.thumb ?? thumbOf(`cover-${d.id}`, () => scene(d.id, d.palette))}
              alt=""
              loading="lazy"
              decoding="async"
              className="aspect-[3/1] w-full rounded-xl object-cover"
            />
          </CoverTile>
        )}
      </Paged>
    </>
  );
}

function CoverTile({ label, on, onClick, testId, children }: React.ComponentProps<typeof Tile>) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!on}
      data-testid={testId}
      className={cn('block w-full rounded-xl text-start', focus)}
    >
      <span
        className={cn(
          'block rounded-xl ring-offset-2 ring-offset-surface',
          on && 'ring-[3px] ring-accent',
        )}
      >
        {children}
      </span>
      <span
        className={cn(
          'mt-1.5 block truncate text-meta',
          on ? 'font-semibold text-accent' : 'text-text-muted',
        )}
      >
        {label}
      </span>
    </button>
  );
}

type Identity = (typeof LOOK_IDENTITIES)[number];
function Identities({
  base,
  name,
  onChoose,
}: {
  base: PhotoLook | null;
  name: string;
  onChoose: (t: Identity) => void;
}) {
  const [on, setOn] = React.useState<string | null>(null);
  const design = base ? photoDesign(base.design) : null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1 md:px-5">
      <p className="mb-3 text-label font-normal text-text-muted">
        A cover, colour, frame and movement that go together. Your picture, name and details stay
        the same.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {LOOK_IDENTITIES.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={on === t.id}
            onClick={() => (setOn(t.id), onChoose(t))}
            data-testid={`look-identity-${t.id}`}
            className={cn(
              'overflow-hidden rounded-2xl border bg-surface pb-2.5 text-center transition-shadow hover:shadow-md',
              focus,
              on === t.id ? 'border-accent ring-2 ring-accent' : 'border-border',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbOf(`cover-${t.cover}-${t.palette}`, () => scene(t.cover, t.palette))}
              alt=""
              className="aspect-[3/1] w-full object-cover"
            />
            <span
              className="relative mx-auto -mt-7 block size-14 overflow-hidden rounded-full border-2 border-surface"
              style={{ background: LOOK_PALETTES[t.palette][0] }}
            >
              <span className="absolute inset-[9%] block">
                {design ? (
                  <DesignFace d={{ ...design, palette: t.palette }} />
                ) : (
                  <span
                    className="grid size-full place-items-center rounded-full text-label font-extrabold text-white"
                    style={{ background: paletteCss(t.palette) }}
                  >
                    {initials(name)}
                  </span>
                )}
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={svgUrl(frameOf(t.frame)!.svg)} alt="" className="absolute inset-0" />
            </span>
            <span className="mt-1.5 block truncate px-2 text-label font-semibold text-text">
              {t.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Wardrobe({
  look,
  onWorn,
  onError,
}: {
  look: ReturnType<typeof useLook>;
  onWorn: (kind: WardrobeItem['kind']) => Promise<void>;
  onError: (e: unknown) => void;
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };
  if (!look.data)
    return <p className="p-8 text-center text-label text-text-muted">{look.error ?? 'Loading…'}</p>;
  const items = look.data.wardrobe;
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1 md:px-5"
      data-testid="look-wardrobe"
    >
      <p className="mb-3 text-label font-normal text-text-muted">
        The photos and covers you used before. Only you can see them. The last{' '}
        {WARDROBE_LIMITS.photo} photos and {WARDROBE_LIMITS.cover} covers are kept; pin one to keep
        it longer.
      </p>
      {items.length ? null : (
        <p className="py-10 text-center text-label text-text-muted">
          Nothing here yet. When you change your photo or cover, the old one comes here.
        </p>
      )}
      {(['photo', 'cover'] as const).map((kind) => {
        const list = items.filter((i) => i.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind} className="mb-6">
            <h3 className="mb-2 font-display text-h3 font-extrabold text-text">
              {kind === 'photo' ? 'Photos' : 'Covers'}
            </h3>
            <ul
              className={cn(
                'grid gap-3',
                kind === 'photo' ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'sm:grid-cols-2',
              )}
            >
              {list.map((i) => (
                <Kept
                  key={i.id}
                  item={i}
                  busy={busy === i.id}
                  onWear={() =>
                    void run(i.id, async () => {
                      await look.wear(i.id);
                      await onWorn(i.kind);
                    })
                  }
                  onPin={() => void run(i.id, () => look.update(i.id, { pinned: !i.pinned }))}
                  onDelete={() => void run(i.id, () => look.remove(i.id))}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Kept({
  item,
  busy,
  onWear,
  onPin,
  onDelete,
}: {
  item: WardrobeItem;
  busy: boolean;
  onWear: () => void;
  onPin: () => void;
  onDelete: () => void;
}) {
  const src = useKeptPicture(item.id);
  const [sure, setSure] = React.useState(false);
  const design =
    item.kind === 'photo'
      ? photoDesign(item.photo?.design ?? '')?.name
      : coverDesign(item.cover?.design ?? '')?.name;
  const label =
    item.name ?? design ?? (item.photo?.design === 'initials' ? 'My initials' : 'My picture');
  const icon = 'grid size-9 shrink-0 place-items-center rounded-lg hover:bg-surface-raised';
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-border p-2.5">
      <span
        className={cn(
          'block overflow-hidden bg-surface-sunken',
          item.kind === 'photo' ? 'mx-auto size-24 rounded-full' : 'aspect-[3/1] w-full rounded-xl',
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} className="size-full object-cover" />
        ) : null}
      </span>
      <span className="truncate text-center text-meta text-text-muted">
        {label} ·{' '}
        {new Date(item.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
      </span>
      {sure ? (
        <span className="flex items-center gap-1.5">
          <Button size="sm" variant="danger" className="flex-1" onClick={onDelete} loading={busy}>
            Delete
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSure(false)}>
            Keep
          </Button>
        </span>
      ) : (
        <span className="flex items-center gap-0.5">
          <Button size="sm" className="min-w-0 flex-1" onClick={onWear} loading={busy}>
            Use
          </Button>
          <button
            type="button"
            className={cn(icon, focus, item.pinned ? 'text-accent' : 'text-text-muted')}
            aria-label={item.pinned ? `Unpin ${label}` : `Pin ${label}`}
            aria-pressed={item.pinned}
            onClick={onPin}
          >
            {item.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </button>
          <button
            type="button"
            className={cn(icon, focus, 'text-text-muted hover:text-danger')}
            aria-label={`Delete ${label}`}
            onClick={() => setSure(true)}
          >
            <Trash2 className="size-4" />
          </button>
        </span>
      )}
    </li>
  );
}
