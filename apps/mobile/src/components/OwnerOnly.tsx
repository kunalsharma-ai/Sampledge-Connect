import { Ionicons } from '@expo/vector-icons';
import { isWorkspaceOwner } from '@sampledge/contracts';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../state/AppProvider';
import { useInNetwork } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Text } from './Text';

/**
 * Workspace admin screens (Administration, Integrations, Branding, AI assistant, organization
 * rules) are the workspace owner's only. Anyone else who reaches one by a link sees this note
 * instead; the server refuses their calls too (docs/navigation.md → Who sees what).
 */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { session, sessionState } = useApp();
  const network = useInNetwork();
  const { theme } = useTheme();
  if (sessionState === 'demo' || (!network && isWorkspaceOwner(session?.user.role)))
    return <>{children}</>;
  return (
    <View style={styles.wrap} testID="owner-only">
      <Glass style={styles.card}>
        <View style={[styles.icon, { backgroundColor: alpha(theme.colors.accent, 0.14) }]}>
          <Ionicons name="lock-closed-outline" size={26} color={theme.colors.accent} />
        </View>
        <Text variant="title" style={{ textAlign: 'center' }}>
          Only the workspace owner can open this
        </Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Ask your workspace owner if something here needs changing.
        </Text>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: space.lg },
  card: { alignItems: 'center', gap: space.md, padding: space.xl, borderRadius: radius.xl },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
