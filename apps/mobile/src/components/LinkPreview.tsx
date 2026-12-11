import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, Text as RNText, StyleSheet, View } from 'react-native';
import { splitLinks, type LinkPreview } from '@sampledge/contracts';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Message text with its links underlined and tappable (opened in the browser). */
export function LinkedText({ text, color }: { text: string; color: string }) {
  const parts = splitLinks(text);
  if (parts.length === 1 && !parts[0]!.href) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <RNText
            key={i}
            style={{ color, textDecorationLine: 'underline' }}
            onPress={() => void Linking.openURL(p.href!)}
            accessibilityRole="link"
          >
            {p.text}
          </RNText>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

/** The card under a message with a link: picture, site, title and description. */
export function LinkPreviewCard({ url, own }: { url: string; own: boolean }) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [p, setP] = useState<LinkPreview | null>(null);
  const [imgOk, setImgOk] = useState(true);
  useEffect(() => {
    let alive = true;
    engine
      .linkPreview(url)
      .then((v) => alive && setP(v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [engine, url]);
  if (!p) return null;
  return (
    <Pressable
      onPress={() => void Linking.openURL(p.url)}
      accessibilityRole="link"
      accessibilityLabel={`${p.title ?? p.domain}, open link`}
      testID="link-preview"
      style={[
        styles.card,
        {
          backgroundColor: own ? alpha('#000000', 0.12) : c.surfaceSunken,
          borderColor: own ? alpha('#ffffff', 0.2) : c.border,
        },
      ]}
    >
      {p.imageUrl && imgOk ? (
        <Image
          source={{ uri: p.imageUrl }}
          style={styles.image}
          resizeMode="cover"
          onError={() => setImgOk(false)}
        />
      ) : null}
      {p.title || p.description ? (
        <View style={[styles.body, { borderLeftColor: own ? '#ffffff' : c.accent }]}>
          <Text variant="meta" tone="subtle" numberOfLines={1}>
            {(p.siteName ?? p.domain).toUpperCase()}
          </Text>
          {p.title ? (
            <Text variant="label" numberOfLines={2}>
              {p.title}
            </Text>
          ) : null}
          {p.description ? (
            <Text variant="meta" tone="muted" numberOfLines={2}>
              {p.description}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="meta" tone="accent">
              {p.domain}
            </Text>
            <Ionicons name="open-outline" size={11} color={c.accent} />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    maxWidth: 300,
  },
  image: { width: '100%', aspectRatio: 1.91 },
  body: { borderLeftWidth: 3, paddingHorizontal: space.sm, paddingVertical: 6, gap: 2 },
});
