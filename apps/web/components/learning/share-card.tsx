'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { Copy, Download, Share2 } from 'lucide-react';
import { LEARN_PALETTES, type LearnPaletteId, type LearnSubjectId } from '@sampledge/contracts';
import { Button, Dialog, DialogContent } from '@sampledge/ui';
import { Tint } from './kit';
import { SubjectArt } from './subject-art';

/**
 * A picture to share or keep (docs/learning-hub.md → Subjects), drawn on this device: a fact with
 * its source, or the card of a finished journey. Nothing is uploaded.
 */
export interface ShareCard {
  subject: LearnSubjectId;
  palette: LearnPaletteId;
  /** Small, above the title. */
  label: string;
  title: string;
  text: string;
  /** At the bottom: the source, or what the card is not. */
  foot: string;
}
const W = 1080;
const H = 1350;

/** Words on as many lines as they need. */
function lines(c: CanvasRenderingContext2D, text: string, wide: number): string[] {
  const out: string[] = [];
  let row = '';
  for (const w of text.split(' ')) {
    const next = row ? `${row} ${w}` : w;
    if (row && c.measureText(next).width > wide) {
      out.push(row);
      row = w;
    } else row = next;
  }
  return row ? [...out, row] : out;
}
const picture = (svg: SVGSVGElement, bright: string, spark: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const text = new XMLSerializer()
      .serializeToString(svg)
      .replaceAll('var(--lh-bright)', bright)
      .replaceAll('var(--lh-spark)', spark)
      .replace('<svg', '<svg width="800" height="600"');
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });

async function draw(card: ShareCard, art: SVGSVGElement | null): Promise<HTMLCanvasElement> {
  const p = LEARN_PALETTES[card.palette];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const sky = c.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0.1, p.deep);
  sky.addColorStop(1, p.mid);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  for (const [x, y, r, colour, a] of [
    [900, 180, 520, p.spark, '66'],
    [160, 1240, 560, p.bright, '3d'],
  ] as const) {
    // prettier-ignore
    const glow = c.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `${colour}${a}`);
    glow.addColorStop(1, `${colour}00`);
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
  }
  const img = art && (await picture(art, p.bright, p.spark));
  if (img) c.drawImage(img, W / 2 - 280, 96, 560, 420);
  const font = getComputedStyle(document.body).fontFamily;
  c.fillStyle = '#fff';
  c.textBaseline = 'top';
  let y = 560;
  c.font = `600 34px ${font}`;
  c.globalAlpha = 0.9;
  c.fillText(card.label, 90, y);
  c.globalAlpha = 1;
  y += 62;
  // The words get smaller until they fit between the drawing and the last line.
  for (const [big, small] of [
    [72, 42],
    [64, 38],
    [56, 34],
    [48, 30],
  ] as const) {
    c.font = `800 ${big}px ${font}`;
    const title = lines(c, card.title, W - 180);
    c.font = `400 ${small}px ${font}`;
    const text = lines(c, card.text, W - 180);
    const tall = title.length * big * 1.14 + 28 + text.length * small * 1.42;
    if (y + tall > H - 190 && big > 48) continue;
    c.font = `800 ${big}px ${font}`;
    for (const t of title) {
      c.fillText(t, 90, y);
      y += big * 1.14;
    }
    y += 28;
    c.font = `400 ${small}px ${font}`;
    for (const t of text) {
      c.fillText(t, 90, y);
      y += small * 1.42;
    }
    break;
  }
  c.fillStyle = p.bright;
  c.fillRect(90, H - 152, 90, 7);
  c.fillStyle = '#fff';
  c.font = `400 26px ${font}`;
  c.globalAlpha = 0.9;
  c.fillText(lines(c, card.foot, W - 180)[0]!, 90, H - 126);
  c.font = `700 30px ${font}`;
  c.globalAlpha = 1;
  c.fillText(inConnect('SampConnect · My Learning Hub'), 90, H - 84);
  return canvas;
}

export function ShareCardButton({ card, onDark }: { card: ShareCard; onDark?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        size="sm"
        variant={onDark ? 'ghost' : 'secondary'}
        onClick={() => setOpen(true)}
        data-testid="learn-share"
        className={
          onDark
            ? 'border border-white/35 text-white hover:bg-white/15 hover:text-white'
            : undefined
        }
      >
        <Share2 aria-hidden /> Share
      </Button>
      <ShareCardWindow card={open ? card : null} onClose={() => setOpen(false)} />
    </>
  );
}

export function ShareCardWindow({
  card,
  onClose,
}: {
  card: ShareCard | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!card} onOpenChange={(o) => !o && onClose()}>
      {card ? (
        <DialogContent title="Share this card" className="w-[min(440px,calc(100vw-2rem))]">
          <Sheet card={card} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
function Sheet({ card }: { card: ShareCard }) {
  const art = React.useRef<HTMLDivElement>(null);
  const [made, setMade] = React.useState<{ url: string; file: File } | null>(null);
  const [said, setSaid] = React.useState('');
  const latest = React.useRef(card);
  React.useEffect(() => {
    let live = true;
    let url = '';
    void draw(latest.current, art.current?.querySelector('svg') ?? null).then((canvas) =>
      canvas.toBlob((blob) => {
        if (!live) return;
        if (!blob) return setSaid('The picture could not be made on this device.');
        url = URL.createObjectURL(blob);
        setMade({ url, file: new File([blob], 'my-learning-hub.png', { type: 'image/png' }) });
      }, 'image/png'),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  const words = `${card.title}. ${card.text} (${card.foot})`;
  const files = made ? { files: [made.file] } : null;
  // Asked of the device, because some browsers share text but no pictures.
  const canShare = !!files && typeof navigator !== 'undefined' && !!navigator.canShare?.(files);
  return (
    <Tint palette={card.palette}>
      <div ref={art} hidden>
        <SubjectArt id={card.subject} />
      </div>
      {made ? (
        // A picture made a moment ago on this device; there is nothing to optimize.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={made.url}
          alt={words}
          className="lh-pop mx-auto max-h-[58dvh] w-auto rounded-2xl shadow-lg"
          data-testid="learn-share-picture"
        />
      ) : (
        <div className="lh-wait mx-auto aspect-[4/5] max-h-[58dvh]" role="status" aria-label="Drawing the card" /> // prettier-ignore
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {canShare ? (
          <Button
            className="lh-fill hover:opacity-90"
            onClick={() => void navigator.share(files!).catch(() => undefined)}
          >
            <Share2 aria-hidden /> Share
          </Button>
        ) : null}
        {made ? (
          <Button asChild variant="secondary">
            <a href={made.url} download={made.file.name}>
              <Download aria-hidden /> Save picture
            </a>
          </Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={() =>
            void navigator.clipboard.writeText(words).then(
              () => setSaid('The words are copied.'),
              () => setSaid('This browser does not allow copying.'),
            )
          }
        >
          <Copy aria-hidden /> Copy the words
        </Button>
      </div>
      <p className="mt-2 min-h-5 text-center text-label font-normal text-text-muted" role="status">
        {said}
      </p>
    </Tint>
  );
}
