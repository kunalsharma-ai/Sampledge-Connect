import { Ionicons } from '@expo/vector-icons';
import { bookingSignature, qrMatrix, shareLinks, type BookingProfile } from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import type { LocalBookingPage } from '../db/work';
import { shareLink } from '../lib/shareLink';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Glass } from './Glass';
import { Text } from './Text';

/** Black-on-white QR code for a link, drawn from the shared encoder (same as the web). */
export function LinkQr({ url, size = 180 }: { url: string; size?: number }) {
  const m = useMemo(() => qrMatrix(url), [url]);
  const quiet = 2;
  const n = m.size + quiet * 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} accessibilityLabel="QR code">
      <Rect x={0} y={0} width={n} height={n} fill="#ffffff" />
      {m.data.flatMap((row, y) =>
        row.map((dark, x) =>
          dark ? (
            <Rect
              key={`${x}-${y}`}
              x={x + quiet}
              y={y + quiet}
              width={1.02}
              height={1.02}
              fill="#111827"
            />
          ) : null,
        ),
      )}
    </Svg>
  );
}

/**
 * Your one personal booking link (`/book/<handle>`) for an email signature: on/off, share to any
 * app, WhatsApp, LinkedIn, email, QR code, copy signature, and edit the link and intro. Clients
 * see only free times. Changes need a connection and follow live on your other devices.
 */
export function PersonalBookingLink({
  pages,
  myName,
}: {
  pages: LocalBookingPage[] | null;
  myName: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [p, setP] = useState<BookingProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const [editing, setEditing] = useState(false);
  const [handle, setHandle] = useState('');
  const [intro, setIntro] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void engine.bookingProfileCached().then((v) => live && v && setP((cur) => cur ?? v));
    void engine
      .bookingProfile()
      .then((v) => live && v && setP(v))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    const off = engine.events.on('bookingProfile', (v) => setP(v));
    return () => {
      live = false;
      off();
    };
  }, [engine]);

  const save = async (req: Parameters<typeof engine.updateBookingProfile>[0], msg?: string) => {
    setBusy(true);
    setError(null);
    try {
      setP(await engine.updateBookingProfile(req));
      if (msg) setDone(msg);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!p) {
    return error ? (
      <Text variant="meta" tone="danger">
        {error}
      </Text>
    ) : null;
  }

  const message = `Book a meeting with ${myName.split(' ')[0] || 'me'}:`;
  const links = shareLinks(p.url, message, myName);
  const sig = bookingSignature(p.url, myName);
  const copy = async (text: string, msg: string) => {
    await Clipboard.setStringAsync(text);
    setDone(msg);
  };
  const types = (pages ?? []).filter((x) => !x.local);
  const toggleType = (id: string) => {
    const next = p.pageIds.includes(id) ? p.pageIds.filter((x) => x !== id) : [...p.pageIds, id];
    void save({ pageIds: next });
  };
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  return (
    <Glass style={{ padding: space.md, gap: space.md }}>
      <View style={styles.row}>
        <View style={[styles.badge, { backgroundColor: alpha('#7C3AED', 0.16) }]}>
          <Ionicons name="calendar-outline" size={18} color="#8B5CF6" />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">My booking link</Text>
          <Text variant="meta" tone="muted">
            Clients see only when you are free, never what you are doing.
          </Text>
        </View>
        <Switch
          value={p.enabled}
          disabled={busy}
          onValueChange={(v) =>
            void save({ enabled: v }, v ? 'Your link is live.' : 'Link paused.')
          }
          accessibilityLabel="Booking link is live"
          trackColor={{ true: '#7C3AED' }}
        />
      </View>

      {editing ? (
        <View style={{ gap: space.sm }}>
          <Text variant="meta" tone="muted">
            Link
          </Text>
          <TextInput
            value={handle}
            onChangeText={(t) => setHandle(t.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            autoCapitalize="none"
            maxLength={40}
            accessibilityLabel="Link name"
            style={input}
          />
          <Text variant="meta" tone="muted">
            Short intro
          </Text>
          <TextInput
            value={intro}
            onChangeText={setIntro}
            multiline
            maxLength={500}
            placeholder="What people can book you for"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Short intro"
            style={[input, { minHeight: 72, textAlignVertical: 'top' }]}
          />
          <View style={styles.row}>
            <Button title="Cancel" kind="quiet" onPress={() => setEditing(false)} />
            <Button
              title="Save"
              busy={busy}
              onPress={() =>
                void save({ handle, intro }, 'Link saved.').then((ok) => ok && setEditing(false))
              }
            />
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            setHandle(p.handle);
            setIntro(p.intro ?? '');
            setEditing(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Edit link"
          style={[styles.link, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
        >
          <Text variant="label" style={{ flex: 1, color: '#8B5CF6' }} numberOfLines={1}>
            {p.url.replace(/^https?:\/\//, '')}
          </Text>
          <Ionicons name="create-outline" size={16} color={c.textSubtle} />
        </Pressable>
      )}

      <View style={styles.grid}>
        {(
          [
            [
              'share-outline',
              'Share',
              () =>
                void shareLink(p.url, message).then(
                  (h) => h === 'copied' && setDone('Link copied.'),
                ),
            ],
            ['copy-outline', 'Copy', () => void copy(p.url, 'Link copied.')],
            ['logo-whatsapp', 'WhatsApp', () => void Linking.openURL(links.whatsapp)],
            ['logo-linkedin', 'LinkedIn', () => void Linking.openURL(links.linkedin)],
            ['mail-outline', 'Email', () => void Linking.openURL(links.email)],
            ['qr-code-outline', qr ? 'Hide QR' : 'QR code', () => setQr((v) => !v)],
          ] as const
        ).map(([icon, label, onPress]) => (
          <Pressable
            key={label}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={[styles.tile, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
          >
            <Ionicons name={icon} size={20} color="#8B5CF6" />
            <Text variant="meta">{label}</Text>
          </Pressable>
        ))}
      </View>

      {qr ? (
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <View style={styles.qr}>
            <LinkQr url={p.url} />
          </View>
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            Clients scan this to open your booking page.
          </Text>
        </View>
      ) : null}

      <View style={[styles.sig, { borderColor: c.border }]}>
        <Text variant="label">Email signature</Text>
        <Text variant="meta" tone="muted">
          {sig.text}
        </Text>
        <Button
          title="Copy signature"
          kind="quiet"
          icon="clipboard-outline"
          onPress={() =>
            void copy(sig.text, 'Signature copied. Paste it into your email signature.')
          }
        />
      </View>

      {types.length ? (
        <View style={{ gap: space.xs }}>
          <Text variant="label">Meeting types on this link</Text>
          {types.map((t) => {
            const on = p.pageIds.includes(t.bookingPageId);
            return (
              <Pressable
                key={t.bookingPageId}
                onPress={() => toggleType(t.bookingPageId)}
                disabled={busy}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={t.title}
                style={styles.row}
              >
                <Ionicons
                  name={on ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={on ? '#8B5CF6' : c.textSubtle}
                />
                <Text style={{ flex: 1 }} numberOfLines={1}>
                  {t.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {error || done ? (
        <Text
          variant="meta"
          style={{ color: error ? c.danger : c.success }}
          accessibilityLiveRegion="polite"
        >
          {error ?? done}
        </Text>
      ) : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  qr: { padding: space.sm, backgroundColor: '#fff', borderRadius: radius.md },
  sig: { gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
