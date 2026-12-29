import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORM_BY_ID,
  SOCIAL_REVIEWERS_MAX,
  adaptSocialPost,
  mergeSocialVariant,
  socialFitTable,
  socialFormatsOf,
  socialFullText,
  type SocialCheckInput,
  type SocialFit,
  type SocialReviewer,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSocialApi } from '../../lib/socialPublishing';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Field } from '../ChannelBits';
import { Chips } from '../Chips';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { Card } from './SocialTabs';

const FIT: Record<SocialFit, string> = {
  direct: 'SampConnect publishes it',
  assisted: 'You finish it in the app',
  no: 'Not this kind of post',
};

/** Which platforms take this post, before publishing, and its words to post by hand. */
export function SocialFitCard({ input }: { input: SocialCheckInput }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const rows = useMemo(() => socialFitTable(input), [input]);
  const of = (fit: SocialFit) => rows.filter((r) => r.fit === fit);
  return (
    <Card testID="social-fit">
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Where this post fits</Text>
          <Text variant="meta" tone="muted">
            {of('direct').length} platforms can publish it, {of('assisted').length} by hand,{' '}
            {of('no').length} don’t take {SOCIAL_FORMAT_INFO[input.format].label.toLowerCase()}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
      </Pressable>
      {open
        ? (['direct', 'assisted', 'no'] as const).map((fit) =>
            of(fit).length ? (
              <View key={fit} style={{ marginTop: space.md }}>
                <Text variant="label">{FIT[fit]}</Text>
                {of(fit).map((r) => {
                  const p = SOCIAL_PLATFORM_BY_ID[r.platform];
                  return (
                    <View key={r.platform} style={styles.row}>
                      <PlatformMark id={r.platform} size={24} />
                      <View style={{ flex: 1 }}>
                        <Text variant="label">
                          {p.name}
                          {r.as ? ` · as ${r.as}` : ''}
                        </Text>
                        <Text variant="meta" tone="muted">
                          {fit === 'no'
                            ? `Takes: ${socialFormatsOf(r.platform).join(', ')}`
                            : r.issues.map((i) => i.message).join(' ') || 'Fits as it is'}
                        </Text>
                      </View>
                      {fit !== 'no' && input.caption.trim() ? (
                        <Pressable
                          onPress={() => {
                            const { variant } = adaptSocialPost(r.platform, input);
                            void Clipboard.setStringAsync(
                              socialFullText(mergeSocialVariant(input, variant), r.platform),
                            ).then(() => setCopied(r.platform));
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Copy the words for ${p.name}`}
                        >
                          <Ionicons
                            name={copied === r.platform ? 'checkmark' : 'copy-outline'}
                            size={19}
                            color={c.accent}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null,
          )
        : null}
    </Card>
  );
}

/** Personal posts: people who read it before it goes out. */
export function ReviewerPicker({
  picked,
  onChange,
}: {
  picked: SocialReviewer[];
  onChange: (l: SocialReviewer[]) => void;
}) {
  const api = useSocialApi();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<SocialReviewer[]>([]);
  const words = q.trim();
  useEffect(() => {
    if (!words) return setFound([]);
    let on = true;
    const t = setTimeout(
      () =>
        void api.reviewers(words).then(
          (r) => on && setFound(r.items),
          () => on && setFound([]),
        ),
      250,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [api, words]);
  const shown = [...picked, ...found.filter((p) => !picked.some((x) => x.userId === p.userId))];
  return (
    <View style={{ gap: space.sm }}>
      {picked.length < SOCIAL_REVIEWERS_MAX ? (
        <Field
          label="Ask somebody to approve it first (optional)"
          value={q}
          placeholder="Find a colleague or connection"
          onChangeText={setQ}
        />
      ) : null}
      {shown.length ? (
        <Chips
          multi
          label="People who approve it"
          options={shown.slice(0, 8 + picked.length).map((p) => ({ key: p.userId, label: p.name }))}
          selected={picked.map((p) => p.userId)}
          onToggle={(id) => {
            const p = shown.find((x) => x.userId === id)!;
            const off = picked.some((x) => x.userId === id);
            onChange(off ? picked.filter((x) => x.userId !== id) : [...picked, p]);
            setQ('');
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 7 },
});
