import { Ionicons } from '@expo/vector-icons';
import {
  PEOPLE_MATCH_LABELS,
  searchWords,
  uuidv7,
  type DiscoverPerson,
  type PeopleTypeahead,
  type RecentPeopleSearch,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { useNet } from '../state/useNetwork';
import { alpha, weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PersonAvatar } from './Avatar';
import { Glass } from './Glass';
import { Tag, netErrorText } from './NetworkBits';
import { Text } from './Text';

/** One line under a person: designation · company · city, from what they share with you. */
export function cardSummary(p: DiscoverPerson): string {
  const c = p.card;
  const job = [c.title, c.company].filter(Boolean).join(' at ');
  return [job || p.person.headline, c.city].filter(Boolean).join(' · ');
}

/**
 * The People search bar on the phone (docs/discovery.md → Search bar), Instagram/LinkedIn
 * style: one box for anyone on SampConnect, in any organization, by name, @Connect ID,
 * designation, company, skill, school or city. Recent searches when empty, suggestions as you
 * type, their profile on tap, and "See all results" for the full search with filters.
 */
export function PeopleSearchBar({
  value,
  onChange,
  onSubmit,
  onFocusChange,
}: {
  value: string;
  onChange: (q: string) => void;
  onSubmit: (q: string) => void;
  /** The screen hides its tabs while the search list is open. */
  onFocusChange?: (focused: boolean) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const recent = useNet<RecentPeopleSearch[]>('/v1/network/recent-searches');
  const [focused, setFocused] = useState(false);
  const [found, setFound] = useState<PeopleTypeahead | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const typed = searchWords(value).length > 0;

  useEffect(() => onFocusChange?.(focused), [focused, onFocusChange]);
  useEffect(() => {
    if (!typed) {
      setFound(null);
      setError(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      setBusy(true);
      engine
        .netTypeahead<PeopleTypeahead>(value)
        .then((r) => live && (setFound(r), setError(null)))
        .catch((e) => live && setError(netErrorText(e)))
        .finally(() => live && setBusy(false));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [value, typed, engine]);

  const record = (r: { query?: string; userId?: string }) =>
    void engine.netAct({
      method: 'POST',
      path: '/v1/network/recent-searches',
      body: { clientActionId: uuidv7(), ...r },
      label: r.query ? `Remembering “${r.query}”` : 'Remembering a person',
      scopes: ['recentSearches'],
    });
  const close = () => {
    input.current?.blur();
    setFocused(false);
  };
  const submit = (q: string) => {
    const t = q.trim();
    if (!searchWords(t).length) return;
    record({ query: t });
    close();
    onSubmit(t);
  };
  // Their SampConnect profile (Connect, Follow, Message, counts and lists), from either account.
  const openPerson = (userId: string) => {
    record({ userId });
    close();
    router.push({ pathname: '/network/person/[id]', params: { id: userId } });
  };

  return (
    <View style={{ gap: space.sm }} testID="people-search">
      <View style={styles.barRow}>
        <View
          style={[
            styles.bar,
            {
              backgroundColor: c.surface,
              borderColor: focused ? c.accent : c.border,
              shadowColor: c.accent,
            },
            focused && { shadowOpacity: 0.25 },
          ]}
        >
          <Ionicons name="search" size={20} color={c.accent} />
          <TextInput
            ref={input}
            value={value}
            onChangeText={onChange}
            onFocus={() => setFocused(true)}
            onSubmitEditing={() => submit(value)}
            returnKeyType="search"
            placeholder="Search name, @Connect ID, company…"
            placeholderTextColor={c.textSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={120}
            accessibilityLabel="Search people on SampConnect"
            style={[styles.input, { color: c.text }]}
          />
          {busy ? <ActivityIndicator size="small" color={c.accent} /> : null}
          {value ? (
            <Pressable onPress={() => onChange('')} accessibilityLabel="Clear search" hitSlop={10}>
              <Ionicons name="close-circle" size={20} color={c.textSubtle} />
            </Pressable>
          ) : null}
        </View>
        {focused ? (
          <Pressable onPress={close} accessibilityLabel="Close search" hitSlop={8}>
            <Text variant="label" style={{ color: c.accent }}>
              Cancel
            </Text>
          </Pressable>
        ) : null}
      </View>

      {focused ? (
        <Glass>
          {typed ? (
            <>
              {error ? (
                <Text tone="danger" variant="meta" style={styles.pad}>
                  {error}
                </Text>
              ) : null}
              {found && !found.items.length && !busy ? (
                <Text tone="muted" variant="meta" style={styles.pad}>
                  No one on SampConnect matches “{value.trim()}” yet. Search with filters, or invite
                  them.
                </Text>
              ) : null}
              {(found?.items ?? []).map((p, i) => (
                <Suggestion
                  key={p.person.userId}
                  p={p}
                  divider={i > 0}
                  onPress={() => openPerson(p.person.userId)}
                />
              ))}
              <Pressable
                onPress={() => submit(value)}
                style={[styles.all, { borderTopColor: c.border }]}
                accessibilityRole="button"
                testID="people-search-all"
              >
                <Ionicons name="search" size={16} color={c.accent} />
                <Text variant="label" style={{ color: c.accent, flex: 1 }} numberOfLines={1}>
                  See all results for “{value.trim()}”
                  {found?.total ? `  ·  ${found.total}${found.total >= 500 ? '+' : ''}` : ''}
                </Text>
                <Ionicons name="arrow-forward" size={16} color={c.accent} />
              </Pressable>
            </>
          ) : (
            <>
              <View style={[styles.recentHead]}>
                <Text variant="overline" tone="subtle" style={{ flex: 1 }}>
                  Recent
                </Text>
                {recent.data?.length ? (
                  <Pressable
                    onPress={() =>
                      void engine.netAct({
                        method: 'DELETE',
                        path: '/v1/network/recent-searches',
                        label: 'Clearing recent searches',
                        scopes: ['recentSearches'],
                      })
                    }
                    hitSlop={8}
                  >
                    <Text variant="meta" style={{ color: c.accent }}>
                      Clear all
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {recent.data?.length ? (
                recent.data.map((r) => (
                  <View key={r.id} style={styles.recentRow} testID="people-recent">
                    <Pressable
                      style={styles.recentMain}
                      accessibilityRole="button"
                      onPress={() => {
                        if (r.person) openPerson(r.person.userId);
                        else if (r.query) {
                          onChange(r.query);
                          submit(r.query);
                        }
                      }}
                    >
                      {r.person ? (
                        <PersonAvatar
                          userId={r.person.userId}
                          name={r.person.displayName}
                          size={36}
                        />
                      ) : (
                        <View style={[styles.clock, { backgroundColor: alpha(c.textMuted, 0.12) }]}>
                          <Ionicons name="time-outline" size={18} color={c.textMuted} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {r.person ? r.person.displayName : r.query}
                        </Text>
                        {r.person ? (
                          <Text variant="meta" tone="muted" numberOfLines={1}>
                            @{r.person.handle}
                            {r.person.headline ? ` · ${r.person.headline}` : ''}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    <Pressable
                      hitSlop={8}
                      accessibilityLabel="Remove from recent"
                      onPress={() =>
                        void engine.netAct({
                          method: 'DELETE',
                          path: `/v1/network/recent-searches/${r.id}`,
                          label: 'Removing a recent search',
                          scopes: ['recentSearches'],
                        })
                      }
                    >
                      <Ionicons name="close" size={18} color={c.textSubtle} />
                    </Pressable>
                  </View>
                ))
              ) : (
                <Text tone="muted" variant="meta" style={styles.pad}>
                  Search anyone on SampConnect, inside or outside your organization. Try a name, an
                  @Connect ID, or “product manager pune”.
                </Text>
              )}
            </>
          )}
        </Glass>
      ) : null}
    </View>
  );
}

function Suggestion({
  p,
  divider,
  onPress,
}: {
  p: DiscoverPerson;
  divider: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const r = p.relationship;
  const line = cardSummary(p);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.person.displayName}, @${p.person.handle}`}
      testID="people-suggestion"
      style={[
        styles.suggestion,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      <PersonAvatar userId={p.person.userId} name={p.person.displayName} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {p.person.displayName}
          {r.degree ? (
            <Text variant="meta" tone="subtle">
              {'  ·  '}
              {r.degree === 1 ? '1st' : r.degree === 2 ? '2nd' : '3rd'}
            </Text>
          ) : null}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          @{p.person.handle}
          {line ? ` · ${line}` : ''}
        </Text>
        <View style={styles.tags}>
          {r.colleague ? <Tag accent text="Colleague" /> : null}
          {r.connection === 'connected' ? (
            <Tag accent text="Connected" />
          ) : r.following ? (
            <Tag text="Following" />
          ) : r.followsYou ? (
            <Tag text="Follows you" />
          ) : null}
          {p.matchedOn && p.matchedOn !== 'name' ? (
            <Tag text={`Matches ${PEOPLE_MATCH_LABELS[p.matchedOn].toLowerCase()}`} />
          ) : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.textSubtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontWeight: weights.regular,
    fontSize: 17,
    paddingVertical: 14,
    // No browser focus box on the phone web build: the bar's border shows focus.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  pad: { padding: space.md },
  all: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  recentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingTop: space.md,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  recentMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  clock: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
});
