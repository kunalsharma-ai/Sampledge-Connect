import type { ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { LEGAL_DOCS, type LegalDocId, type LegalLive } from '@sampledge/contracts';
import { rich } from '@sampledge/i18n/react';
import { useLegalLang } from '../../lib/legal';
import { space } from '../../theme/themes';
import { Text } from '../Text';
import { CheckRow } from './AuthField';

type Urls = Partial<Record<LegalDocId, string>>;

function DocLink({ doc, title, url }: { doc: string; title: string; url: string }) {
  return (
    <Text
      key={doc}
      variant="label"
      tone="accent"
      accessibilityRole="link"
      onPress={() => void Linking.openURL(url)}
    >
      {title}
    </Text>
  );
}

const pageOf = (serverUrl: string, lang: string, doc: LegalDocId) =>
  `${serverUrl.trim().replace(/\/+$/, '')}/terms?lang=${lang}#${doc}`;

/** The box at sign-up, in the words MADP published. Never ticked for the person. */
export function LegalConsent({
  legal,
  serverUrl,
  checked,
  onChange,
  invalid,
  urls = {},
  children,
}: {
  legal: LegalLive | null;
  serverUrl: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  invalid?: boolean;
  urls?: Urls;
  children?: ReactNode;
}) {
  const lang = useLegalLang();
  if (!legal) return <View style={{ height: 64 }} />;
  const texts = legal.texts[lang];
  const parts = Object.fromEntries(
    LEGAL_DOCS.map((d) => [
      d,
      <DocLink
        key={d}
        doc={d}
        title={texts[d].title}
        url={urls[d] ?? pageOf(serverUrl, lang, d)}
      />,
    ]),
  );
  return (
    <View style={{ gap: space.xs }}>
      <CheckRow checked={checked} onChange={onChange} invalid={invalid}>
        <Text variant="label" tone="muted">
          {rich(texts.consent.signup, parts)}
        </Text>
      </CheckRow>
      <Text variant="meta" tone="muted">
        {texts.consent.note} {children}
      </Text>
    </View>
  );
}

/** Under the sign-in form: what applies, and where to read it. */
export function LegalLoginNote({
  legal,
  serverUrl,
}: {
  legal: LegalLive | null;
  serverUrl: string;
}) {
  const lang = useLegalLang();
  if (!legal) return null;
  const texts = legal.texts[lang];
  return (
    <View style={{ gap: space.xs, alignItems: 'center' }}>
      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        {texts.consent.login}
      </Text>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md }}
      >
        {LEGAL_DOCS.map((d) => (
          <DocLink key={d} doc={d} title={texts[d].title} url={pageOf(serverUrl, lang, d)} />
        ))}
      </View>
    </View>
  );
}
