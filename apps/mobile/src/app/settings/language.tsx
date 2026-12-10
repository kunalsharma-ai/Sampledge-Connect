import { View } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import { LanguageList } from '../../components/LanguagePicker';
import { Text } from '../../components/Text';
import { space } from '../../theme/themes';

/** Settings › Language: the same list as the header's language button. */
export default function LanguageSettings() {
  const t = useT();
  return (
    <View style={{ flex: 1, padding: space.lg, gap: space.sm }}>
      <Text variant="meta" tone="muted">
        {t(
          'Menus, buttons, dates and numbers in your language. Saved to your account and synced to all your devices.',
        )}
      </Text>
      <LanguageList />
    </View>
  );
}
