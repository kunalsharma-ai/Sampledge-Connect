import { Ionicons } from '@expo/vector-icons';
import {
  CARD_FIELDS,
  CARD_FIELD_LABELS,
  type MyCard,
  type UpdateCardSettings,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Glass } from '../Glass';
import { Text } from '../Text';

/** On/off, who can open it, what it shows, what is counted, and a fresh link. */
export function PrivacyPanel({
  card,
  update,
}: {
  card: MyCard;
  update: (p: UpdateCardSettings) => Promise<void>;
}) {
  const { engine } = useWorkspace();
  const s = card.settings;
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) =>
    Alert.alert('Could not change that', e instanceof Error ? e.message : String(e));
  const set = (p: UpdateCardSettings) => void update(p).catch(fail);

  const newLink = () =>
    Alert.alert(
      'Change your link?',
      'You get a new link and QR code. Old printouts and links you shared stop working.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change link',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            engine
              .newScanLink()
              .then((c) => Alert.alert('New link ready', c.url))
              .catch(fail)
              .finally(() => setBusy(false));
          },
        },
      ],
    );

  return (
    <View style={{ gap: space.lg }}>
      <Glass style={styles.box}>
        <Text variant="heading">Your QR code and link</Text>
        <Toggle
          icon="power"
          title="QR code active"
          sub="Off: your code and link show “This QR code is turned off”. Turn it back on any time."
          value={s.active}
          onChange={(active) => set({ active })}
        />
        <View style={{ gap: space.sm }}>
          <Text variant="bodyStrong">Who can open your card</Text>
          <Chips
            label="Who can open your card"
            options={[
              { key: 'everyone' as const, label: 'Everyone with the link' },
              { key: 'signed_in' as const, label: 'Signed-in people only' },
            ]}
            selected={[s.access]}
            onToggle={(access) => set({ access })}
          />
        </View>
        <Button title="Change my link" kind="danger" icon="refresh" onPress={newLink} busy={busy} />
      </Glass>

      <Glass style={styles.box}>
        <Text variant="heading">What your card shows</Text>
        <Text variant="meta" tone="muted">
          Anything set to “Only me” in your profile privacy stays hidden here too.
        </Text>
        {CARD_FIELDS.map((f) => (
          <Toggle
            key={f}
            title={CARD_FIELD_LABELS[f]}
            value={s.show[f]}
            onChange={(v) => set({ show: { [f]: v } })}
          />
        ))}
      </Glass>

      <Glass style={styles.box}>
        <Text variant="heading">Insights</Text>
        <Toggle
          icon="bar-chart-outline"
          title="Count visits"
          sub="Counts scans and visits for you. Never names or IP addresses."
          value={s.insights}
          onChange={(insights) => set({ insights })}
        />
        <Toggle
          icon="globe-outline"
          title="Device and country"
          sub="Adds device type and country or region. Visitors who ask browsers not to track are only counted."
          value={s.insightDetails}
          onChange={(insightDetails) => set({ insightDetails })}
          disabled={!s.insights}
        />
      </Glass>
    </View>
  );
}

function Toggle({
  icon,
  title,
  sub,
  value,
  onChange,
  disabled,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.row, { opacity: disabled ? 0.5 : 1 }]}>
      {icon ? (
        <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.12) }]}>
          <Ionicons name={icon} size={16} color={c.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {sub ? (
          <Text variant="meta" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={title}
        aria-checked={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
