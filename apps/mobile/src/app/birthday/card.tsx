import {
  CARD_STICKERS,
  cardTemplate,
  offeredTemplates,
  type BirthdayCard,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Button } from '../../components/Button';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { cardSvg, useCelebrationActions, useCelebrationState } from '../../state/useCelebrations';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The greeting studio: pick a template (Premium, Professional, Fun, Animated, Elegant,
 * Colorful, Corporate or your organization's own), colours, title, message and stickers, see it
 * live, then post it on their wall (queued, works offline) or share the words anywhere.
 */
export default function CardStudio() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { policy } = useCelebrationState();
  const actions = useCelebrationActions();
  const { width } = useWindowDimensions();
  const first = (name ?? '').split(' ')[0] ?? '';
  const templates = useMemo(
    () => [
      ...offeredTemplates(policy).map((t) => ({
        id: t.id as string,
        name: t.name,
        title: t.defaultTitle,
        message: t.defaultMessage,
        colors: t.palettes,
      })),
      ...policy.customTemplates.map((t) => ({
        id: t.id,
        name: t.name,
        title: t.title,
        message: t.message,
        colors: [t.colors],
      })),
    ],
    [policy],
  );
  const [templateId, setTemplateId] = useState('premium');
  const [palette, setPalette] = useState(0);
  const [title, setTitle] = useState<string>(cardTemplate('premium').defaultTitle);
  const [message, setMessage] = useState<string>(cardTemplate('premium').defaultMessage);
  const [stickers, setStickers] = useState<string[]>(['🎂', '🎉']);
  const [busy, setBusy] = useState(false);
  const t = templates.find((x) => x.id === templateId) ?? templates[0];
  useEffect(() => {
    if (templates.length && !templates.some((x) => x.id === templateId)) pick(templates[0]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);
  const pick = (id: string) => {
    const n = templates.find((x) => x.id === id);
    if (!n) return;
    setTemplateId(id);
    setPalette(0);
    setTitle(n.title);
    setMessage(n.message);
  };
  const from = nameOf(selfId, { asWritten: true });
  const card: BirthdayCard = {
    templateId,
    palette,
    title: title.trim() || 'Happy Birthday',
    to: first || null,
    stickers,
    animation: 'confetti',
    photoUrl: null,
  };
  const svg = useMemo(
    () => cardSvg(card, message, from, policy, null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [templateId, palette, title, message, stickers.join(''), from, policy, first],
  );
  const w = Math.min(width - space.lg * 2, 360);
  const send = async () => {
    setBusy(true);
    await actions.wish(userId, name ?? '', { kind: 'card', text: message.trim(), card });
    router.back();
  };
  const chip = (on: boolean) => [
    styles.chip,
    { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: on ? c.accent : c.border },
  ];
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Birthday card',
          headerTitle: () => <HeaderTitleWithHelp title="Birthday card" id="celebrations" />,
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: 'center' }} testID="card-preview">
            <SvgXml xml={svg} width={w} height={(w * 4) / 3} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {templates.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => pick(x.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: x.id === templateId }}
                style={chip(x.id === templateId)}
              >
                <Text variant="label" tone={x.id === templateId ? 'onAccent' : 'default'}>
                  {x.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          {t && t.colors.length > 1 ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {t.colors.map((cols, i) => (
                <Pressable
                  key={i}
                  onPress={() => setPalette(i)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Colours ${i + 1}`}
                  accessibilityState={{ checked: palette === i }}
                  style={[styles.swatch, { borderColor: palette === i ? c.accent : c.border }]}
                >
                  {cols.map((col) => (
                    <View key={col} style={{ flex: 1, backgroundColor: col }} />
                  ))}
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={60}
            accessibilityLabel="Title"
            style={input}
          />
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={400}
            accessibilityLabel="Message"
            style={[input, { minHeight: 100, textAlignVertical: 'top' }]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CARD_STICKERS.map((s) => {
              const on = stickers.includes(s);
              return (
                <Pressable
                  key={s}
                  onPress={() =>
                    setStickers(
                      on
                        ? stickers.filter((x) => x !== s)
                        : stickers.length < 6
                          ? [...stickers, s]
                          : stickers,
                    )
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Sticker ${s}`}
                  style={chip(on)}
                >
                  <Text style={{ fontSize: 20 }}>{s}</Text>
                </Pressable>
              );
            })}
          </View>
          <Button
            title={`Send to ${first}`}
            icon="send"
            busy={busy}
            onPress={() => void send()}
            disabled={!message.trim()}
          />
          <Button
            title="Share the words elsewhere"
            kind="quiet"
            icon="share-outline"
            onPress={() => void Share.share({ message: `${card.title}, ${first}! ${message}` })}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  swatch: {
    width: 64,
    height: 32,
    borderRadius: radius.sm,
    borderWidth: 2,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
});
