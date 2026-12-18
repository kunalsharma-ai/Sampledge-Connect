import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { Text } from './Text';

/**
 * Tap any person's photo or name to open their profile card (docs/profiles.md → Open a profile
 * from anywhere). ProfilePreviewProvider fills this in; `null` (no provider) does nothing.
 * Rows that already do something on tap (a chat row, a picker) keep their own action: use
 * these only where the photo or name is not inside another Pressable.
 */
export const ProfileOpenerContext = createContext<((userId: string) => void) | null>(null);

export function useOpenProfile() {
  return useContext(ProfileOpenerContext);
}

/** A person's name that opens their profile card. */
export function PersonLink({
  userId,
  name,
  children,
  ...text
}: {
  userId: string | null | undefined;
  name: string;
  children?: ReactNode;
} & Omit<ComponentProps<typeof Text>, 'children' | 'onPress'>) {
  const open = useOpenProfile();
  const go = open && userId ? () => open(userId) : undefined;
  return (
    <Text
      {...text}
      onPress={go}
      suppressHighlighting
      accessibilityRole={go ? 'button' : undefined}
      accessibilityLabel={go ? `Open ${name}'s profile` : undefined}
    >
      {children ?? name}
    </Text>
  );
}

/** Wraps a photo so a tap opens that person's profile card. */
export function PersonPress({
  userId,
  name,
  children,
}: {
  userId: string | null | undefined;
  name: string;
  children: ReactNode;
}) {
  const open = useOpenProfile();
  if (!open || !userId) return <>{children}</>;
  return (
    <Pressable
      onPress={() => open(userId)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}'s profile`}
      hitSlop={4}
    >
      {children}
    </Pressable>
  );
}

/** "Asha, Ravi, You": names (strings or PersonLinks) separated by commas. */
export function joinPeople(names: ReactNode[]): ReactNode[] {
  return names.flatMap((n, i) => (i ? [', ', n] : [n]));
}
