import type { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { useState } from 'react';
import { OptionsSheet } from '../components/ChatSpaces';
import { HeaderButton } from './AppHeader';

export interface HeaderMenuItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

/**
 * The ⋮ of a tab header: everything past the one or two actions people use all the time, so the
 * title keeps its room on small phones.
 */
export function HeaderMenu({ title, items }: { title: string; items: HeaderMenuItem[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderButton
        icon="ellipsis-vertical"
        label={t('More options')}
        onPress={() => setOpen(true)}
        testID="header-menu"
      />
      <OptionsSheet
        visible={open}
        title={title}
        options={items}
        onPick={(key) => items.find((x) => x.key === key)?.onPress()}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
