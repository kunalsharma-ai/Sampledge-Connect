import { Ionicons } from '@expo/vector-icons';
import { isAudioAttachment, isImageAttachment, isVideoAttachment } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type { LocalAttachment } from '../db/store';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { AudioClip, DeletedClip, RECORDING_LABEL, VideoClip } from './MediaClips';
import { Text } from './Text';
import { TranscriptButton } from './TranscriptButton';
import { tapFile, usePhoneDownload } from '../lib/fileDownloads';

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 ** 3) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${+(n / 1024 ** 3).toFixed(1)} GB`;
}

const ICONS: [RegExp, keyof typeof Ionicons.glyphMap][] = [
  [/^image\//, 'image-outline'],
  [/pdf$/, 'document-text-outline'],
  [/sheet|excel|csv/, 'grid-outline'],
  [/presentation|powerpoint/, 'easel-outline'],
  [/word|document|text\//, 'document-outline'],
  [/zip|compressed|tar/, 'archive-outline'],
  [/^audio\//, 'musical-notes-outline'],
  [/^video\//, 'videocam-outline'],
];
export const iconFor = (mime: string) =>
  ICONS.find(([re]) => re.test(mime))?.[1] ?? 'attach-outline';

// Signed links are valid for ten minutes; reuse them for a little less.
const urlCache = new Map<string, { url: string; until: number }>();

export function useSignedUrl(attachmentId: string | null, enabled: boolean) {
  const { engine } = useWorkspace();
  const cached = attachmentId ? urlCache.get(attachmentId) : undefined;
  const [url, setUrl] = useState<string | null>(
    cached && cached.until > Date.now() ? cached.url : null,
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || !attachmentId || url) return;
    let alive = true;
    engine
      .attachmentUrl(attachmentId)
      .then((u) => {
        urlCache.set(attachmentId, { url: u, until: Date.now() + 8 * 60_000 });
        if (alive) setUrl(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [engine, attachmentId, enabled, url]);
  return { url, failed };
}

export async function openAttachment(
  a: Pick<LocalAttachment, 'attachmentId' | 'localUri'>,
  getUrl: (id: string) => Promise<string>,
): Promise<void> {
  const target = a.attachmentId ? await getUrl(a.attachmentId) : a.localUri;
  if (!target) return;
  if (Platform.OS === 'web') globalThis.open?.(target, '_blank');
  else await Linking.openURL(target);
}

function ImageAttachment({ a, own }: { a: LocalAttachment; own: boolean }) {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const { url, failed } = useSignedUrl(a.attachmentId, !a.localUri);
  const src = a.localUri ?? url;
  const ratio = a.width && a.height ? a.width / a.height : 4 / 3;
  const w = 220;
  const h = Math.max(90, Math.min(300, w / ratio));
  return (
    <Pressable
      onPress={() => void openAttachment(a, (id) => engine.attachmentUrl(id))}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Photo ${a.fileName}. Double tap to open`}
      style={[
        styles.image,
        { width: w, height: h, backgroundColor: alpha(theme.colors.text, 0.08) },
      ]}
    >
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={styles.center}>
          {failed ? (
            <>
              <Ionicons name="cloud-offline-outline" size={22} color={theme.colors.textMuted} />
              <Text variant="meta" tone="muted">
                Shows when online
              </Text>
            </>
          ) : (
            <ActivityIndicator color={own ? theme.colors.onAccent : theme.colors.accent} />
          )}
        </View>
      )}
      {!a.attachmentId ? (
        <View style={[styles.badge, { backgroundColor: alpha('#000000', 0.55) }]}>
          <Ionicons name="time-outline" size={12} color="#ffffff" />
          <Text variant="meta" style={{ color: '#ffffff' }}>
            Waiting to upload
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function FileAttachment({ a, own }: { a: LocalAttachment; own: boolean }) {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const c = theme.colors;
  const fg = own ? c.bubbleOwnText : c.text;
  const dl = usePhoneDownload(a.attachmentId);
  const pct = dl && dl.total ? Math.min(100, Math.round((dl.loaded / dl.total) * 100)) : 0;
  const onPress = () => {
    if (!a.attachmentId) return;
    void tapFile(
      { ...a, attachmentId: a.attachmentId },
      (id) => engine.attachmentUrl(id),
      (url) => globalThis.open?.(url, '_blank'),
    ).catch(() => undefined);
  };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        dl?.state === 'running'
          ? `Downloading ${a.fileName}, ${pct} percent. Double tap to pause`
          : `File ${a.fileName}, ${formatBytes(a.sizeBytes)}. Double tap to open`
      }
      style={({ pressed }) => [
        styles.file,
        {
          backgroundColor: alpha(own ? '#000000' : c.accent, own ? 0.14 : 0.08),
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={[styles.fileIcon, { backgroundColor: alpha(own ? '#ffffff' : c.accent, 0.18) }]}>
        <Ionicons name={iconFor(a.mimeType)} size={20} color={own ? fg : c.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ color: fg }}>
          {a.fileName}
        </Text>
        <Text variant="meta" style={{ color: fg, opacity: 0.75 }}>
          {dl?.state === 'running'
            ? `${pct}% of ${formatBytes(a.sizeBytes)}`
            : dl?.state === 'paused'
              ? `Paused at ${pct}% · tap to resume`
              : dl?.state === 'failed'
                ? 'Download failed · tap to retry'
                : formatBytes(a.sizeBytes)}
          {a.attachmentId ? '' : ' · waiting to upload'}
        </Text>
        {dl && (dl.state === 'running' || dl.state === 'paused') ? (
          <View style={[styles.progressTrack, { backgroundColor: alpha(fg, 0.15) }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.max(3, pct)}%`, backgroundColor: own ? fg : c.accent },
              ]}
            />
          </View>
        ) : null}
      </View>
      {a.attachmentId ? (
        <Ionicons
          name={
            dl?.state === 'running'
              ? 'pause-circle-outline'
              : dl?.state === 'paused'
                ? 'play-circle-outline'
                : dl?.state === 'done'
                  ? 'checkmark-circle-outline'
                  : 'download-outline'
          }
          size={20}
          color={alpha(fg, 0.8)}
        />
      ) : (
        <Ionicons name="time-outline" size={18} color={alpha(fg, 0.7)} />
      )}
    </Pressable>
  );
}

const SCREEN_TEXT = {
  checking: 'Being checked for safety. It’s delivered as soon as the check ends.',
  held: 'Waiting for a safety review. Nobody else can see it yet.',
  blocked: 'Blocked for safety. It wasn’t delivered.',
};
const SCREEN_TEXT_OTHERS = {
  checking: 'A file is being checked for safety.',
  held: 'A file is waiting for a safety review.',
  blocked: 'A file was blocked for your safety.',
};
/** A file the safety check has not let through (docs/safety.md → Pictures, videos and files). */
function ScreenedFile({ a, own }: { a: LocalAttachment; own: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fg = own ? c.bubbleOwnText : c.text;
  return (
    <View style={[styles.file, { backgroundColor: alpha(fg, 0.08) }]}>
      <Ionicons
        name={a.screen === 'checking' ? 'hourglass-outline' : 'shield-half-outline'}
        size={22}
        color={a.screen === 'blocked' ? c.danger : fg}
      />
      <View style={{ flex: 1 }}>
        <Text variant="meta" style={{ color: alpha(fg, 0.85) }}>
          {(own ? SCREEN_TEXT : SCREEN_TEXT_OTHERS)[a.screen!]}
        </Text>
      </View>
    </View>
  );
}

export function AttachmentList({ items, own }: { items: LocalAttachment[]; own: boolean }) {
  if (!items.length) return null;
  return (
    <View style={styles.list}>
      {items.map((a, i) => {
        const key = a.attachmentId ?? `${a.fileName}-${i}`;
        const label = a.recording ? RECORDING_LABEL[a.recording] : a.fileName;
        if (a.screen) return <ScreenedFile key={key} a={a} own={own} />;
        if (a.deletedAt) return <DeletedClip key={key} own={own} kind={a.recording} />;
        if (isImageAttachment(a)) return <ImageAttachment key={key} a={a} own={own} />;
        if (isAudioAttachment(a))
          return (
            <View key={key} style={styles.clip}>
              <AudioClip source={a} durationMs={a.durationMs} own={own} label={label} />
              <TranscriptButton attachmentId={a.attachmentId} title={label} own={own} />
            </View>
          );
        if (isVideoAttachment(a))
          return (
            <View key={key} style={styles.clip}>
              <VideoClip source={a} durationMs={a.durationMs} label={label} />
              <TranscriptButton attachmentId={a.attachmentId} title={label} own={own} />
            </View>
          );
        return <FileAttachment key={key} a={a} own={own} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 6, marginBottom: 6 },
  progressTrack: { height: 3, borderRadius: 2, marginTop: 4, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 2 },
  clip: { gap: 4 },
  image: { borderRadius: radius.md, overflow: 'hidden', maxWidth: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  badge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    minWidth: 220,
  },
  fileIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
