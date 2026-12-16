import {
  CURRENCIES,
  CrmDealInputSchema,
  type CrmContactList,
  type CrmDeal,
  type PipelineView,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { FieldInput, Pill, businessStyles as bs } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

/** New deal in the pipeline, optionally for a contact (`?contactId=`). */
export default function NewDealScreen() {
  const params = useLocalSearchParams<{ contactId?: string }>();
  const act = useBusinessAct();
  const p = useBusinessPath<PipelineView>('/v1/business/crm/pipeline', ['pipeline']);
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>('INR');
  const [stageId, setStageId] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(params.contactId ?? null);
  const [contactName, setContactName] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const matches = useBusinessPath<CrmContactList>(
    !contactId && q.trim().length >= 2
      ? `/v1/business/crm/contacts?limit=5&q=${encodeURIComponent(q.trim())}`
      : null,
    ['contacts'],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const open = (p.data?.stages ?? []).filter((s) => s.kind === 'open');

  const save = () => {
    const body = {
      title,
      value: Number(value.replace(/[^\d.]/g, '')) || 0,
      currency,
      stageId: stageId ?? open[0]?.id ?? null,
      contactId,
    };
    const parsed = CrmDealInputSchema.safeParse(body);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return setErrors(e);
    }
    setErrors({});
    setBusy(true);
    act<CrmDeal>('POST', '/v1/business/crm/deals', body)
      .then((d) => router.replace(`/business/deal/${d.id}`))
      .catch((e: Error) => Alert.alert('Couldn’t add the deal', e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'New deal' }} />
      <ScrollView contentContainerStyle={bs.body} keyboardShouldPersistTaps="handled">
        <FieldInput label="Deal name" value={title} onChangeText={setTitle} error={errors.title} />
        <FieldInput
          label="Value"
          value={value}
          onChangeText={setValue}
          keyboardType="decimal-pad"
          error={errors.value}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {CURRENCIES.map((cur) => (
            <Pill key={cur} label={cur} on={currency === cur} onPress={() => setCurrency(cur)} />
          ))}
        </View>
        <Text variant="label" tone="muted">
          Stage
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {open.map((s) => (
            <Pill
              key={s.id}
              label={s.name}
              color={s.color}
              on={(stageId ?? open[0]?.id) === s.id}
              onPress={() => setStageId(s.id)}
            />
          ))}
        </View>
        <Text variant="label" tone="muted">
          Contact
        </Text>
        {contactId ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text style={{ flex: 1 }}>{contactName ?? 'Linked to the contact you came from'}</Text>
            {!params.contactId ? (
              <Button
                kind="quiet"
                title="Change"
                onPress={() => {
                  setContactId(null);
                  setContactName(null);
                }}
              />
            ) : null}
          </View>
        ) : (
          <>
            <FieldInput
              label="Find a contact (optional)"
              value={q}
              onChangeText={setQ}
              placeholder="Type a name"
            />
            {(matches.data?.items ?? []).map((m) => (
              <Pressable
                key={m.id}
                onPress={() => {
                  setContactId(m.id);
                  setContactName(m.name);
                }}
                style={bs.rowItem}
                accessibilityRole="button"
              >
                <Text style={{ flex: 1 }}>{m.name}</Text>
                <Text variant="meta" tone="muted">
                  {m.companyName ?? ''}
                </Text>
              </Pressable>
            ))}
          </>
        )}
        <Button title="Add deal" icon="checkmark" busy={busy} onPress={save} />
      </ScrollView>
    </Screen>
  );
}
