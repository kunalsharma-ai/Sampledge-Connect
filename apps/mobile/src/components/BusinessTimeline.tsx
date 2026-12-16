import { Ionicons } from '@expo/vector-icons';
import { LIFECYCLE_LABELS, type CrmActivity, type CrmContact } from '@sampledge/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../state/useBusiness';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import {
  Card,
  FieldInput,
  Pill,
  businessStyles as bs,
  followUpChoices,
  shortWhen,
} from './BusinessBits';
import { Text } from './Text';

type Kind = 'note' | 'follow_up' | 'call' | 'meeting' | 'email';
const KINDS: { key: Kind; label: string }[] = [
  { key: 'note', label: 'Note' },
  { key: 'follow_up', label: 'Follow-up' },
  { key: 'call', label: 'Call' },
  { key: 'meeting', label: 'Meeting' },
  { key: 'email', label: 'Email' },
];
const ICON: Partial<Record<CrmActivity['kind'], keyof typeof Ionicons.glyphMap>> = {
  note: 'document-text-outline',
  follow_up: 'alarm-outline',
  call: 'call-outline',
  meeting: 'people-outline',
  email: 'mail-outline',
  created: 'sparkles-outline',
  stage: 'swap-horizontal-outline',
  won: 'trophy-outline',
  lost: 'close-circle-outline',
  assigned: 'person-add-outline',
  conversation: 'chatbubbles-outline',
  lifecycle: 'flag-outline',
};

/** The customer timeline with "add a note / follow-up / call / meeting / email" (CRM). */
export function Timeline({
  contactId,
  dealId,
  items,
  onChanged,
}: {
  contactId?: string;
  dealId?: string;
  items: CrmActivity[];
  onChanged: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const act = useBusinessAct();
  const [kind, setKind] = useState<Kind>('note');
  const [text, setText] = useState('');
  const [due, setDue] = useState(followUpChoices()[0]!.at);
  const [busy, setBusy] = useState(false);

  const add = () => {
    if (!text.trim()) return;
    setBusy(true);
    act('POST', '/v1/business/crm/activities', {
      kind,
      text: text.trim(),
      contactId: contactId ?? null,
      dealId: dealId ?? null,
      dueAt: kind === 'follow_up' ? due : null,
    })
      .then(() => {
        setText('');
        onChanged();
      })
      .catch((e: Error) => Alert.alert('Couldn’t add', e.message))
      .finally(() => setBusy(false));
  };
  const toggle = (a: CrmActivity) =>
    act('PUT', `/v1/business/crm/activities/${a.id}/done`, { done: !a.done })
      .then(onChanged)
      .catch((e: Error) => Alert.alert('Couldn’t update', e.message));

  return (
    <Card title="Timeline">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {KINDS.map((k) => (
          <Pill key={k.key} label={k.label} on={kind === k.key} onPress={() => setKind(k.key)} />
        ))}
      </View>
      <View style={{ marginTop: space.sm, gap: space.sm }}>
        <FieldInput
          label={kind === 'follow_up' ? 'What to follow up on' : 'What happened'}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={4000}
        />
        {kind === 'follow_up' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {followUpChoices().map((f) => (
              <Pill key={f.key} label={f.label} on={due === f.at} onPress={() => setDue(f.at)} />
            ))}
          </View>
        ) : null}
        <Button title="Add" icon="add" busy={busy} disabled={!text.trim()} onPress={add} />
      </View>
      <View style={{ marginTop: space.md }}>
        {items.length === 0 ? (
          <Text tone="muted">Nothing yet.</Text>
        ) : (
          items.map((a) => (
            <View key={a.id} style={[bs.rowItem, { alignItems: 'flex-start' }]}>
              {a.kind === 'follow_up' ? (
                <Pressable
                  onPress={() => void toggle(a)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: a.done }}
                  accessibilityLabel={`Done: ${a.text}`}
                  hitSlop={8}
                >
                  <Ionicons
                    name={a.done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={a.done ? c.success : c.accent}
                  />
                </Pressable>
              ) : (
                <Ionicons name={ICON[a.kind] ?? 'ellipse-outline'} size={18} color={c.textSubtle} />
              )}
              <View style={{ flex: 1 }}>
                <Text
                  style={a.done ? { textDecorationLine: 'line-through', color: c.textMuted } : null}
                >
                  {a.text}
                </Text>
                <Text variant="meta" tone="subtle">
                  {[
                    a.kind === 'follow_up' && a.dueAt
                      ? `Due ${shortWhen(a.dueAt)}`
                      : shortWhen(a.at),
                    a.actorName,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </Card>
  );
}

/**
 * Business Inbox → conversation details → CRM: open the linked contact, or add this customer
 * to the CRM as a lead. Only shown to people with the CRM module.
 */
export function InboxCrmLink({
  client,
}: {
  client: { clientId: string; name: string; email: string | null; phone: string | null };
}) {
  const me = useBusinessMe();
  const link = useBusinessPath<{ contact: CrmContact | null }>(
    me.modules.includes('crm') ? `/v1/business/crm/inbox-clients/${client.clientId}` : null,
    ['contacts'],
  );
  if (!me.modules.includes('crm') || !link.data) return null;
  const c = link.data.contact;
  return (
    <Card title="CRM">
      {c ? (
        <>
          <Text tone="muted">
            {LIFECYCLE_LABELS[c.lifecycle]} · Score {c.score.value}
            {c.openDeals ? ` · ${c.openDeals} open deal${c.openDeals === 1 ? '' : 's'}` : ''}
          </Text>
          <Button
            kind="quiet"
            icon="open-outline"
            title="Open in CRM"
            onPress={() => router.push(`/business/contact/${c.id}`)}
          />
        </>
      ) : (
        <>
          <Text tone="muted">This customer isn’t in your CRM yet.</Text>
          <Button
            icon="person-add-outline"
            title="Add to CRM as a lead"
            onPress={() =>
              router.push({
                pathname: '/business/contact/new',
                params: {
                  inboxClientId: client.clientId,
                  name: client.name,
                  email: client.email ?? '',
                  phone: client.phone ?? '',
                },
              })
            }
          />
        </>
      )}
    </Card>
  );
}
