import { Ionicons } from '@expo/vector-icons';
import {
  PROSPECT_STATUS_LABELS,
  initialsOf,
  inviteShareLinks,
  uuidv7,
  type Prospect,
  type ProspectInvite,
  type ProspectStatus,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { MessagePicker } from '../../components/InviteBits';
import { Empty, Field, SmallButton, Tag, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Filter = 'all' | ProspectStatus;
const remindIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
};

/**
 * To invite (docs/discovery.md): your private list of people to bring to SampConnect, with the
 * LinkedIn link you pasted, status (to invite, invited, joined, connected) and reminders.
 */
export default function ToInvite() {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const params = useLocalSearchParams<{
    add?: string;
    name?: string;
    title?: string;
    company?: string;
  }>();
  const { data, reload } = useNet<Prospect[]>('/v1/network/prospects');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Partial<Prospect> | null>(null);
  const [sent, setSent] = useState<ProspectInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (params.add)
      setEditing({
        name: params.name ?? '',
        title: params.title || null,
        company: params.company || null,
      });
  }, [params.add, params.name, params.title, params.company]);
  const list = (data ?? []).filter((p) => filter === 'all' || p.status === filter);
  const n = (s: ProspectStatus) => (data ?? []).filter((p) => p.status === s).length;

  const invite = (p: Prospect, channel: 'linkedin' | 'whatsapp' | 'email' | 'sms' | 'link') =>
    void engine
      .netNow<ProspectInvite>('POST', `/v1/network/prospects/${p.prospectId}/invite`, {
        clientActionId: uuidv7(),
        channel,
      })
      .then((r) => {
        setSent(r);
        void reload();
      })
      .catch((e) => setError(netErrorText(e)));

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 100 }}>
        <Text variant="meta" tone="muted">
          Only you see this list. Paste a LinkedIn profile link you found, invite them in one tap,
          and we’ll mark them joined and connected when they sign up.
        </Text>
        <Chips
          label="Status"
          options={[
            { key: 'all', label: `All (${data?.length ?? 0})` },
            { key: 'to_invite', label: `To invite (${n('to_invite')})` },
            { key: 'invited', label: `Invited (${n('invited')})` },
            { key: 'joined', label: `Joined (${n('joined')})` },
            { key: 'connected', label: `Connected (${n('connected')})` },
          ]}
          selected={[filter]}
          onToggle={setFilter}
        />
        <Button title="Add person" onPress={() => setEditing({})} />
        {error ? (
          <Text tone="danger" variant="meta">
            {error}
          </Text>
        ) : null}
        {data && !list.length ? (
          <Empty
            icon="people-outline"
            title={filter === 'all' ? 'No one on your list yet' : 'No one here'}
            body="Add people you met at events, clients and colleagues you want on SampConnect."
          />
        ) : null}
        {list.map((p) => (
          <Glass key={p.prospectId} style={{ padding: space.md, gap: space.sm }}>
            <View style={styles.head}>
              <View style={[styles.avatar, { backgroundColor: alpha(theme.colors.accent, 0.14) }]}>
                <Text variant="label" style={{ color: theme.colors.accent }}>
                  {initialsOf(p.name)}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {p.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {[p.title, p.company].filter(Boolean).join(' · ') || p.email || p.phone || ' '}
                </Text>
              </View>
              <Tag accent={p.status !== 'to_invite'} text={PROSPECT_STATUS_LABELS[p.status]} />
            </View>
            {p.remindAt && (p.status === 'to_invite' || p.status === 'invited') ? (
              <Text variant="meta" style={{ color: theme.colors.warning }}>
                <Ionicons name="alarm-outline" size={12} /> Remind me{' '}
                {new Date(p.remindAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
              </Text>
            ) : null}
            {p.note ? (
              <Text variant="meta" tone="subtle">
                {p.note}
              </Text>
            ) : null}
            <View style={styles.row}>
              {p.person ? (
                <SmallButton
                  icon="person-outline"
                  title={`@${p.person.handle}`}
                  onPress={() =>
                    router.push({
                      pathname: '/network/person/[id]',
                      params: { id: p.person!.userId },
                    })
                  }
                />
              ) : (
                <>
                  {p.linkedinUrl ? (
                    <SmallButton
                      kind="primary"
                      icon="logo-linkedin"
                      title="LinkedIn"
                      onPress={() => invite(p, 'linkedin')}
                    />
                  ) : null}
                  <SmallButton
                    icon="logo-whatsapp"
                    title="WhatsApp"
                    onPress={() => invite(p, 'whatsapp')}
                  />
                  {p.email ? (
                    <SmallButton
                      icon="mail-outline"
                      title="Email"
                      onPress={() => invite(p, 'email')}
                    />
                  ) : null}
                  {p.phone ? (
                    <SmallButton
                      icon="chatbox-outline"
                      title="Text"
                      onPress={() => invite(p, 'sms')}
                    />
                  ) : null}
                </>
              )}
              <SmallButton
                icon="create-outline"
                accessibilityLabel={`Edit ${p.name}`}
                onPress={() => setEditing(p)}
              />
              <SmallButton
                kind="danger"
                icon="trash-outline"
                accessibilityLabel={`Remove ${p.name}`}
                onPress={() =>
                  void engine.netAct({
                    method: 'DELETE',
                    path: `/v1/network/prospects/${p.prospectId}`,
                    label: `Removing ${p.name}`,
                    scopes: ['prospects'],
                  })
                }
              />
            </View>
          </Glass>
        ))}
      </ScrollView>
      <ProspectSheet initial={editing} onClose={() => setEditing(null)} />
      <Modal
        visible={!!sent}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSent(null)}
      >
        {sent ? (
          <Screen>
            <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
              <Text variant="heading">Invite {sent.prospect.name}</Text>
              <Text variant="meta" tone="muted">
                {sent.delivery === 'sent'
                  ? 'Sent. You can also share the message below.'
                  : 'Copy the message and send it, or open the app with it filled in.'}
              </Text>
              <MessagePicker messages={sent.messages} />
              <View style={styles.row}>
                {sent.prospect.linkedinUrl ? (
                  <SmallButton
                    kind="primary"
                    icon="logo-linkedin"
                    title="Copy and open LinkedIn"
                    onPress={() =>
                      void Clipboard.setStringAsync(sent.messages.linkedin).then(() =>
                        Linking.openURL(sent.prospect.linkedinUrl!),
                      )
                    }
                  />
                ) : null}
                <SmallButton
                  icon="logo-whatsapp"
                  title="WhatsApp"
                  onPress={() =>
                    void Linking.openURL(inviteShareLinks(sent.url, sent.messages).whatsapp)
                  }
                />
              </View>
              <Button title="Done" kind="quiet" onPress={() => setSent(null)} />
            </ScrollView>
          </Screen>
        ) : null}
      </Modal>
    </Screen>
  );
}

function ProspectSheet({
  initial,
  onClose,
}: {
  initial: Partial<Prospect> | null;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const editing = !!initial?.prospectId;
  const [f, setF] = useState({
    name: '',
    linkedinUrl: '',
    title: '',
    company: '',
    email: '',
    phone: '',
    note: '',
    remind: 'none' as 'none' | 'keep' | '1' | '3' | '7',
  });
  useEffect(() => {
    if (!initial) return;
    setF({
      name: initial.name ?? '',
      linkedinUrl: initial.linkedinUrl ?? '',
      title: initial.title ?? '',
      company: initial.company ?? '',
      email: initial.email ?? '',
      phone: initial.phone ?? '',
      note: initial.note ?? '',
      remind: initial.remindAt ? 'keep' : 'none',
    });
  }, [initial]);
  const save = () => {
    const remindAt =
      f.remind === 'keep'
        ? undefined
        : f.remind === 'none'
          ? editing
            ? null
            : undefined
          : remindIn(Number(f.remind));
    const body = {
      name: f.name.trim(),
      linkedinUrl: f.linkedinUrl,
      title: f.title,
      company: f.company,
      email: f.email,
      phone: f.phone,
      note: f.note,
      ...(remindAt !== undefined ? { remindAt } : {}),
    };
    void engine.netAct({
      method: editing ? 'PATCH' : 'POST',
      path: editing ? `/v1/network/prospects/${initial!.prospectId}` : '/v1/network/prospects',
      body: editing ? body : { clientActionId: uuidv7(), ...body },
      label: `${editing ? 'Updating' : 'Adding'} ${f.name.trim()}`,
      scopes: ['prospects'],
    });
    onClose();
  };
  return (
    <Modal
      visible={!!initial}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <Screen>
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="heading">{editing ? `Edit ${initial?.name}` : 'Add to To invite'}</Text>
          <Text variant="meta" tone="muted">
            Only you see this. Paste their LinkedIn profile link from your browser.
          </Text>
          <Field
            label="Name"
            value={f.name}
            onChangeText={(v) => setF({ ...f, name: v })}
            autoCapitalize="words"
          />
          <Field
            label="LinkedIn profile link"
            value={f.linkedinUrl}
            onChangeText={(v) => setF({ ...f, linkedinUrl: v })}
            autoCapitalize="none"
            placeholder="linkedin.com/in/meera-shah"
          />
          <Field
            label="Designation"
            value={f.title}
            onChangeText={(v) => setF({ ...f, title: v })}
          />
          <Field
            label="Company"
            value={f.company}
            onChangeText={(v) => setF({ ...f, company: v })}
          />
          <Field
            label="Email (optional)"
            value={f.email}
            onChangeText={(v) => setF({ ...f, email: v })}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <Field
            label="Mobile (optional)"
            value={f.phone}
            onChangeText={(v) => setF({ ...f, phone: v })}
            keyboardType="phone-pad"
          />
          <Field
            label="Note"
            value={f.note}
            onChangeText={(v) => setF({ ...f, note: v })}
            multiline
          />
          <Text variant="label" tone="muted">
            Remind me to invite them
          </Text>
          <Chips
            label="Remind me"
            options={[
              { key: 'none', label: 'No reminder' },
              ...(initial?.remindAt ? [{ key: 'keep' as const, label: 'Keep current' }] : []),
              { key: '1', label: 'Tomorrow' },
              { key: '3', label: 'In 3 days' },
              { key: '7', label: 'Next week' },
            ]}
            selected={[f.remind]}
            onToggle={(v) => setF({ ...f, remind: v })}
          />
          <Button title={editing ? 'Save' : 'Add'} disabled={!f.name.trim()} onPress={save} />
          <Button title="Cancel" kind="quiet" onPress={onClose} />
        </ScrollView>
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
