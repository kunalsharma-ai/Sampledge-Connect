import { Ionicons } from '@expo/vector-icons';
import { isWorkspaceOwner, type TenantPermission } from '@sampledge/contracts';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../state/AppProvider';
import { useInNetwork } from '../state/useNetwork';
import { canAdmin, useWorkspaceAccess } from '../state/useWorkspaceAccess';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Text } from './Text';

/**
 * Workspace admin screens (Administration, Integrations, Branding, AI assistant, organization
 * rules) are for the workspace owner and for super admins the owner gave those powers to
 * (`needs`: any one is enough). Anyone else who reaches one by a link sees this note instead;
 * the server refuses their calls too (docs/workspace-admins.md, docs/navigation.md).
 */
export function OwnerOnly({
  children,
  needs,
}: {
  children: ReactNode;
  needs?: readonly TenantPermission[];
}) {
  const { session, sessionState } = useApp();
  const network = useInNetwork();
  const access = useWorkspaceAccess();
  const { theme } = useTheme();
  if (
    sessionState === 'demo' ||
    (!network &&
      (isWorkspaceOwner(session?.user.role) || canAdmin(access, session?.user.role, needs)))
  )
    return <>{children}</>;
  return (
    <View style={styles.wrap} testID="owner-only">
      <Glass style={styles.card}>
        <View style={[styles.icon, { backgroundColor: alpha(theme.colors.accent, 0.14) }]}>
          <Ionicons name="lock-closed-outline" size={26} color={theme.colors.accent} />
        </View>
        <Text variant="title" style={{ textAlign: 'center' }}>
          Only the workspace owner or a Super Admin with this access can open this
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
