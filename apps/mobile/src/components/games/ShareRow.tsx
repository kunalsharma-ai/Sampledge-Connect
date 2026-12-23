import { Ionicons } from '@expo/vector-icons';
import { BRAND_ICONS, shareLinks } from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Button } from '../Button';

const APPS = [
  ['whatsapp', 'WhatsApp', '#25D366'],
  ['linkedin', 'LinkedIn', '#0A66C2'],
  ['facebook', 'Facebook', '#1877F2'],
  ['x', 'X', '#000000'],
  ['telegram', 'Telegram', '#26A5E4'],
] as const;

/** Sends a link to other apps (game invites, scores and badges). Nothing is posted by itself. */
export function ShareRow({ url, text, title }: { url: string; text: string; title: string }) {
  const links = shareLinks(url, text, title);
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.row}>
      {APPS.map(([id, label, bg]) => (
        <Pressable
          key={id}
          accessibilityLabel={`Share on ${label}`}
          onPress={() => void Linking.openURL(links[id]).catch(() => undefined)}
          style={[styles.app, { backgroundColor: bg }]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d={BRAND_ICONS[id]!.path} fill="#fff" />
          </Svg>
        </Pressable>
      ))}
      <Pressable
        accessibilityLabel="Share with another app"
        onPress={() =>
          void Share.share({ title, message: `${text} ${url}`.trim() }).catch(() => undefined)
        }
        style={[styles.app, { backgroundColor: '#7C3AED' }]}
      >
        <Ionicons name="share-social" size={20} color="#fff" />
      </Pressable>
      <Button
        title={copied ? 'Copied' : 'Copy link'}
        icon={copied ? 'checkmark' : 'copy-outline'}
        kind="quiet"
        onPress={() => {
          void Clipboard.setStringAsync(url).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  app: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
