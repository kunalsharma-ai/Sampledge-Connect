import {
  type CardBrand,
  type CreativeBrandState,
  EMPTY_CREATIVE_PREFS,
} from '@sampledge/contracts';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { uploadCardPhoto } from '../../lib/creativePhoto';
import { useWorkspace } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { Colors, Field } from './fields';

/**
 * The company strip at the foot of a card, as on the web: your organization's real name, logo
 * and colour where its rules allow (the server fills them in when it is sent), or your own
 * business in a personal account, remembered on all your devices.
 */
export function BrandField({
  value,
  onChange,
}: {
  value: CardBrand | undefined;
  onChange: (b: CardBrand | undefined) => void;
}) {
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const prefs = appearance.creative ?? EMPTY_CREATIVE_PREFS;
  const [state, setState] = useState<CreativeBrandState>({ brand: null, own: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    engine.creativeCall<CreativeBrandState>('GET', 'brand').then(
      (r) => here && setState(r),
      () => undefined, // Offline: the strip is left out.
    );
    return () => {
      here = false;
    };
  }, [engine]);
  const { brand: org, own } = state;
  if (!org && !own) return null;
  const set = (part: Partial<CardBrand>) => {
    const next = { ...value!, ...part };
    if (!next.logo) delete next.logo;
    onChange(next);
    choose({ creative: { ...prefs, brand: next } });
  };
  const start = (): CardBrand => {
    const kept = prefs.brand;
    if (org) return { ...org, sign: kept?.sign ?? '' };
    return kept && !kept.org
      ? kept
      : { org: false, name: '', color: '#12825c', sign: kept?.sign ?? '' };
  };
  const pickLogo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    setBusy(true);
    setError(null);
    try {
      set({ logo: (await uploadCardPhoto(engine, r.assets[0].uri, 400)).url });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <View style={[styles.box, { borderColor: c.border }]}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="label">{org ? `Add ${org.name}` : 'Add your business'}</Text>
          <Text variant="meta" tone="muted">
            {org
              ? 'Its logo, name and colour at the foot of the card.'
              : 'Your logo and name at the foot of the card.'}
          </Text>
        </View>
        <Switch
          value={!!value}
          onValueChange={(on) => onChange(on ? start() : undefined)}
          accessibilityLabel={org ? `Add ${org.name} to the card` : 'Add your business to the card'}
          testID="card-brand"
        />
      </View>
      {value ? (
        <>
          {own ? (
            <>
              <Field
                tall
                height={46}
                label="Business name"
                value={value.name}
                maxLength={60}
                onChangeText={(name) => set({ name })}
              />
              <View style={styles.row}>
                {value.logo ? (
                  <Image
                    source={{ uri: engine.serverUrl(value.logo) }}
                    contentFit="contain"
                    accessibilityLabel="Your logo"
                    style={{ width: 90, height: 34 }}
                  />
                ) : null}
                <Button
                  style={{ flex: 1 }}
                  kind="quiet"
                  title={value.logo ? 'Change the logo' : 'Add a logo'}
                  busy={busy}
                  onPress={() => void pickLogo()}
                />
                {value.logo ? (
                  <Button kind="quiet" title="Remove" onPress={() => set({ logo: undefined })} />
                ) : null}
              </View>
              <Colors
                label="Colour of the strip"
                value={value.color}
                onChange={(color) => set({ color })}
              />
            </>
          ) : null}
          <Field
            tall
            height={46}
            label="Signature"
            placeholder="Name, role"
            value={value.sign}
            maxLength={80}
            testID="card-sign"
            onChangeText={(sign) => set({ sign })}
          />
        </>
      ) : null}
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
