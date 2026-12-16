import { Ionicons } from '@expo/vector-icons';
import {
  BUSINESS_CATEGORIES,
  BusinessProfileSchema,
  DAY_NAMES,
  isOpenAt,
  type BusinessProfile,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import {
  BUSINESS_GRADIENT,
  Card,
  FieldInput,
  Pill,
  businessStyles as bs,
} from '../../components/BusinessBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { radius, space } from '../../theme/themes';

type Loaded = BusinessProfile & { canEdit: boolean };
const FIELDS = [
  ['name', 'Business name'],
  ['description', 'About the business'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['website', 'Website'],
  ['address', 'Address'],
  ['timezone', 'Time zone'],
] as const;
type Key = (typeof FIELDS)[number][0] | 'category';

/** Business → Business profile on the phone: see it as customers do; managers edit it. */
export default function BusinessProfileScreen() {
  const act = useBusinessAct();
  const p = useBusinessPath<Loaded>('/v1/business/profile', ['profile']);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<Record<Key, string>>({} as Record<Key, string>);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const x = p.data;
  useEffect(() => {
    if (!x || edit) return;
    setDraft({
      name: x.name,
      category: x.category ?? '',
      description: x.description ?? '',
      email: x.email ?? '',
      phone: x.phone ?? '',
      website: x.website ?? '',
      address: x.address ?? '',
      timezone: x.timezone ?? '',
    });
  }, [x, edit]);

  const save = () => {
    if (!x) return;
    // Hours are edited on the web; the phone keeps them as they are.
    const body = { ...draft, hours: x.hours };
    const parsed = BusinessProfileSchema.safeParse(body);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return setErrors(e);
    }
    setErrors({});
    setBusy(true);
    act('PUT', '/v1/business/profile', body)
      .then(() => {
        setEdit(false);
        p.reload();
      })
      .catch((e: Error) => Alert.alert('Couldn’t save', e.message))
      .finally(() => setBusy(false));
  };

  if (!x)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Business profile' }} />
        <View style={bs.empty}>
          <Text tone={p.error ? 'danger' : 'muted'}>{p.error ?? 'Loading…'}</Text>
        </View>
      </Screen>
    );

  const now = new Date();
  const open = isOpenAt(
    x.hours,
    now.getDay(),
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Business profile' }} />
      <ScrollView contentContainerStyle={bs.body} keyboardShouldPersistTaps="handled">
        {edit ? (
          <>
            {FIELDS.map(([k, label]) => (
              <FieldInput
                key={k}
                label={label}
                value={draft[k] ?? ''}
                onChangeText={(v) => setDraft({ ...draft, [k]: v })}
                multiline={k === 'description'}
                autoCapitalize={k === 'email' || k === 'website' ? 'none' : 'sentences'}
                error={errors[k]}
              />
            ))}
            <Text variant="label" tone="muted">
              Category
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {BUSINESS_CATEGORIES.map((cat) => (
                <Pill
                  key={cat}
                  label={cat}
                  on={draft.category === cat}
                  onPress={() => setDraft({ ...draft, category: cat })}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Save"
                icon="checkmark"
                busy={busy}
                onPress={save}
                style={{ flex: 1 }}
              />
              <Button kind="quiet" title="Cancel" onPress={() => setEdit(false)} />
            </View>
          </>
        ) : (
          <>
            <View style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
              <LinearGradient
                colors={[...BUSINESS_GRADIENT]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ padding: space.lg, gap: 6 }}
              >
                <Ionicons name="storefront" size={28} color="#fff" />
                <Text variant="title" style={{ color: '#fff' }}>
                  {x.name}
                </Text>
                <Text variant="label" style={{ color: 'rgba(255,255,255,0.85)' }}>
                  {[x.category, open === null ? null : open ? 'Open now' : 'Closed now']
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </LinearGradient>
            </View>
            {x.description ? <Text tone="muted">{x.description}</Text> : null}
            <Card title="Contact">
              {[x.email, x.phone, x.website, x.address].filter(Boolean).length ? (
                [x.email, x.phone, x.website, x.address]
                  .filter(Boolean)
                  .map((v) => <Text key={v as string}>{v}</Text>)
              ) : (
                <Text tone="muted">No contact details yet.</Text>
              )}
            </Card>
            <Card title="Hours">
              {x.hours.length ? (
                x.hours.map((h) => (
                  <View key={h.day} style={{ flexDirection: 'row', paddingVertical: 2 }}>
                    <Text style={{ flex: 1 }}>{DAY_NAMES[h.day]}</Text>
                    <Text tone="muted">{h.closed ? 'Closed' : `${h.open} – ${h.close}`}</Text>
                  </View>
                ))
              ) : (
                <Text tone="muted">No hours set.</Text>
              )}
            </Card>
            {x.canEdit ? (
              <Button
                kind="quiet"
                icon="create-outline"
                title="Edit profile"
                onPress={() => setEdit(true)}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
