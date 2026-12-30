import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_QR_DESIGN,
  INVITE_SHARE_LABELS,
  INVITE_SHARE_TARGETS,
  initialsOf,
  inviteShareLinks,
  renderQrCard,
  type InviteMessages,
  type PersonalInvite,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import { Chips } from './Chips';
import { Glass } from './Glass';
import { Empty, PersonRow, Section, SmallButton, Tag, netErrorText } from './NetworkBits';
import { Text } from './Text';
import { QrCardView } from './scan/QrCardView';
import { useWorkspace } from '../state/AppProvider';
import { useNet } from '../state/useNetwork';
import { SYSTEM_FONT } from '../theme/systemFont';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

type MsgTab = 'linkedin' | 'whatsapp' | 'email' | 'sms' | 'other';

/** Ready-made messages per app, with Copy and the system share sheet. */
export function MessagePicker({ messages }: { messages: InviteMessages }) {
  const { theme } = useTheme();
  const [tab, setTab] = useState<MsgTab>('whatsapp');
  const [copied, setCopied] = useState(false);
  const text =
    tab === 'email' ? `${messages.email.subject}\n\n${messages.email.body}` : messages[tab];
  return (
    <View style={{ gap: space.sm }} testID="invite-messages">
      <Chips
        label="Message for"
        options={[
          { key: 'whatsapp', label: 'WhatsApp' },
          { key: 'linkedin', label: 'LinkedIn' },
          { key: 'email', label: 'Email' },
          { key: 'sms', label: 'SMS' },
          { key: 'other', label: 'LINE, Instagram…' },
        ]}
        selected={[tab]}
        onToggle={setTab}
      />
      <View
        style={[
          styles.message,
          { backgroundColor: theme.colors.surfaceSunken, borderColor: theme.colors.border },
        ]}
      >
        <Text variant="meta" selectable>
          {text}
        </Text>
      </View>
      <View style={styles.row}>
        <SmallButton
          icon={copied ? 'checkmark' : 'copy-outline'}
          title={copied ? 'Copied' : 'Copy message'}
          onPress={() =>
            void Clipboard.setStringAsync(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        />
        <SmallButton
          icon="share-outline"
          title="Share"
          onPress={() => void Share.share({ message: text }).catch(() => undefined)}
        />
      </View>
    </View>
  );
}

const ICON: Record<(typeof INVITE_SHARE_TARGETS)[number], keyof typeof Ionicons.glyphMap> = {
  whatsapp: 'logo-whatsapp',
  linkedin: 'logo-linkedin',
  line: 'chatbubble-ellipses-outline',
  telegram: 'paper-plane-outline',
  x: 'logo-twitter',
  facebook: 'logo-facebook',
  email: 'mail-outline',
  sms: 'chatbox-outline',
};

/** Your invite link and QR, share buttons, messages, stats and who joined through you. */
export function PersonalInviteCard() {
  const { engine } = useWorkspace();
  const me = useNet<{ displayName: string }>('/v1/network/me');
  const { data, reload } = useNet<PersonalInvite>('/v1/network/invites/personal');
  const [error, setError] = useState<string | null>(null);
  const name = me.data?.displayName ?? '';
  const qr = useMemo(
    () =>
      data
        ? (() => {
            const out = renderQrCard({
              url: data.url,
              design: { ...DEFAULT_QR_DESIGN, caption: 'Join me on SampConnect' },
              name,
              initials: initialsOf(name),
            });
            return {
              ...out,
              svg: out.svg.replace(/font-family="[^"]*"/g, `font-family="${SYSTEM_FONT}"`),
            };
          })()
        : null,
    [data, name],
  );
  if (!data || !qr) return <Empty icon="link-outline" title="Loading your invite link" />;
  const share = inviteShareLinks(data.url, data.messages);
  return (
    <View style={{ gap: space.lg }} testID="invite-hub">
      <Glass style={{ padding: space.lg, gap: space.md, alignItems: 'stretch' }}>
        <Text variant="heading">Your invite link</Text>
        <Text variant="meta" tone="muted">
          Share it anywhere. Everyone who joins with it is connected with you straight away.
        </Text>
        <View style={{ alignItems: 'center' }}>
          <QrCardView card={qr} width={200} label="Your invite QR code" />
        </View>
        <Text variant="meta" tone="muted" numberOfLines={1} selectable>
          {data.url}
        </Text>
        <View style={styles.row}>
          <SmallButton
            kind="primary"
            icon="share-outline"
            title="Share link"
            onPress={() =>
              void Share.share({ message: data.messages.other, url: data.url }).catch(
                () => undefined,
              )
            }
          />
          <SmallButton
            icon="copy-outline"
            title="Copy"
            onPress={() => void Clipboard.setStringAsync(data.url)}
          />
          <SmallButton
            icon="refresh"
            title="New link"
            onPress={() =>
              void engine
                .netNow('POST', '/v1/network/invites/personal/reset')
                .then(() => reload())
                .catch((e) => setError(netErrorText(e)))
            }
          />
        </View>
        <View style={styles.row} testID="share-buttons">
          {INVITE_SHARE_TARGETS.map((t) => (
            <SmallButton
              key={t}
              icon={ICON[t]}
              title={INVITE_SHARE_LABELS[t]}
              onPress={() => void Linking.openURL(share[t]).catch(() => undefined)}
            />
          ))}
        </View>
        {error ? (
          <Text tone="danger" variant="meta">
            {error}
          </Text>
        ) : null}
        <MessagePicker messages={data.messages} />
      </Glass>
      <View style={styles.stats}>
        {(
          [
            ['Sent', data.stats.sent],
            ['Joined', data.stats.joined],
            ['Connected', data.stats.connected],
          ] as const
        ).map(([label, n]) => (
          <Glass key={label} style={styles.stat}>
            <Text variant="display">{n}</Text>
            <Text variant="meta" tone="muted">
              {label}
            </Text>
          </Glass>
        ))}
      </View>
      <Section title="Joined through you">
        {data.joins.length ? (
          data.joins.map((j, i) => (
            <PersonRow
              key={j.person.userId}
              person={j.person}
              divider={i > 0}
              tags={<Tag accent text={j.newAccount ? 'New to SampConnect' : 'Connected'} />}
            />
          ))
        ) : (
          <Empty
            icon="sparkles-outline"
            title="No one yet"
            body="Share your link on WhatsApp, LinkedIn or LINE to get started."
          />
        )}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  message: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, padding: space.md, alignItems: 'center', gap: 2 },
});

/**
 * Work account → Privacy: whether people in other organizations can find you in SampConnect
 * Network. Shown only when your organization lists its members.
 */
export function NetworkListingRow() {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const link = useNet<import('@sampledge/contracts').NetworkLinkStatus>(
    engine.inNetwork ? null : '/v1/network/link',
  );
  const [listed, setListed] = useState<boolean | null>(null);
  const l = link.data?.listing;
  if (!l?.orgListsMembers) return null;
  const on = listed ?? (l.listed && !l.optedOut);
  return (
    <Glass style={{ padding: space.md, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Show me in SampConnect Network
        </Text>
        <Ionicons
          name={on ? 'toggle' : 'toggle-outline'}
          size={34}
          color={on ? theme.colors.accent : theme.colors.textSubtle}
          accessibilityRole="switch"
          accessibilityState={{ checked: on }}
          onPress={() => {
            setListed(!on);
            void engine
              .netNow('PUT', '/v1/network/link/listing', { listed: !on })
              .then(() => link.reload())
              .catch(() => setListed(on));
          }}
        />
      </View>
      <Text variant="meta" tone="muted">
        Your organization lists its members so people in other companies can find, follow and
        connect with you by name, designation and department. Turn off to stay hidden.
      </Text>
    </Glass>
  );
}
