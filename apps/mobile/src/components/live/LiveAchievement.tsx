import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_CARD_LOOKS,
  MAX_FORWARD_TARGETS,
  liveCount,
  liveDuration,
  liveMilestones,
  type LiveCardLook,
  type LiveMilestone,
  type LiveMilestoneNumbers,
  type MyNetworkProfile,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { keepPickedFile } from '../../lib/localFiles';
import { cacheFile, pngOf, shareFile, type PngSource } from '../../lib/scanCard';
import { useWorkspace } from '../../state/AppProvider';
import { chatLabel, useConversations, usePeople } from '../../state/hooks';
import { useAttempt } from '../../state/useLive';
import { useNet } from '../../state/useNetwork';
import { fonts, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { LiveSheet } from './LiveBits';
import { SearchField } from './LiveFields';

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
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`).replace(/\p{Cc}/gu, ' ');
const cut = (s: string, n: number) => {
  const all = [...s];
  return all.length > n ? `${all.slice(0, n - 1).join('')}…` : s;
};
/** Up to two lines of about `n` letters. */
function lines(text: string, n: number): string[] {
  if (text.length <= n) return [text];
  const at = text.lastIndexOf(' ', n);
  const first = text.slice(0, at > 0 ? at : n);
  return [first, cut(text.slice(first.length).trim(), n)];
}

/** The same picture as the web's (components/live/live-achievement.tsx). */
function cardSvg(
  a: LiveAchievement,
  m: LiveMilestone,
  look: (typeof LIVE_CARD_LOOKS)[number],
  who: { name: string; photo: string | null },
): string {
  const { ink } = look;
  const text = (
    x: number,
    y: number,
    size: number,
    words: string,
    o: { anchor?: string; bold?: boolean; opacity?: number } = {},
  ) =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${ink}" text-anchor="${o.anchor ?? 'middle'}" opacity="${o.opacity ?? 1}" font-family="${o.bold === false ? fonts.medium : fonts.bold}">${esc(words)}</text>`;
  const rays = Array.from(
    { length: 18 },
    (_, i) => `<path d="M0 0L-95 -1100L95 -1100Z" transform="rotate(${i * 20})"/>`,
  ).join('');
  const colours = ['#FFFFFF', '#FFD166', '#7CF5C8', '#8EC5FF', '#FF9EC4'];
  const confetti = Array.from({ length: 46 }, (_, i) => {
    const x = (i * 379 + i * i * 53) % W;
    const y = 130 + ((i * 211 + i * i * 37) % 600);
    if (Math.abs(x - W / 2) < 200 && Math.abs(y - 420) < 200) return '';
    const fill = colours[i % colours.length]!;
    return i % 3
      ? `<rect x="${x - 9}" y="${y - 4}" width="18" height="8" fill="${fill}" transform="rotate(${(i * 57) % 360} ${x} ${y})"/>`
      : `<circle cx="${x}" cy="${y}" r="6" fill="${fill}"/>`;
  }).join('');
  const head = lines(m.title, 21);
  const top = 912;
  const n = a.numbers;
  const wide = (W - 128) / 4;
  const cells = (
    [
      [liveCount(n.uniqueViewers), 'watched'],
      [liveCount(n.reactionTotal), 'reactions'],
      [liveCount(n.comments), 'comments'],
      [liveDuration(n.durationSeconds), 'live'],
    ] as const
  )
    .map(([value, label], i) => {
      const x = 64 + wide * (i + 0.5);
      return (
        text(x, top + 238, 46, value) +
        text(x, top + 278, 27, label, { bold: false, opacity: 0.88 })
      );
    })
    .join('');
  const initials = who.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${look.from}"/><stop offset="0.55" stop-color="${look.via}"/><stop offset="1" stop-color="${look.to}"/></linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<clipPath id="face"><circle cx="160" cy="${top + 92}" r="54"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<g transform="translate(${W / 2} 420)" fill="#fff" opacity="0.055">${rays}</g>
<circle cx="${W / 2}" cy="420" r="420" fill="url(#glow)"/><g opacity="0.75">${confetti}</g>
<g transform="translate(66 52) scale(0.56)"><path fill="${ink}" d="M60 12 C 90 12, 108 30, 108 54 C 108 78, 90 94, 62 94 C 56 94, 50 93, 45 91 L 22 104 L 29 85 C 18 77, 12 66, 12 54 C 12 30, 30 12, 60 12 Z"/><path fill="none" stroke="${look.via}" stroke-width="11" stroke-linecap="round" d="M73 38 C 69 31, 49 30, 47 40 C 45 50, 75 49, 73 61 C 71 72, 51 72, 46 65"/><circle cx="92" cy="24" r="11" fill="#F5B83D"/></g>
${text(140, 97, 38, 'SampConnect', { anchor: 'start' })}${text(W - 72, 95, 32, 'Vibe Live', { anchor: 'end' })}
<circle cx="${W / 2}" cy="420" r="178" fill="#fff" fill-opacity="0.16" stroke="#fff" stroke-opacity="0.7" stroke-width="6"/>
${text(W / 2, 486, 190, m.emoji)}
${head.map((l, i) => text(W / 2, 718 + i * 90, 82, l)).join('')}
${text(W / 2, 712 + head.length * 88, 36, m.line, { bold: false, opacity: 0.9 })}
<rect x="64" y="${top}" width="${W - 128}" height="330" rx="44" fill="#000" fill-opacity="0.24"/>
<circle cx="160" cy="${top + 92}" r="54" fill="#fff" fill-opacity="0.25"/>
${
  who.photo
    ? `<image x="106" y="${top + 38}" width="108" height="108" preserveAspectRatio="xMidYMid slice" clip-path="url(#face)" href="${who.photo}" xlink:href="${who.photo}"/>`
    : text(160, top + 109, 48, initials)
}
${text(240, top + 84, 40, cut(who.name, 30), { anchor: 'start' })}
${text(240, top + 128, 30, cut(a.title, 42), { anchor: 'start', bold: false, opacity: 0.9 })}
${cells}
${text(W / 2, 1305, 28, new Date(a.startedAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }), { bold: false, opacity: 0.88 })}
</svg>`;
}

/** A picture as part of the card; it is drawn without when it can't be read. */
async function inline(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const b = await r.blob();
    return await new Promise((done, fail) => {
      const f = new FileReader();
      f.onload = () => done(f.result as string);
      f.onerror = fail;
      f.readAsDataURL(b);
    });
  } catch {
    return null;
  }
}

/** The drawn card as a PNG, base64. In the web preview the browser draws it. */
async function png(ref: PngSource | null, svg: string): Promise<string> {
  if (Platform.OS !== 'web') {
    if (!ref) throw new Error('The picture couldn’t be made. Try again.');
    return pngOf(ref, { width: W, height: H }, W);
  }
  const img = new (globalThis as unknown as { Image: new () => HTMLImageElement }).Image();
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error('The picture couldn’t be made. Try again.'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.getContext('2d')!.drawImage(img, 0, 0, W, H);
  return canvas.toDataURL('image/png').split(',')[1]!;
}

/** Everybody has at least this one: they were on air. */
function achievementsOf(a: LiveAchievement): LiveMilestone[] {
  const all = liveMilestones(a.numbers, a.first);
  if (a.milestone && !all.some((m) => m.id === a.milestone!.id)) all.unshift(a.milestone);
  return all.length
    ? all
    : [
        {
          id: 'live',
          kind: 'minutes',
          step: 0,
          emoji: '🎥',
          title: 'I was live',
          line: `for ${liveDuration(a.numbers.durationSeconds)}`,
        },
      ];
}

export function AchievementSheet({ of: a, onClose }: { of: LiveAchievement; onClose: () => void }) {
  const c = useTheme().theme.colors;
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const me = useNet<MyNetworkProfile>('/v1/network/me').data;
  const { height } = useWindowDimensions();
  const [all] = useState(() => achievementsOf(a));
  const [m, setM] = useState(() => all.find((x) => x.id === a.milestone?.id) ?? all[0]!);
  const [look, setLook] = useState<LiveCardLook>('aurora');
  const [photo, setPhoto] = useState<string | null>(null);
  const [chats, setChats] = useState<string[] | null>(null);
  const [q, setQ] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const { error, busy, run } = useAttempt();
  const ref = useRef<PngSource | null>(null);
  const face = me?.avatarUrl;
  useEffect(() => {
    let on = true;
    if (face) void inline(face).then((p) => on && setPhoto(p));
    return () => {
      on = false;
    };
  }, [face]);
  const name = me?.displayName ?? nameOf(selfId);
  const svg = useMemo(
    () =>
      cardSvg(
        a,
        m,
        LIVE_CARD_LOOKS.find((l) => l.id === look)!,
        { name, photo },
      ),
    [a, m, look, name, photo],
  );
  const tall = Math.min(height * 0.42, 420);
  const words = `${m.title} on Vibe Live: ${a.title}`;
  const file = async () => {
    const b64 = await png(ref.current, svg);
    return {
      uri: cacheFile('vibelive-achievement.png', b64),
      sizeBytes: Math.floor((b64.length * 3) / 4),
    };
  };
  const send = () =>
    run(async () => {
      const f = await file();
      for (const id of chats!)
        await engine.send(id, words, {
          files: [
            {
              localUri:
                Platform.OS === 'web'
                  ? f.uri
                  : await keepPickedFile(f.uri, 'vibelive-achievement.png'),
              fileName: 'vibelive-achievement.png',
              mimeType: 'image/png',
              sizeBytes: f.sizeBytes,
              width: W,
              height: H,
            },
          ],
        });
      setSaid(chats!.length === 1 ? 'Sent in the chat' : `Sent in ${chats!.length} conversations`);
      setChats(null);
    });
  const found = conversations
    .map((x) => ({ id: x.conversationId, title: chatLabel(x, nameOf, selfId) }))
    .filter((x) => x.title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 30);
  return (
    <LiveSheet title="Share your achievement" onClose={onClose}>
      <View
        style={[styles.card, { height: tall, width: (tall * W) / H }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${m.title}. ${a.title}`}
        testID="live-achievement"
      >
        <SvgXml xml={svg} override={{ ref, width: (tall * W) / H, height: tall } as object} />
      </View>
      {chats ? (
        <>
          <SearchField value={q} onChange={setQ} label="Find a conversation" />
          <View>
            {found.map((x) => {
              const on = chats.includes(x.id);
              return (
                <Pressable
                  key={x.id}
                  onPress={() =>
                    setChats(
                      on
                        ? chats.filter((id) => id !== x.id)
                        : [...chats, x.id].slice(0, MAX_FORWARD_TARGETS),
                    )
                  }
                  accessibilityRole="checkbox"
                  accessibilityLabel={x.title}
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={styles.chat}
                >
                  <Text numberOfLines={1} style={{ flex: 1 }}>
                    {x.title}
                  </Text>
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={on ? c.accent : c.textSubtle}
                  />
                </Pressable>
              );
            })}
            {found.length ? null : <Text tone="muted">No conversation matches.</Text>}
          </View>
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            title={chats.length > 1 ? `Send in ${chats.length} conversations` : 'Send'}
            icon="arrow-redo"
            busy={busy}
            disabled={!chats.length}
            onPress={() => void send()}
          />
          <Button kind="quiet" title="Back" onPress={() => setChats(null)} />
        </>
      ) : (
        <>
          {all.length > 1 ? (
            <Chips
              label="What to celebrate"
              options={all.map((x) => ({ key: x.id, label: `${x.emoji} ${x.title}` }))}
              selected={[m.id]}
              onToggle={(id) => setM(all.find((x) => x.id === id)!)}
            />
          ) : null}
          <View style={styles.looks} accessibilityRole="radiogroup" accessibilityLabel="Look">
            {LIVE_CARD_LOOKS.map((l) => (
              <Pressable
                key={l.id}
                onPress={() => setLook(l.id)}
                accessibilityRole="radio"
                accessibilityLabel={l.label}
                accessibilityState={{ checked: l.id === look }}
                aria-checked={l.id === look}
                style={[styles.look, { borderColor: l.id === look ? c.accent : 'transparent' }]}
              >
                <LinearGradient
                  colors={[l.from, l.via, l.to]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ flex: 1, borderRadius: 20 }}
                />
              </Pressable>
            ))}
          </View>
          {said ? <Text accessibilityLiveRegion="polite">{said}</Text> : null}
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            title="Send in a chat"
            icon="arrow-redo"
            onPress={() => {
              setSaid(null);
              setChats([]);
            }}
          />
          <Button
            kind="quiet"
            title="Save or share in other apps"
            icon="share-social-outline"
            busy={busy}
            onPress={() =>
              void run(async () =>
                shareFile((await file()).uri, 'image/png', 'vibelive-achievement.png'),
              )
            }
          />
        </>
      )}
    </LiveSheet>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden' },
  looks: { flexDirection: 'row', justifyContent: 'center', gap: space.md },
  look: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, padding: 2 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});
