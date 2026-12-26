import { Ionicons } from '@expo/vector-icons';
import { ZONE_IDS, ZONE_LABELS, type ZoneId } from '@sampledge/contracts';
import { StyleSheet, Pressable, View } from 'react-native';
import type { ZoneLook } from '../state/useZoneThemes';
import { alpha, radius, type Theme } from '../theme/themes';
import { ZoneFill } from '../ui/zone';
import { Text } from './Text';

export type ZoneLookSet = Record<ZoneId, ZoneLook | null>;

/** Three small panels in their colours, as they sit side by side on a computer. */
export function ZoneThumb({ looks, base }: { looks: ZoneLookSet; base: Theme }) {
  return (
    <View style={[styles.thumb, { borderColor: base.colors.border }]}>
      {ZONE_IDS.map((z) => {
        const c = (looks[z]?.theme ?? base).colors;
        const line = alpha(c.text, 0.3);
        return (
          <View
            key={z}
            style={{
              flex: z === 'nav' ? 22 : z === 'list' ? 32 : 46,
              backgroundColor: c.background,
            }}
          >
            {looks[z] ? <ZoneFill look={looks[z].look} /> : null}
            <View style={styles.thumbBody}>
              {z === 'main' ? (
                <>
                  <View style={[styles.bubble, { backgroundColor: c.bubbleOther }]} />
                  <View
                    style={[styles.bubble, { backgroundColor: c.bubbleOwn, alignSelf: 'flex-end' }]}
                  />
                  <View style={[styles.line, { backgroundColor: line, marginTop: 'auto' }]} />
                </>
              ) : (
                <>
                  <View style={[styles.line, { backgroundColor: c.accent, width: '80%' }]} />
                  <View style={[styles.line, { backgroundColor: line }]} />
                  <View style={[styles.line, { backgroundColor: line, width: '70%' }]} />
                  <View style={[styles.line, { backgroundColor: line }]} />
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const ROWS = [
  ['Design team', 'The new screens are ready'],
  ['Asha Rao', 'See you at 4'],
  ['Project Atlas', 'Budget approved'],
] as const;

/** One panel drawn as this phone will show it: the bar, a list or a chat. */
export function ZonePhonePreview({
  zone,
  look,
  base,
  active,
  onPress,
}: {
  zone: ZoneId;
  look: ZoneLook | null;
  base: Theme;
  active: boolean;
  onPress: () => void;
}) {
  const c = (look?.theme ?? base).colors;
  const t = (color: string, size = 10) => ({ color, fontSize: size, lineHeight: size + 4 });
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ selected: active }}
        aria-checked={active}
        accessibilityLabel={`${ZONE_LABELS[zone].name}. ${ZONE_LABELS[zone].hint}`}
        testID={`zone-preview-${zone}`}
        style={[
          styles.phone,
          {
            backgroundColor: c.background,
            borderColor: active ? base.colors.accent : base.colors.border,
            borderWidth: active ? 2 : 1,
          },
        ]}
      >
        {look ? <ZoneFill look={look.look} /> : null}
        <View style={styles.phoneBody}>
          {zone === 'nav' ? (
            <>
              {(['chatbubbles', 'call', 'calendar', 'checkbox', 'folder'] as const).map((i, n) => (
                <View
                  key={i}
                  style={[styles.navRow, n === 0 && { backgroundColor: alpha(c.accent, 0.2) }]}
                >
                  <Ionicons name={i} size={13} color={n === 0 ? c.accent : c.textMuted} />
                  <Text style={t(n === 0 ? c.text : c.textMuted)}>
                    {['Messages', 'Calls', 'Meetings', 'Tasks', 'Vault'][n]}
                  </Text>
                </View>
              ))}
            </>
          ) : zone === 'list' ? (
            <>
              <View style={[styles.search, { backgroundColor: c.surfaceSunken }]}>
                <Text style={t(c.textMuted, 9)}>Search</Text>
              </View>
              {ROWS.map(([name, text]) => (
                <View key={name} style={{ gap: 1 }}>
                  <Text numberOfLines={1} style={t(c.text)}>
                    {name}
                  </Text>
                  <Text numberOfLines={1} style={t(c.textMuted, 9)}>
                    {text}
                  </Text>
                </View>
              ))}
            </>
          ) : (
            <>
              <View style={[styles.chat, { backgroundColor: c.bubbleOther }]}>
                <Text style={t(c.text)}>Shall we ship it?</Text>
              </View>
              <View style={[styles.chat, { backgroundColor: c.bubbleOwn, alignSelf: 'flex-end' }]}>
                <Text style={t(c.bubbleOwnText)}>Yes, today</Text>
              </View>
              <View style={[styles.send, { backgroundColor: c.accent }]}>
                <Text style={t(c.onAccent, 9)}>Send</Text>
              </View>
            </>
          )}
        </View>
      </Pressable>
      <Text variant="meta" tone={active ? 'default' : 'muted'} style={{ textAlign: 'center' }}>
        {ZONE_LABELS[zone].name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: {
    height: 92,
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  thumbBody: { flex: 1, padding: 6, gap: 6 },
  line: { height: 4, borderRadius: 2, width: '100%' },
  bubble: { height: 13, borderRadius: 6, width: '62%' },
  phone: { height: 170, borderRadius: radius.lg, overflow: 'hidden' },
  phoneBody: { flex: 1, padding: 8, gap: 8 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  search: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  chat: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5, maxWidth: '92%' },
  send: {
    marginTop: 'auto',
    alignSelf: 'flex-end',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
