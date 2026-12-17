'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Download,
  Layers,
  Palette,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  SkipBack,
  Sparkles,
  Sticker,
  Type,
  Undo2,
  Wand2,
  X,
  Image as ImageIcon,
  Copy,
  Trash2,
  LayoutTemplate,
} from 'lucide-react';
import {
  STUDIO_ASPECT_INFO,
  STUDIO_TEMPLATES,
  StudioDesignSchema,
  studioLayerId,
  studioSize,
  studioTextLayer,
  type SavedStudioDesign,
  type StudioAspect,
  type StudioDesign,
  type StudioLayer,
} from '@sampledge/contracts';
import {
  contrastRatio,
  createSurface,
  exportGif,
  exportImage,
  exportVideo,
  fillAverage,
  prefersReducedMotion,
  videoType,
  type Surface,
} from '@sampledge/text-studio';
import { Button, cn, useToast } from '@sampledge/ui';
import { useStudioApi, useStudioDesigns, useStudioPrefs, useStudioRights } from '@/lib/studio';
import {
  AnimatePanel,
  BackgroundPanel,
  LayersPanel,
  StickersPanel,
  StylePanel,
  TemplatesPanel,
  TextPanel,
} from './studio-panels';
import { Chip } from './studio-controls';

const PANELS = [
  ['templates', 'Templates', LayoutTemplate],
  ['text', 'Text', Type],
  ['style', 'Colour', Palette],
  ['animate', 'Animate', Wand2],
  ['background', 'Background', ImageIcon],
  ['stickers', 'Stickers', Sticker],
  ['layers', 'Layers', Layers],
] as const;
type PanelId = (typeof PANELS)[number][0];

/** Panels open on the first text box, so Text/Colour/Animate never start empty. */
const firstText = (d: StudioDesign) => d.layers.find((l) => l.kind === 'text')?.id ?? null;

export const blankDesign = (): StudioDesign =>
  StudioDesignSchema.parse(STUDIO_TEMPLATES.find((t) => t.id === 'gradient-hello')!.design);

/** Re-centre layers when the canvas changes shape, so nothing falls off the edge. */
function reshape(d: StudioDesign, aspect: StudioAspect): StudioDesign {
  const from = studioSize(d);
  const next = { ...d, aspect };
  const to = studioSize(next);
  const k = Math.min(to.w / from.w, to.h / from.h);
  return {
    ...next,
    layers: d.layers.map((l) => ({
      ...l,
      x: Math.round(to.w / 2 + (l.x - from.w / 2) * (to.w / from.w)),
      y: Math.round(to.h / 2 + (l.y - from.h / 2) * (to.h / from.h)),
      scale: Math.max(0.15, Math.round(l.scale * Math.min(1, k * 1.15) * 100) / 100),
    })),
  };
}

const download = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

/**
 * Text & Status Studio (docs/text-studio.md): an Instagram-style full-screen canvas with many
 * text boxes, stickers and shapes; fonts, colours, effects and animations per box; templates,
 * undo/redo, drafts and templates synced across devices, exports and a live preview.
 */
export function StudioEditor({
  open,
  onOpenChange,
  initial,
  onDone,
  doneLabel = 'Next',
  backgroundFile,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: StudioDesign | null;
  /** The finished design and its background picture file (uploaded by the caller). */
  onDone: (d: StudioDesign, bgFile: File | null) => void;
  doneLabel?: string;
  backgroundFile?: File | null;
}) {
  const { toast } = useToast();
  const api = useStudioApi();
  const rights = useStudioRights();
  const { list: mine } = useStudioDesigns(open);
  const { prefs, save: savePrefs } = useStudioPrefs(open);
  const [design, setDesignState] = React.useState<StudioDesign>(() => initial ?? blankDesign());
  const [past, setPast] = React.useState<StudioDesign[]>([]);
  const [future, setFuture] = React.useState<StudioDesign[]>([]);
  const lastKey = React.useRef<{ key: string; at: number } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<PanelId>('templates');
  const [playing, setPlaying] = React.useState(true);
  const [time, setTime] = React.useState(0);
  const [bgFile, setBgFile] = React.useState<File | null>(backgroundFile ?? null);
  const [draftId, setDraftId] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [exportWidth, setExportWidth] = React.useState(1080);
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const surface = React.useRef<Surface | null>(null);
  const textRef = React.useRef<HTMLTextAreaElement | null>(null);
  const reduced = React.useMemo(() => prefersReducedMotion(), []);

  React.useEffect(() => {
    if (!open) return;
    const start = initial ?? blankDesign();
    setDesignState(start);
    setPast([]);
    setFuture([]);
    setSelected(firstText(start));
    setDraftId(null);
    setPanel(initial ? 'text' : 'templates');
    setBgFile(backgroundFile ?? null);
    // Only when opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Change the design; edits with the same key within a moment are one undo step. */
  const commit = React.useCallback((fn: (d: StudioDesign) => StudioDesign, key?: string) => {
    setDesignState((prev) => {
      const next = fn(prev);
      if (next === prev) return prev;
      const now = Date.now();
      const merge = key && lastKey.current?.key === key && now - lastKey.current.at < 1200;
      lastKey.current = key ? { key, at: now } : null;
      if (!merge) setPast((p) => [...p.slice(-79), prev]);
      setFuture([]);
      return next;
    });
  }, []);
  const undo = React.useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1]!;
      setDesignState((cur) => {
        setFuture((f) => [cur, ...f].slice(0, 80));
        return prev;
      });
      lastKey.current = null;
      return p.slice(0, -1);
    });
  }, []);
  const redo = React.useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0]!;
      setDesignState((cur) => {
        setPast((p) => [...p, cur]);
        return next;
      });
      return f.slice(1);
    });
  }, []);

  const layer = design.layers.find((l) => l.id === selected) ?? null;
  const patchLayer = React.useCallback(
    (fn: (l: StudioLayer) => StudioLayer, key?: string) => {
      if (!selected) return;
      commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === selected ? fn(l) : l)) }), key);
    },
    [commit, selected],
  );
  const addLayer = (l: StudioLayer) => {
    const { w, h } = studioSize(design);
    const placed = { ...l, x: w / 2, y: Math.min(h - 200, l.y) };
    commit((d) => ({ ...d, layers: [...d.layers, placed].slice(0, 24) }));
    setSelected(placed.id);
    surface.current?.select(placed.id);
  };
  const addText = () => {
    const { h } = studioSize(design);
    addLayer(
      studioTextLayer('Your text', {
        y: h * 0.3 + ((design.layers.length * 160) % (h * 0.4)),
        style: { font: 'poppins', weight: 800, size: 96 },
        anim: { in: 'pop-in' },
      }),
    );
    setPanel('text');
    setTimeout(() => textRef.current?.select(), 60);
  };
  const duplicate = (id: string) => {
    const src = design.layers.find((l) => l.id === id);
    if (!src || design.layers.length >= 24) return;
    const copy = { ...src, id: studioLayerId(), x: src.x + 40, y: src.y + 40 };
    commit((d) => ({ ...d, layers: [...d.layers, copy] }));
    setSelected(copy.id);
  };
  const remove = (id: string) => {
    if (design.layers.length <= 1) {
      toast({ title: 'A design needs at least one layer', tone: 'info' });
      return;
    }
    commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }));
    setSelected(null);
  };

  // The canvas surface lives outside React state for smooth dragging.
  const hostCb = React.useCallback(
    (el: HTMLDivElement | null) => {
      surface.current?.destroy();
      surface.current = null;
      hostRef.current = el;
      if (!el) return;
      surface.current = createSurface(el, design, {
        loop: true,
        autoplay: !reduced,
        still: false,
        onTime: (t) => setTime(t),
        onSelect: (id) => setSelected(id),
        onEditText: () => {
          setPanel('text');
          setTimeout(() => textRef.current?.focus(), 30);
        },
        onTransform: (id, patch, done) => {
          if (done)
            commit((d) => ({
              ...d,
              layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
            }));
        },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  React.useEffect(() => surface.current?.setDesign(design), [design]);
  React.useEffect(() => surface.current?.select(selected), [selected]);
  React.useEffect(() => {
    if (playing && !reduced) surface.current?.player.play();
    else surface.current?.player.pause();
  }, [playing, reduced]);
  React.useEffect(() => () => surface.current?.destroy(), []);

  // Background picture preview from a local file.
  const bgUrl = React.useMemo(() => (bgFile ? URL.createObjectURL(bgFile) : null), [bgFile]);
  React.useEffect(() => () => void (bgUrl && URL.revokeObjectURL(bgUrl)), [bgUrl]);
  React.useEffect(() => {
    if (!bgUrl) return;
    commit((d) => ({ ...d, background: { ...d.background, imageUrl: bgUrl, imageId: null } }));
  }, [bgUrl, commit]);

  // Keyboard: undo/redo, delete, duplicate, space to play.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'd' && selected && !typing) {
        e.preventDefault();
        duplicate(selected);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !typing) {
        e.preventDefault();
        remove(selected);
      } else if (e.key === ' ' && !typing && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const contrastWarning = React.useMemo(() => {
    if (
      !layer ||
      layer.kind !== 'text' ||
      layer.style.box !== 'none' ||
      layer.style.outline ||
      layer.style.shadow ||
      layer.style.glow
    )
      return false;
    if (design.background.imageUrl || design.background.imageId) return false;
    return contrastRatio(fillAverage(layer.style.fill), fillAverage(design.background.fill)) < 2.2;
  }, [layer, design.background]);

  const saveAs = async (kind: 'draft' | 'template') => {
    setBusy(kind);
    try {
      const name =
        kind === 'template'
          ? window.prompt('Name this template', 'My template')?.trim()
          : (design.layers.find((l) => l.kind === 'text')?.text.slice(0, 40) || 'Draft').trim();
      if (!name) return;
      // A local picture can't travel to other devices; drafts keep the look without it.
      const portable = {
        ...design,
        background: {
          ...design.background,
          imageUrl: design.background.imageUrl?.startsWith('blob:')
            ? null
            : design.background.imageUrl,
        },
      };
      if (kind === 'draft' && draftId) await api.update(draftId, { design: portable });
      else {
        const saved = await api.save(kind, name, portable);
        if (kind === 'draft') setDraftId(saved.designId);
      }
      toast({
        title: kind === 'draft' ? 'Draft saved' : 'Template saved',
        description: 'It’s on all your devices.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const doExport = async (format: 'png' | 'jpg' | 'gif' | 'video') => {
    setBusy(format);
    setExportOpen(false);
    try {
      const base = `sampconnect-design-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'gif')
        download(await exportGif(design, { width: Math.min(exportWidth, 720) }), `${base}.gif`);
      else if (format === 'video') {
        const v = await exportVideo(design, { width: exportWidth });
        download(v.blob, `${base}.${v.ext}`);
        if (v.ext !== 'mp4')
          toast({
            title: 'Saved as WebM',
            description: 'This browser records WebM video. Chrome, Edge and Safari make MP4.',
            tone: 'info',
          });
      } else
        download(await exportImage(design, format, { width: exportWidth }), `${base}.${format}`);
    } catch (e) {
      toast({ title: 'Export failed', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const openSaved = (m: SavedStudioDesign) => {
    commit(() => m.design);
    if (m.kind === 'draft') setDraftId(m.designId);
    setSelected(firstText(m.design));
    setPanel('text');
  };

  const { w: dw, h: dh } = studioSize(design);
  const video = typeof window !== 'undefined' ? videoType() : null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/70" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-[71] flex flex-col bg-surface text-text outline-none"
          onEscapeKeyDown={(e) => {
            if (selected) {
              e.preventDefault();
              setSelected(null);
            }
          }}
        >
          <DialogPrimitive.Title className="sr-only">Text and status studio</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Design animated text: add text boxes, pick fonts, colours and animations, then post or
            export.
          </DialogPrimitive.Description>
          {/* Top bar */}
          <header className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
            <DialogPrimitive.Close
              className="grid size-9 place-items-center rounded-full hover:bg-surface-raised"
              aria-label="Close studio"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
            <span className="flex items-center gap-1.5 text-label font-semibold">
              <Sparkles className="size-4 text-accent" /> Studio
            </span>
            <div className="mx-1 h-6 w-px bg-border" />
            <Button
              variant="ghost"
              size="sm"
              onClick={undo}
              disabled={!past.length}
              aria-label="Undo"
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={redo}
              disabled={!future.length}
              aria-label="Redo"
            >
              <Redo2 />
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void saveAs('draft')}
                disabled={!!busy}
              >
                <Save /> {draftId ? 'Update draft' : 'Save draft'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void saveAs('template')}
                disabled={!!busy}
              >
                <LayoutTemplate /> Save as template
              </Button>
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setExportOpen((o) => !o)}
                  disabled={!!busy || !rights.exportOk}
                  title={rights.exportOk ? 'Export' : 'Exports aren’t included in your plan'}
                  aria-expanded={exportOpen}
                >
                  <Download />{' '}
                  {busy && ['png', 'jpg', 'gif', 'video'].includes(busy) ? 'Exporting…' : 'Export'}
                </Button>
                {exportOpen ? (
                  <div className="absolute right-0 top-10 z-10 flex w-64 flex-col gap-1 rounded-xl border border-border bg-surface p-2 shadow-lg">
                    <label className="flex items-center justify-between px-2 py-1 text-meta text-text-muted">
                      Width
                      <select
                        value={exportWidth}
                        onChange={(e) => setExportWidth(Number(e.target.value))}
                        className="rounded border border-border bg-surface px-1 py-0.5 text-text"
                      >
                        {[540, 720, 1080, 1440, 2160].map((w) => (
                          <option key={w} value={w}>
                            {w} × {Math.round((w * dh) / dw)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <ExportItem
                      onClick={() => void doExport('png')}
                      title="PNG picture"
                      hint="Sharp, transparent-ready still"
                    />
                    <ExportItem
                      onClick={() => void doExport('jpg')}
                      title="JPG picture"
                      hint="Smaller still for sharing"
                    />
                    <ExportItem
                      onClick={() => void doExport('gif')}
                      title="Animated GIF"
                      hint="Loops everywhere (up to 720px)"
                    />
                    <ExportItem
                      onClick={() => void doExport('video')}
                      title={video?.ext === 'mp4' ? 'MP4 video' : 'Video (WebM)'}
                      hint="Records the full animation in real time"
                      disabled={!video}
                    />
                  </div>
                ) : null}
              </div>
              <Button size="sm" onClick={() => onDone(design, bgFile)} disabled={!rights.studio}>
                {doneLabel}
              </Button>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
            {/* Panels */}
            <aside className="flex max-h-[46dvh] min-h-0 shrink-0 flex-col border-t border-border lg:max-h-none lg:w-[400px] lg:border-r lg:border-t-0">
              <nav
                className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-1.5"
                aria-label="Studio tools"
              >
                {PANELS.map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={panel === id}
                    onClick={() => setPanel(id)}
                    className={cn(
                      'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px]',
                      panel === id
                        ? 'bg-accent/15 text-text'
                        : 'text-text-muted hover:bg-surface-raised',
                    )}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                ))}
              </nav>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {panel === 'templates' ? (
                  <TemplatesPanel
                    rights={rights}
                    onPick={(d) => {
                      const next = StudioDesignSchema.parse({
                        ...d,
                        layers: d.layers.map((l) => ({ ...l, id: studioLayerId() })),
                      });
                      commit(() => next);
                      setSelected(firstText(next));
                      surface.current?.player.replay();
                    }}
                    mine={mine}
                    onOpenMine={openSaved}
                    onDeleteMine={(m) => {
                      if (window.confirm(`Delete “${m.name}”? This can’t be undone.`))
                        void api.remove(m.designId);
                    }}
                    onDuplicateMine={(m) => void api.duplicate(m.designId)}
                  />
                ) : panel === 'text' ? (
                  <TextPanel
                    layer={layer}
                    patch={patchLayer}
                    rights={rights}
                    prefs={prefs}
                    onPrefs={savePrefs}
                    onAdd={addText}
                    textRef={textRef}
                    contrastWarning={contrastWarning}
                  />
                ) : panel === 'style' ? (
                  <StylePanel layer={layer} patch={patchLayer} prefs={prefs} onPrefs={savePrefs} />
                ) : panel === 'animate' ? (
                  <AnimatePanel
                    layer={layer}
                    patch={patchLayer}
                    rights={rights}
                    design={design}
                    setDuration={(duration) => commit((d) => ({ ...d, duration }), 'duration')}
                    onReplay={() => surface.current?.player.replay()}
                  />
                ) : panel === 'background' ? (
                  <BackgroundPanel
                    design={design}
                    setDesign={commit}
                    prefs={prefs}
                    onPrefs={savePrefs}
                    onPicture={(f) => {
                      setBgFile(f);
                      if (!f)
                        commit((d) => ({
                          ...d,
                          background: { ...d.background, imageUrl: null, imageId: null },
                        }));
                    }}
                  />
                ) : panel === 'stickers' ? (
                  <StickersPanel onAdd={addLayer} />
                ) : (
                  <LayersPanel
                    design={design}
                    selectedId={selected}
                    onSelect={setSelected}
                    setDesign={commit}
                    onDuplicate={duplicate}
                    onDelete={remove}
                  />
                )}
              </div>
            </aside>

            {/* Canvas */}
            <main className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-hidden bg-[radial-gradient(circle_at_center,rgba(124,58,237,0.12),transparent_70%)] p-3">
              <div className="flex w-full max-w-3xl flex-wrap items-center justify-center gap-1.5">
                {(Object.keys(STUDIO_ASPECT_INFO) as Exclude<StudioAspect, 'custom'>[]).map((a) => (
                  <Chip
                    key={a}
                    active={design.aspect === a}
                    onClick={() => commit((d) => reshape(d, a))}
                    title={STUDIO_ASPECT_INFO[a].use}
                  >
                    {STUDIO_ASPECT_INFO[a].label}
                  </Chip>
                ))}
                <Chip onClick={addText}>
                  <Type className="size-3" /> Add text
                </Chip>
              </div>
              <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                <div
                  className="relative overflow-visible rounded-2xl shadow-2xl ring-1 ring-black/10"
                  style={{
                    aspectRatio: `${dw} / ${dh}`,
                    height: dh >= dw ? 'min(100%, 74dvh)' : undefined,
                    width: dw > dh ? 'min(100%, 900px)' : undefined,
                    maxWidth: '100%',
                    maxHeight: '100%',
                  }}
                >
                  <div
                    ref={hostCb}
                    className="size-full overflow-hidden rounded-2xl"
                    data-testid="studio-canvas"
                  />
                </div>
              </div>
              {/* Playback */}
              <div className="flex w-full max-w-xl items-center gap-2" aria-label="Playback">
                <button
                  type="button"
                  aria-label={playing ? 'Pause' : 'Play'}
                  onClick={() => setPlaying((p) => !p)}
                  className="grid size-9 place-items-center rounded-full bg-accent text-white disabled:opacity-50"
                  disabled={reduced}
                >
                  {playing && !reduced ? <Pause className="size-4" /> : <Play className="size-4" />}
                </button>
                <button
                  type="button"
                  aria-label="Replay"
                  onClick={() => {
                    setPlaying(true);
                    surface.current?.player.replay();
                  }}
                  className="grid size-9 place-items-center rounded-full hover:bg-surface-raised"
                >
                  <RotateCcw className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Reset to start"
                  onClick={() => {
                    setPlaying(false);
                    surface.current?.player.seek(0);
                  }}
                  className="grid size-9 place-items-center rounded-full hover:bg-surface-raised"
                >
                  <SkipBack className="size-4" />
                </button>
                <input
                  type="range"
                  aria-label="Timeline"
                  min={0}
                  max={design.duration}
                  value={Math.round(time)}
                  onChange={(e) => {
                    setPlaying(false);
                    surface.current?.player.seek(Number(e.target.value));
                  }}
                  className="flex-1 accent-[var(--sc-color-accent)]"
                />
                <span className="w-20 text-right text-meta tabular-nums text-text-muted">
                  {(time / 1000).toFixed(1)} / {(design.duration / 1000).toFixed(1)}s
                </span>
              </div>
              {reduced ? (
                <p className="text-meta text-text-subtle">
                  Your device asks for reduced motion, so the preview stays still. Viewers who allow
                  motion see the animation.
                </p>
              ) : null}
              {layer ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip onClick={() => duplicate(layer.id)}>
                    <Copy className="size-3" /> Duplicate
                  </Chip>
                  <Chip onClick={() => remove(layer.id)}>
                    <Trash2 className="size-3" /> Delete
                  </Chip>
                  <Chip
                    onClick={() =>
                      commit((d) => ({
                        ...d,
                        layers: [...d.layers.filter((l) => l.id !== layer.id), layer],
                      }))
                    }
                  >
                    Bring to front
                  </Chip>
                  <Chip
                    onClick={() =>
                      commit((d) => ({
                        ...d,
                        layers: [layer, ...d.layers.filter((l) => l.id !== layer.id)],
                      }))
                    }
                  >
                    Send to back
                  </Chip>
                </div>
              ) : (
                <p className="text-meta text-text-subtle">
                  Tap a text or sticker to select it. Drag to move, use the corner to resize and the
                  top handle to rotate. Double-click text to edit.
                </p>
              )}
            </main>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function ExportItem({
  onClick,
  title,
  hint,
  disabled,
}: {
  onClick: () => void;
  title: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col rounded-lg px-2 py-1.5 text-left hover:bg-surface-raised disabled:opacity-50"
    >
      <span className="text-label text-text">{title}</span>
      <span className="text-meta text-text-subtle">{hint}</span>
    </button>
  );
}
