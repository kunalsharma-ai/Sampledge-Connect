import { Ionicons } from '@expo/vector-icons';
import {
  SHARE_CHANNELS,
  SHARE_CHANNEL_LABELS,
  shareLinks,
  type MyCard,
  type QrCardSvg,
  type ShareChannel,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useState, type RefObject } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { exportCard, pngOf, shareFile, type ExportKind, type PngSource } from '../../lib/scanCard';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Glass } from '../Glass';
import { Text } from '../Text';

const ICON: Record<ShareChannel, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  native: { icon: 'share-outline', color: '#5B8CFF' },
  whatsapp: { icon: 'logo-whatsapp', color: '#25D366' },
  sms: { icon: 'chatbubble-ellipses-outline', color: '#34C759' },
  email: { icon: 'mail-outline', color: '#F59E0B' },
  instagram: { icon: 'logo-instagram', color: '#E1306C' },
  facebook: { icon: 'logo-facebook', color: '#1877F2' },
  linkedin: { icon: 'logo-linkedin', color: '#0A66C2' },
  x: { icon: 'logo-twitter', color: '#9CA3AF' },
  telegram: { icon: 'paper-plane-outline', color: '#229ED9' },
  copy_link: { icon: 'link-outline', color: '#8B5CF6' },
  copy_image: { icon: 'image-outline', color: '#06B6D4' },
  download: { icon: 'download-outline', color: '#10B981' },
};

/** Every share button does the real thing, and each share is counted in your insights. */
export function useShareActions(card: MyCard, svg: QrCardSvg, source: RefObject<PngSource | null>) {
  const { engine } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const name = card.preview.displayName;

  const png = async (w = 1600) => {
    if (!source.current) throw new Error('The card is still drawing. Try again.');
    return pngOf(source.current, svg, w);
  };
  const open = async (urls: string[]) => {
    for (const u of urls) {
      try {
        await Linking.openURL(u);
        return;
      } catch {
        /* next */
      }
    }
    throw new Error('No app on this phone can open that.');
  };

  const download = async (kind: ExportKind) => {
    const f = await exportCard(await png(), svg, name, kind);
    await shareFile(f.uri, f.mime, f.fileName);
  };

  const run = async (channel: ShareChannel, message: string, kind: ExportKind = 'png') => {
    const links = shareLinks(card.url, message, name);
    const text = `${message.trim()} ${card.url}`.trim();
    setBusy(channel);
    try {
      switch (channel) {
        case 'native': {
          const f = await exportCard(await png(), svg, name, 'png');
          if (Platform.OS === 'ios') await Share.share({ message: text, url: f.uri });
          else if (Platform.OS === 'web') await Share.share({ message: text, url: card.url });
          else {
            await Clipboard.setStringAsync(text);
            await shareFile(f.uri, f.mime, 'Share my QR');
          }
          break;
        }
        case 'whatsapp':
          // The link's preview in WhatsApp shows your QR card picture.
          await open([links.whatsappApp, links.whatsapp]);
          break;
        case 'sms':
          await open([
            Platform.OS === 'ios'
              ? `sms:&body=${encodeURIComponent(text)}`
              : `sms:?body=${encodeURIComponent(text)}`,
          ]);
          break;
        case 'email':
          await open([links.email]);
          break;
        case 'instagram': {
          // Instagram takes pictures, not links: share the card picture and keep the link copied.
          await Clipboard.setStringAsync(card.url);
          const f = await exportCard(await png(), svg, name, 'png');
          Alert.alert(
            'Share to Instagram',
            'Pick Instagram (Stories, a post or a chat) in the next screen. Your link is copied, so you can paste it as a link sticker.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Continue',
                onPress: () => void shareFile(f.uri, f.mime, 'Share to Instagram'),
              },
            ],
          );
          break;
        }
        case 'facebook':
          await open([links.facebook]);
          break;
        case 'linkedin':
          await open([links.linkedin]);
          break;
        case 'x':
          await open([links.x]);
          break;
        case 'telegram':
          await open([
            `tg://msg_url?url=${encodeURIComponent(card.url)}&text=${encodeURIComponent(message.trim())}`,
            links.telegram,
          ]);
          break;
        case 'copy_link':
          await Clipboard.setStringAsync(card.url);
          Alert.alert('Link copied', card.url);
          break;
        case 'copy_image':
          await Clipboard.setImageAsync(await png(1000));
          Alert.alert('QR image copied', 'Paste it into any chat or document.');
          break;
        case 'download':
          await download(kind);
          break;
      }
      void engine.logScanShare(channel);
    } catch (e) {
      Alert.alert('Could not share', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return { run, busy };
}

export function SharePanel({
  card,
  svg,
  source,
  onSaveMessage,
}: {
  card: MyCard;
  svg: QrCardSvg;
  source: RefObject<PngSource | null>;
  onSaveMessage: (m: string) => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [message, setMessage] = useState(card.settings.message);
  const { run, busy } = useShareActions(card, svg, source);
  const pickFormat = () =>
    Alert.alert('Download your QR', 'Pick a format', [
      { text: 'PNG (best quality)', onPress: () => void run('download', message, 'png') },
      { text: 'JPG', onPress: () => void run('download', message, 'jpg') },
      { text: 'PDF (to print)', onPress: () => void run('download', message, 'pdf') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View style={{ gap: space.lg }}>
      <Glass style={{ padding: space.lg, gap: space.sm }}>
        <Text variant="heading">Message</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={300}
          accessibilityLabel="Share message"
          style={[styles.input, { color: c.text, borderColor: c.border }]}
        />
        <Text variant="meta" tone="subtle">
          Sent with your link: {card.url}
        </Text>
        {message.trim() !== card.settings.message ? (
          <Pressable onPress={() => void onSaveMessage(message.trim())} accessibilityRole="button">
            <Text variant="label" tone="accent">
              Save as my default message
            </Text>
          </Pressable>
        ) : null}
      </Glass>
      <View style={styles.grid}>
        {SHARE_CHANNELS.map((ch) => (
          <Pressable
            key={ch}
            onPress={() => (ch === 'download' ? pickFormat() : void run(ch, message))}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={SHARE_CHANNEL_LABELS[ch]}
            style={({ pressed }) => [
              styles.tile,
              {
                borderColor: c.border,
                backgroundColor: alpha(c.surface, pressed ? 1 : 0.7),
                opacity: busy && busy !== ch ? 0.5 : 1,
              },
            ]}
          >
            <View style={[styles.icon, { backgroundColor: alpha(ICON[ch].color, 0.16) }]}>
              <Ionicons name={ICON[ch].icon} size={22} color={ICON[ch].color} />
            </View>
            <Text variant="meta" numberOfLines={1}>
              {busy === ch ? 'Working…' : SHARE_CHANNEL_LABELS[ch]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
    minHeight: 80,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '31.5%',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    alignItems: 'center',
    gap: 6,
  },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
