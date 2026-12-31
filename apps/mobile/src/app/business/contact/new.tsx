import {
  CrmContactInputSchema,
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LIFECYCLE_LABELS,
  LIFECYCLE_STAGES,
  type CrmContactDetail,
  type CrmKind,
  type LeadSource,
  type LifecycleStage,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { FieldInput, Pill, businessStyles as bs } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

/**
 * Add a lead, customer or company. Opened from the CRM, or from a Business Inbox conversation
 * (`?inboxClientId=…&name=…`), which links the two so the conversation shows in the timeline.
 */
export default function NewContactScreen() {
  const params = useLocalSearchParams<{
    inboxClientId?: string;
    name?: string;
    email?: string;
    phone?: string;
  }>();
  const act = useBusinessAct();
  const [kind, setKind] = useState<CrmKind>('person');
  const [name, setName] = useState(params.name ?? '');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [phone, setPhone] = useState(params.phone ?? '');
  const [birthday, setBirthday] = useState('');
  const [source, setSource] = useState<LeadSource>(params.inboxClientId ? 'inbox' : 'manual');
  const [lifecycle, setLifecycle] = useState<LifecycleStage>('lead');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const save = () => {
    const body = {
      kind,
      name,
      title: title || null,
      emails: email.trim() ? [email.trim()] : [],
      phones: phone.trim() ? [phone.trim()] : [],
      birthday: (kind === 'person' && birthday.trim()) || null,
      source,
      lifecycle: kind === 'company' ? 'customer' : lifecycle,
      inboxClientId: params.inboxClientId ?? null,
    };
    const parsed = CrmContactInputSchema.safeParse(body);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return setErrors(e);
    }
    setErrors({});
    setBusy(true);
    act<CrmContactDetail>('POST', '/v1/business/crm/contacts', body)
      .then((c) => router.replace(`/business/contact/${c.id}`))
      .catch((e: Error) => Alert.alert('Couldn’t add', e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: params.inboxClientId ? 'Add to CRM' : 'New contact' }} />
      <ScrollView contentContainerStyle={bs.body} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Pill label="Person" on={kind === 'person'} onPress={() => setKind('person')} />
          <Pill label="Company" on={kind === 'company'} onPress={() => setKind('company')} />
        </View>
        <FieldInput label="Name" value={name} onChangeText={setName} error={errors.name} />
        {kind === 'person' ? (
          <FieldInput label="Job title" value={title} onChangeText={setTitle} />
        ) : null}
        <FieldInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          error={errors.emails}
        />
        <FieldInput
          label="Phone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          error={errors.phones}
        />
        {kind === 'person' ? (
          <FieldInput
            label="Birthday (optional)"
            value={birthday}
            onChangeText={setBirthday}
            placeholder="1990-04-23"
            keyboardType="numbers-and-punctuation"
            error={errors.birthday}
          />
        ) : null}
        {kind === 'person' ? (
          <>
            <Text variant="label" tone="muted">
              Stage
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {LIFECYCLE_STAGES.filter((l) => l !== 'inactive' && l !== 'lost').map((l) => (
                <Pill
                  key={l}
                  label={LIFECYCLE_LABELS[l]}
                  on={lifecycle === l}
                  onPress={() => setLifecycle(l)}
                />
              ))}
            </View>
          </>
        ) : null}
        <Text variant="label" tone="muted">
          Where they came from
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {LEAD_SOURCES.map((s) => (
            <Pill
              key={s}
              label={LEAD_SOURCE_LABELS[s]}
              on={source === s}
              onPress={() => setSource(s)}
            />
          ))}
        </View>
        <Button title="Save" icon="checkmark" busy={busy} onPress={save} />
      </ScrollView>
    </Screen>
  );
}
