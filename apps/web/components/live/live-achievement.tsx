'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { Copy, Download, Forward, Newspaper, Share2 } from 'lucide-react';
import {
  LIVE_CARD_LOOKS,
  emojiArtPath,
  liveCount,
  liveDuration,
  liveMilestones,
  type LiveCardLook,
  type LiveMilestone,
  type LiveMilestoneNumbers,
  type MyNetworkProfile,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useConversations, useEngine } from '@/lib/engine';
import { useNet } from '@/lib/network';
import { downloadBlob } from '@/lib/scan-profile';
import { uploadFile } from '@/lib/uploads';
import { PostStudio } from '../posts/composer';
import { ConversationPicker } from '../workspace/forward';
import { liveChip } from './live-cards';

/** What a broadcast reached, as a picture to share. Only numbers the server counted. */
export interface LiveAchievement {
  title: string;
  startedAt: string;
  numbers: LiveMilestoneNumbers;
  /** Their first broadcast. */
  first?: boolean;
  /** The one to start with. */
  milestone?: LiveMilestone;
}

const W = 1080;
const H = 1350;
const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

/** The bubble of /icon.svg. */
const LOGO = {
  bubble:
    'M60 12 C 90 12, 108 30, 108 54 C 108 78, 90 94, 62 94 C 56 94, 50 93, 45 91 L 22 104 L 29 85 C 18 77, 12 66, 12 54 C 12 30, 30 12, 60 12 Z',
  letter: 'M73 38 C 69 31, 49 30, 47 40 C 45 50, 75 49, 73 61 C 71 72, 51 72, 46 65',
};

const loadPicture = async (url: string): Promise<ImageBitmap | null> => {
  try {
    const r = await fetch(url);
    return r.ok ? await createImageBitmap(await r.blob()) : null;
  } catch {
    return null;
  }
};

/** Words cut to the lines there are; the last one ends with … when more was there. */
function lines(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  const cut = out.slice(0, max);
  if (out.length > max) cut[max - 1] = `${cut[max - 1]!.replace(/.{1,2}$/, '')}…`;
  return cut.map((l) => {
    let s = l;
    while (ctx.measureText(s).width > width && s.length > 2) s = `${s.slice(0, -2)}…`;
    return s;
  });
}

async function drawCard(
  canvas: HTMLCanvasElement,
  a: LiveAchievement,
  m: LiveMilestone,
  look: (typeof LIVE_CARD_LOOKS)[number],
  who: { name: string; avatarUrl: string | null },
): Promise<void> {
  const [face, art] = await Promise.all([
    who.avatarUrl ? loadPicture(toApiUrl(who.avatarUrl)) : null,
    loadPicture(emojiArtPath(m.emoji, '3d')),
  ]);
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, look.from);
  bg.addColorStop(0.55, look.via);
  bg.addColorStop(1, look.to);
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  // Rays behind the medal, then a glow.
  c.save();
  c.translate(W / 2, 420);
  c.fillStyle = 'rgba(255,255,255,0.055)';
  for (let i = 0; i < 18; i++) {
    c.rotate((Math.PI * 2) / 18);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-95, -1100);
    c.lineTo(95, -1100);
    c.fill();
  }
  c.restore();
  const glow = c.createRadialGradient(W / 2, 420, 40, W / 2, 420, 420);
  glow.addColorStop(0, 'rgba(255,255,255,0.42)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, 900);
  // Confetti in fixed places, so the picture is the same each time.
  const colours = ['#FFFFFF', '#FFD166', '#7CF5C8', '#8EC5FF', '#FF9EC4'];
  for (let i = 0; i < 46; i++) {
    const x = (i * 379 + i * i * 53) % W;
    const y = 130 + ((i * 211 + i * i * 37) % 600);
    if (Math.abs(x - W / 2) < 200 && Math.abs(y - 420) < 200) continue;
    c.save();
    c.translate(x, y);
    c.rotate(i);
    c.globalAlpha = 0.75;
    c.fillStyle = colours[i % colours.length]!;
    if (i % 3) c.fillRect(-9, -4, 18, 8);
    else {
      c.beginPath();
      c.arc(0, 0, 6, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  c.fillStyle = look.ink;
  c.textBaseline = 'middle';
  c.font = `800 38px ${FONT}`;
  c.textAlign = 'start';
  c.fillText(inConnect('SampConnect'), 140, 84);
  // The logo: the speech bubble with its dot.
  c.save();
  c.translate(66, 52);
  c.scale(0.56, 0.56);
  c.fill(new Path2D(LOGO.bubble));
  c.strokeStyle = look.via;
  c.lineWidth = 11;
  c.lineCap = 'round';
  c.stroke(new Path2D(LOGO.letter));
  c.fillStyle = '#F5B83D';
  c.beginPath();
  c.arc(92, 24, 11, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.textAlign = 'end';
  c.font = `700 32px ${FONT}`;
  c.fillText(inConnect('Vibe Live'), W - 72, 84);
  c.beginPath();
  c.fillStyle = '#FF3B6B';
  c.arc(W - 72 - c.measureText(inConnect('Vibe Live')).width - 26, 84, 10, 0, Math.PI * 2);
  c.fill();
  // The medal.
  c.beginPath();
  c.arc(W / 2, 420, 178, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,255,255,0.16)';
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = 'rgba(255,255,255,0.7)';
  c.stroke();
  c.textAlign = 'center';
  if (art) c.drawImage(art, W / 2 - 115, 305, 230, 230);
  else {
    c.font = `190px ${FONT}`;
    c.fillText(m.emoji, W / 2, 430);
  }
  c.fillStyle = look.ink;
  c.font = `900 82px ${FONT}`;
  const head = lines(c, m.title, W - 130, 2);
  head.forEach((l, i) => c.fillText(l, W / 2, 690 + i * 90));
  c.globalAlpha = 0.9;
  c.font = `500 36px ${FONT}`;
  c.fillText(m.line, W / 2, 700 + head.length * 88);
  c.globalAlpha = 1;
  // Who, and which broadcast.
  const top = 912;
  c.fillStyle = 'rgba(0,0,0,0.24)';
  c.beginPath();
  c.roundRect(64, top, W - 128, 330, 44);
  c.fill();
  c.save();
  c.beginPath();
  c.arc(160, top + 92, 54, 0, Math.PI * 2);
  c.closePath();
  c.fillStyle = 'rgba(255,255,255,0.25)';
  c.fill();
  c.clip();
  if (face) {
    const side = Math.min(face.width, face.height);
    c.drawImage(
      face,
      (face.width - side) / 2,
      (face.height - side) / 2,
      side,
      side,
      106,
      top + 38,
      108,
      108,
    );
  } else {
    c.fillStyle = look.ink;
    c.font = `800 48px ${FONT}`;
    c.fillText(
      who.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => [...w][0] ?? '')
        .join('')
        .toUpperCase(),
      160,
      top + 95,
    );
  }
  c.restore();
  c.fillStyle = look.ink;
  c.textAlign = 'start';
  c.font = `800 40px ${FONT}`;
  c.fillText(lines(c, who.name, W - 420, 1)[0] ?? '', 240, top + 70);
  c.globalAlpha = 0.9;
  c.font = `500 30px ${FONT}`;
  c.fillText(lines(c, a.title, W - 420, 1)[0] ?? '', 240, top + 118);
  c.globalAlpha = 1;
  const n = a.numbers;
  const cells: [string, string][] = [
    [liveCount(n.uniqueViewers), 'watched'],
    [liveCount(n.reactionTotal), 'reactions'],
    [liveCount(n.comments), 'comments'],
    [liveDuration(n.durationSeconds), 'live'],
  ];
  const wide = (W - 128) / cells.length;
  c.textAlign = 'center';
  cells.forEach(([value, label], i) => {
    const x = 64 + wide * (i + 0.5);
    c.font = `800 46px ${FONT}`;
    c.fillText(value, x, top + 222);
    c.globalAlpha = 0.88;
    c.font = `500 27px ${FONT}`;
    c.fillText(label, x, top + 268);
    c.globalAlpha = 1;
  });
  c.globalAlpha = 0.88;
  c.font = `500 28px ${FONT}`;
  c.fillText(
    new Date(a.startedAt).toLocaleDateString(undefined, { dateStyle: 'long' }),
    W / 2,
    1296,
  );
  c.globalAlpha = 1;
}

/** Everybody has at least this one: they were on air. */
const wasLive = (n: LiveMilestoneNumbers): LiveMilestone => ({
  id: 'live',
  kind: 'minutes',
  step: 0,
  emoji: '🎥',
  title: 'I was live',
  line: `for ${liveDuration(n.durationSeconds)}`,
});
export const achievementsOf = (a: LiveAchievement): LiveMilestone[] => {
  const all = liveMilestones(a.numbers, a.first);
  if (a.milestone && !all.some((m) => m.id === a.milestone!.id)) all.unshift(a.milestone);
  return all.length ? all : [wasLive(a.numbers)];
};

export function AchievementDialog({
  of: a,
  onClose,
}: {
  of: LiveAchievement;
  onClose: () => void;
}) {
  const { session, getAccessToken } = useAuth();
  const user = session!.user;
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { engine, directory } = useEngine();
  const conversations = useConversations() ?? [];
  const { toast } = useToast();
  const [all] = React.useState(() => achievementsOf(a));
  const [m, setM] = React.useState(() => all.find((x) => x.id === a.milestone?.id) ?? all.at(0)!);
  const [look, setLook] = React.useState<LiveCardLook>('aurora');
  const [ready, setReady] = React.useState(false);
  const [chats, setChats] = React.useState<string[] | null>(null);
  const [post, setPost] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const name = me?.displayName ?? user.displayName;
  const face = me ? (me.avatarUrl ?? null) : (user.avatarUrl ?? null);
  React.useEffect(() => {
    let on = true;
    const c = document.createElement('canvas');
    void drawCard(
      c,
      a,
      m,
      LIVE_CARD_LOOKS.find((l) => l.id === look)!,
      {
        name,
        avatarUrl: face,
      },
    ).then(() => {
      const to = canvas.current;
      if (!on || !to) return;
      to.width = W;
      to.height = H;
      to.getContext('2d')!.drawImage(c, 0, 0);
      setReady(true);
    });
    return () => {
      on = false;
    };
  }, [a, m, look, name, face]);
  const words = inConnect(`${m.title} on Vibe Live: `) + a.title;
  const file = () =>
    new Promise<File>((done, fail) =>
      canvas.current!.toBlob(
        (b) =>
          b
            ? done(new File([b], 'vibelive-achievement.png', { type: 'image/png' }))
            : fail(new Error('The picture couldn’t be made. Try again.')),
        'image/png',
      ),
    );
  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await what();
    } catch (e) {
      // Closing the device's own share sheet is not a mistake.
      if ((e as Error).name !== 'AbortError')
        toast({ title: (e as Error).message || 'That didn’t work. Try again.', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const send = () =>
    run(async () => {
      const f = await file();
      for (const id of chats!) {
        const att = await uploadFile(
          f,
          id,
          getAccessToken,
          () => undefined,
          new AbortController().signal,
        );
        await engine.compose(id, words, { mentions: [], attachments: [att] });
      }
      toast({
        title: chats!.length === 1 ? 'Shared' : `Shared in ${chats!.length} conversations`,
        tone: 'success',
      });
      onClose();
    });
  if (post)
    return (
      <PostStudio
        open
        seed={{ format: 'photo', text: words, files: [post] }}
        onClose={onClose}
        me={me ?? null}
      />
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Share your achievement"
        description="A picture with your numbers. Nobody else’s name is on it."
        className="w-[min(780px,calc(100vw-2rem))]"
        data-testid="live-achievement"
      >
        <div className="grid gap-5 sm:grid-cols-[minmax(0,300px)_1fr]">
          <canvas
            ref={canvas}
            width={W}
            height={H}
            role="img"
            aria-label={`${m.title}. ${a.title}`}
            className="mx-auto max-h-[56vh] w-auto max-w-full rounded-2xl shadow-lg"
          />
          <div className="min-w-0 space-y-4">
            {all.length > 1 ? (
              <div className="space-y-2">
                <p className="text-label text-text">What to celebrate</p>
                <div className="flex flex-wrap gap-2">
                  {all.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={x.id === m.id}
                      onClick={() => setM(x)}
                      className={liveChip(x.id === m.id)}
                    >
                      {x.emoji} {x.title}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <p className="text-label text-text">Look</p>
              <div className="flex gap-2">
                {LIVE_CARD_LOOKS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={look === l.id}
                    aria-label={l.label}
                    title={l.label}
                    onClick={() => setLook(l.id)}
                    className={cn(
                      'size-11 rounded-full ring-offset-2 ring-offset-surface focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent',
                      look === l.id && 'ring-2 ring-accent',
                    )}
                    style={{
                      background: `linear-gradient(135deg, ${l.from}, ${l.via}, ${l.to})`,
                    }}
                  />
                ))}
              </div>
            </div>
            {chats ? (
              <div className="space-y-3">
                <ConversationPicker
                  conversations={conversations}
                  me={user.userId}
                  directory={directory}
                  picked={chats}
                  onChange={setChats}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setChats(null)}>
                    Back
                  </Button>
                  <Button
                    disabled={!chats.length}
                    loading={busy}
                    onClick={() => void send()}
                    data-testid="live-achievement-send"
                  >
                    <Forward /> Send
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                <Button
                  disabled={!ready || busy}
                  onClick={() => setChats([])}
                  data-testid="live-achievement-chat"
                >
                  <Forward /> Send in a chat
                </Button>
                <Button
                  variant="secondary"
                  disabled={!ready || busy}
                  onClick={() => void run(async () => setPost(await file()))}
                  data-testid="live-achievement-post"
                >
                  <Newspaper /> Post it
                </Button>
                <Button
                  variant="secondary"
                  disabled={!ready || busy}
                  onClick={() => void run(async () => downloadBlob(await file(), 'vibelive.png'))}
                  data-testid="live-achievement-save"
                >
                  <Download /> Save the picture
                </Button>
                {typeof ClipboardItem === 'undefined' ? null : (
                  <Button
                    variant="secondary"
                    disabled={!ready || busy}
                    onClick={() =>
                      void run(async () => {
                        await navigator.clipboard.write([
                          new ClipboardItem({ 'image/png': file() }),
                        ]);
                        toast({ title: 'Picture copied', tone: 'success' });
                      })
                    }
                  >
                    <Copy /> Copy the picture
                  </Button>
                )}
                {'share' in navigator ? (
                  <Button
                    variant="secondary"
                    disabled={!ready || busy}
                    onClick={() =>
                      void run(async () => {
                        const files = [await file()];
                        await navigator.share(
                          navigator.canShare?.({ files })
                            ? { files, text: words }
                            : { text: words },
                        );
                      })
                    }
                  >
                    <Share2 /> Other apps
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
