import { Ionicons } from '@expo/vector-icons';
import {
  checkPhone,
  countryByCode,
  formatPhoneAsYouType,
  searchCountries,
  type Country,
} from '@sampledge/contracts';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { AuthField, type FieldState } from './AuthField';
import { useI18n, useT } from '@sampledge/i18n/react';

/** Country names in the person's language (Intl.DisplayNames), English when unavailable. */
export function useCountryName(): (c: Country) => string {
  const { locale } = useI18n();
  return useMemo(() => {
    let names: { of(code: string): string | undefined } | null = null;
    try {
      const DN = (Intl as { DisplayNames?: typeof Intl.DisplayNames }).DisplayNames;
      if (DN) names = new DN([locale], { type: 'region' });
    } catch {
      /* engine without DisplayNames: English names */
    }
    return (c: Country) => {
      try {
        return names?.of(c.code) ?? c.name;
      } catch {
        return c.name;
      }
    };
  }, [locale]);
}

/**
 * Country list with search by name, ISO code or calling code. Each row: flag, full name,
 * ISO code and calling code. Data from libphonenumber-js via @sampledge/contracts.
 */
export function CountrySheet({
  visible,
  value,
  onPick,
  onClose,
  title,
}: {
  visible: boolean;
  value: string | null;
  onPick: (c: Country) => void;
  onClose: () => void;
  title?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const nameOf = useCountryName();
  const [q, setQ] = useState('');
  // English names, codes and calling codes, plus names in the person's language.
  const results = useMemo(() => {
    const en = searchCountries(q);
    const lq = q.trim().toLocaleLowerCase();
    if (!lq) return en;
    const seen = new Set(en.map((x) => x.code));
    const local = searchCountries('').filter(
      (x) => !seen.has(x.code) && nameOf(x).toLocaleLowerCase().includes(lq),
    );
    return [...local, ...en];
  }, [q, nameOf]);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      transparent={false}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.sheetHead}>
          <Text variant="title">{title ?? t('Choose country')}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('Close')}
            hitSlop={8}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <View style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus
            autoCorrect={false}
            placeholder={t('Search country, code or +dial code')}
            placeholderTextColor={c.textSubtle}
            accessibilityLabel={t('Search countries')}
            style={{
              flex: 1,
              color: c.text,
              fontWeight: weights.regular,
              fontSize: 16,
              height: 44,
            }}
          />
        </View>
        <FlatList
          data={results}
          keyExtractor={(x) => x.code}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          ListEmptyComponent={
            <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
              {t('No country matches “{query}”.', { query: q })}
            </Text>
          }
          renderItem={({ item }) => {
            const on = item.code === value;
            return (
              <Pressable
                onPress={() => {
                  onPick(item);
                  setQ('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${nameOf(item)}, ${item.code}, ${item.dialCode}`}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: on
                      ? c.surfaceRaised
                      : pressed
                        ? c.surfaceSunken
                        : 'transparent',
                  },
                ]}
              >
                <Text style={styles.flag}>{item.flag}</Text>
                <Text variant={on ? 'bodyStrong' : 'body'} style={{ flex: 1 }} numberOfLines={1}>
                  {nameOf(item)}
                </Text>
                <View style={[styles.iso, { backgroundColor: c.surfaceSunken }]}>
                  <Text variant="meta" tone="muted">
                    {item.code}
                  </Text>
                </View>
                <Text
                  variant="label"
                  tone="muted"
                  style={{ width: 52, textAlign: 'right', writingDirection: 'ltr' }}
                >
                  {item.dialCode}
                </Text>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** "Country" field showing flag, name, ISO code and calling code. */
export function CountryField({
  value,
  onChange,
  label: labelProp,
}: {
  value: string | null;
  onChange: (code: string) => void;
  label?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const nameOf = useCountryName();
  const label = labelProp ?? t('Country');
  const [open, setOpen] = useState(false);
  const country = countryByCode(value);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${country ? `${nameOf(country)} ${country.dialCode}` : t('choose')}`}
        style={[
          styles.countryBox,
          { borderColor: country ? c.success : c.border, backgroundColor: c.surfaceSunken },
        ]}
      >
        <Text style={styles.flag}>{country?.flag ?? '🌐'}</Text>
        <Text style={{ flex: 1 }} numberOfLines={1}>
          {country ? nameOf(country) : t('Choose your country')}
        </Text>
        {country ? (
          <Text variant="label" tone="muted">
            {country.code} · {country.dialCode}
          </Text>
        ) : null}
        <Ionicons name="chevron-down" size={18} color={c.textSubtle} />
      </Pressable>
      <CountrySheet
        visible={open}
        value={value}
        title={label}
        onClose={() => setOpen(false)}
        onPick={(x) => {
          onChange(x.code);
          setOpen(false);
        }}
      />
    </View>
  );
}

export interface PhoneValue {
  country: string;
  national: string;
}
export const phoneE164 = (v: PhoneValue) => checkPhone(v.national, v.country).e164;

/** Mobile number with a flag + calling-code button. Typing "+44 ..." switches the country. */
export function PhoneField({
  value,
  onChange,
  showErrors,
  label: labelProp,
}: {
  value: PhoneValue;
  onChange: (v: PhoneValue) => void;
  showErrors?: boolean;
  label?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const nameOf = useCountryName();
  const label = labelProp ?? t('Mobile number');
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const country = countryByCode(value.country);
  const check = checkPhone(value.national, value.country);
  const state: FieldState = check.valid
    ? 'valid'
    : ((touched || showErrors) && !check.empty) || (showErrors && check.empty)
      ? 'invalid'
      : 'idle';
  return (
    <>
      <AuthField
        ref={input}
        label={label}
        value={value.national}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        placeholder={t('Mobile number')}
        state={state}
        error={
          check.empty
            ? t('Enter your mobile number.')
            : country
              ? t('That isn’t a valid {country} number.', { country: nameOf(country) })
              : t('That isn’t a valid number. Check the digits and the country.')
        }
        success={check.international}
        onBlur={() => setTouched(true)}
        onChangeText={(raw) => {
          const typed = raw.trim().startsWith('+') ? checkPhone(raw, value.country).country : null;
          const cc = typed ?? value.country;
          onChange({
            country: cc,
            national: raw.length < value.national.length ? raw : formatPhoneAsYouType(raw, cc),
          });
        }}
        leading={
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={
              country
                ? t('Country code: {country}', {
                    country: `${nameOf(country)} ${country.dialCode}`,
                  })
                : t('Country code: choose')
            }
            style={[styles.code, { borderRightColor: c.border }]}
          >
            <Text style={styles.flag}>{country?.flag ?? '🌐'}</Text>
            <Text variant="bodyStrong">{country?.dialCode ?? '+'}</Text>
            <Ionicons name="chevron-down" size={14} color={c.textSubtle} />
          </Pressable>
        }
      />
      <CountrySheet
        visible={open}
        value={value.country}
        title={t('Country calling code')}
        onClose={() => setOpen(false)}
        onPick={(x) => {
          onChange({ country: x.code, national: value.national.replace(/^\+\d+\s*/, '') });
          setOpen(false);
          input.current?.focus();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    minHeight: 52,
  },
  flag: { fontSize: 22, lineHeight: 28 },
  iso: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  countryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
  },
  code: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: '60%',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
});
