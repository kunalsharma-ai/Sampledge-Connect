import { Ionicons } from '@expo/vector-icons';
import {
  DISCOVER_FILTER_LABELS,
  PEOPLE_MATCH_LABELS,
  INDUSTRIES,
  countryByCode,
  findOutsideLinks,
  searchCountries,
  uuidv7,
  type DiscoverCard,
  type DiscoverFilter,
  type DiscoverPage,
  type DiscoverPerson,
  type SuggestedPerson,
  type SuggestionReason,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Chips } from './Chips';
import { Glass } from './Glass';
import {
  DegreeTags,
  Empty,
  PersonRow,
  QueuedTag,
  Section,
  SmallButton,
  Tag,
  netErrorText,
} from './NetworkBits';
import { Text } from './Text';
import { pendingFor, withPendingRelationship } from '../lib/network';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useNet, useNetPending } from '../state/useNetwork';
import { fonts, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

/**
 * People discovery on phones (docs/discovery.md): search with filters, People you may know with
 * a reason, and "Find them outside" (LinkedIn or Google in the browser; nothing is read or
 * stored by SampConnect).
 */

type Filters = Partial<Record<DiscoverFilter, string>>;

/** Designation · Company, location and industry, school, skills (only what you may see). */
export function CardLines({
  card,
  matched = [],
}: {
  card: DiscoverCard;
  matched?: DiscoverFilter[];
}) {
  const { theme } = useTheme();
  const hit = (f: DiscoverFilter | DiscoverFilter[]) =>
    (Array.isArray(f) ? f : [f]).some((x) => matched.includes(x))
      ? { color: theme.colors.accent, fontFamily: fonts.bold }
      : null;
  const job = [card.title, card.company].filter(Boolean).join(' · ');
  const where = [card.location, card.industry].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 2 }}>
      {job ? (
        <Text variant="meta" tone="muted" numberOfLines={1}>
          <Ionicons name="briefcase-outline" size={12} />{' '}
          <Text variant="meta" style={hit(['title', 'company'])}>
            {job}
          </Text>
          {card.department ? ` · ${card.department}` : ''}
        </Text>
      ) : null}
      {where ? (
        <Text variant="meta" tone="muted" numberOfLines={1}>
          <Ionicons name="location-outline" size={12} />{' '}
          <Text variant="meta" style={hit(['city', 'region', 'country', 'industry'])}>
            {where}
          </Text>
        </Text>
      ) : null}
      {card.school ? (
        <Text variant="meta" tone="muted" numberOfLines={1}>
          <Ionicons name="school-outline" size={12} />{' '}
          <Text variant="meta" style={hit('school')}>
            {card.school}
          </Text>
        </Text>
      ) : null}
    </View>
  );
}

const FIELDS: { key: DiscoverFilter; placeholder: string }[] = [
  { key: 'title', placeholder: 'Product manager' },
  { key: 'company', placeholder: 'Globex' },
  { key: 'industry', placeholder: 'Fintech' },
  { key: 'department', placeholder: 'Marketing' },
  { key: 'region', placeholder: 'Maharashtra' },
  { key: 'city', placeholder: 'Pune' },
  { key: 'skill', placeholder: 'SQL' },
  { key: 'school', placeholder: 'IIT Bombay' },
];

/** Search box, filters, results and (with nothing typed) People you may know. */
/** The full people search under the search bar: its words (`q`), filters and results. */
export function Discover({ q, onClearQuery }: { q: string; onClearQuery: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const online = !!engineState?.networkUp;
  const pending = useNetPending();
  const [filters, setFilters] = useState<Filters>({});
  const [degree, setDegree] = useState<'any' | '1' | '2' | '3'>('any');
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState('');
  const [page, setPage] = useState<DiscoverPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const active = Object.entries(filters).filter(([, v]) => v?.trim());
  const asked = q.trim().length >= 2 || active.length > 0 || degree !== 'any';
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    for (const [k, v] of active) p.set(k, v!.trim());
    if (degree !== 'any') p.set('degree', degree);
    return p.toString();
  }, [q, active, degree]);

  useEffect(() => engine.events.on('network', (e) => e.scope && setTick((t) => t + 1)), [engine]);
  useEffect(() => {
    if (!asked) {
      setPage(null);
      setError(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      setBusy(true);
      engine
        .netDiscover<DiscoverPage>(query)
        .then((r) => live && (setPage(r), setError(null)))
        .catch((e) => live && setError(netErrorText(e)))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [asked, query, engine, tick]);

  const countries = useMemo(
    () => (country.trim() ? searchCountries(country).slice(0, 5) : []),
    [country],
  );
  const set = (k: DiscoverFilter, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const outside = findOutsideLinks({
    name: q.replace(/^@/, ''),
    title: filters.title,
    company: filters.company,
    city: filters.city,
  });

  return (
    <View style={{ gap: space.md }}>
      <Glass style={{ padding: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
            {q ? `Results for “${q}”` : 'Narrow down with filters'}
          </Text>
          {busy ? <ActivityIndicator size="small" color={c.accent} /> : null}
          {q ? <SmallButton icon="close" title="Clear" onPress={onClearQuery} /> : null}
          <SmallButton
            icon="options-outline"
            title={active.length ? `Filters (${active.length})` : 'Filters'}
            onPress={() => setOpen((o) => !o)}
          />
        </View>
        {open ? (
          <View style={{ gap: space.sm }} testID="discover-filters">
            <Text variant="meta" tone="muted">
              {DISCOVER_FILTER_LABELS.country}
            </Text>
            {filters.country ? (
              <View style={{ flexDirection: 'row' }}>
                <SmallButton
                  icon="close"
                  title={`${countryByCode(filters.country)?.flag ?? ''} ${countryByCode(filters.country)?.name ?? filters.country}`}
                  onPress={() => set('country', '')}
                />
              </View>
            ) : (
              <>
                <TextInput
                  value={country}
                  onChangeText={setCountry}
                  placeholder="Any country"
                  placeholderTextColor={c.textSubtle}
                  accessibilityLabel="Country"
                  style={[
                    styles.field,
                    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                  ]}
                />
                {countries.map((x) => (
                  <Pressable
                    key={x.code}
                    onPress={() => {
                      set('country', x.code);
                      setCountry('');
                    }}
                    accessibilityRole="button"
                    style={{ paddingVertical: 6 }}
                  >
                    <Text>
                      {x.flag} {x.name}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
            <View style={styles.grid}>
              {FIELDS.map((f) => (
                <View key={f.key} style={styles.cell}>
                  <Text variant="meta" tone="muted">
                    {DISCOVER_FILTER_LABELS[f.key]}
                  </Text>
                  <TextInput
                    value={filters[f.key] ?? ''}
                    onChangeText={(v) => set(f.key, v)}
                    placeholder={f.placeholder}
                    placeholderTextColor={c.textSubtle}
                    accessibilityLabel={DISCOVER_FILTER_LABELS[f.key]}
                    autoCorrect={false}
                    style={[
                      styles.field,
                      { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                    ]}
                  />
                </View>
              ))}
            </View>
            {!filters.industry ? (
              <View style={styles.wrap}>
                {INDUSTRIES.slice(0, 8).map((i) => (
                  <SmallButton key={i} title={i} onPress={() => set('industry', i)} />
                ))}
              </View>
            ) : null}
            <Chips
              label="Connection"
              options={[
                { key: 'any', label: 'Anyone' },
                { key: '1', label: '1st' },
                { key: '2', label: '2nd' },
                { key: '3', label: '3rd' },
              ]}
              selected={[degree]}
              onToggle={setDegree}
            />
            {active.length || degree !== 'any' ? (
              <SmallButton
                icon="close-circle-outline"
                title="Clear filters"
                onPress={() => {
                  setFilters({});
                  setDegree('any');
                }}
              />
            ) : null}
          </View>
        ) : null}
        <Text variant="meta" tone="subtle">
          You only find people by what they share with you, and only people who allow it.
          {online ? '' : ' You’re offline: search needs a connection.'}
        </Text>
      </Glass>
      {error ? (
        <Text tone="danger" variant="label">
          {error}
        </Text>
      ) : null}
      {asked && page ? (
        <Section title={`${page.total} ${page.total === 1 ? 'person' : 'people'}`}>
          {page.items.length ? (
            page.items.map((r: DiscoverPerson, i) => {
              const rel = withPendingRelationship(r.person.userId, r.relationship, pending);
              return (
                <PersonRow
                  key={r.person.userId}
                  person={r.person}
                  divider={i > 0}
                  tags={
                    <View style={{ gap: 4, width: '100%' }}>
                      <CardLines card={r.card} matched={r.matched} />
                      <View style={styles.wrap}>
                        <DegreeTags degree={rel.degree} mutual={rel.mutualConnections} />
                        {rel.connection === 'connected' ? <Tag accent text="Connected" /> : null}
                        {rel.connection === 'outgoing' ? <Tag text="Request sent" /> : null}
                        {rel.following ? <Tag text="Following" /> : null}
                        {r.matchedOn && r.matchedOn !== 'name' ? (
                          <Tag text={`Matches: ${PEOPLE_MATCH_LABELS[r.matchedOn]}`} />
                        ) : null}
                        {pendingFor(r.person.userId, pending) ? <QueuedTag /> : null}
                      </View>
                    </View>
                  }
                  actions={<Ionicons name="chevron-forward" size={16} color={c.textSubtle} />}
                />
              );
            })
          ) : (
            <Empty
              icon="person-outline"
              title="No one on SampConnect matches"
              body="They may not have joined yet, or they keep those details private."
            />
          )}
        </Section>
      ) : null}
      {asked && outside ? (
        <FindOutside
          links={outside}
          onAdd={() =>
            router.push({
              pathname: '/network/to-invite',
              params: {
                add: '1',
                name: q.replace(/^@/, '').trim(),
                title: filters.title ?? '',
                company: filters.company ?? '',
              },
            })
          }
        />
      ) : null}
      {!asked ? <SuggestionCards /> : null}
    </View>
  );
}

/** LinkedIn or Google in the browser, then invite or add to To invite. Nothing is stored. */
export function FindOutside({
  links,
  onAdd,
}: {
  links: { linkedin: string; google: string };
  onAdd: () => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.outside, { borderColor: theme.colors.border }]} testID="find-outside">
      <Text variant="bodyStrong">Not on SampConnect yet?</Text>
      <Text variant="meta" tone="muted">
        Look them up on LinkedIn or Google in your browser, then invite them. SampConnect doesn’t
        read or save anything from those sites.
      </Text>
      <View style={styles.wrap}>
        <SmallButton
          icon="logo-linkedin"
          title="Search LinkedIn"
          onPress={() => void Linking.openURL(links.linkedin).catch(() => undefined)}
        />
        <SmallButton
          icon="logo-google"
          title="Search Google"
          onPress={() => void Linking.openURL(links.google).catch(() => undefined)}
        />
        <SmallButton kind="primary" icon="add" title="Add to To invite" onPress={onAdd} />
      </View>
    </View>
  );
}

const REASON_ICON: Record<SuggestionReason, keyof typeof Ionicons.glyphMap> = {
  mutual: 'people-outline',
  invite: 'paper-plane-outline',
  follows_you: 'heart-outline',
  organization: 'business-outline',
  company: 'business-outline',
  school: 'school-outline',
  industry: 'briefcase-outline',
  title: 'briefcase-outline',
  city: 'location-outline',
  skills: 'sparkles-outline',
  country: 'location-outline',
  new: 'sparkles-outline',
  explore: 'sparkles-outline',
};

/** People you may know, each with why. */
export function SuggestionCards() {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const pending = useNetPending();
  const { data, loading } = useNet<SuggestedPerson[]>('/v1/network/suggestions');
  if (loading && !data) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  if (!data?.length)
    return (
      <Empty
        icon="sparkles-outline"
        title="No suggestions yet"
        body="Add your company, city, industry and school to your profile, or connect with a few people."
      />
    );
  return (
    <Section title="People you may know">
      {data.map((s, i) => {
        const rel = withPendingRelationship(s.person.userId, s.relationship, pending);
        return (
          <PersonRow
            key={s.person.userId}
            person={s.person}
            divider={i > 0}
            tags={
              <View style={{ gap: 4, width: '100%' }}>
                <CardLines card={s.card} />
                <Text variant="meta" style={{ color: theme.colors.accent }}>
                  <Ionicons name={REASON_ICON[s.reasons[0] ?? 'mutual']} size={12} /> {s.reason}
                </Text>
              </View>
            }
            actions={
              <View style={{ gap: 6, alignItems: 'flex-end' }}>
                {rel.connection === 'outgoing' ? (
                  <Tag text="Sent" />
                ) : rel.canRequest ? (
                  <SmallButton
                    kind="primary"
                    icon="person-add"
                    accessibilityLabel={`Connect with ${s.person.displayName}`}
                    onPress={() =>
                      void engine.netAct({
                        method: 'POST',
                        path: '/v1/network/requests',
                        body: {
                          clientActionId: uuidv7(),
                          toUserId: s.person.userId,
                          circle: 'business',
                          message: '',
                        },
                        label: `Connecting with ${s.person.displayName}`,
                        scopes: ['requests'],
                      })
                    }
                  />
                ) : null}
                <SmallButton
                  icon="close"
                  accessibilityLabel={`Not interested in ${s.person.displayName}`}
                  onPress={() =>
                    void engine.netAct({
                      method: 'DELETE',
                      path: `/v1/network/suggestions/${s.person.userId}`,
                      label: `Hiding ${s.person.displayName}`,
                      scopes: ['connections'],
                    })
                  }
                />
              </View>
            }
          />
        );
      })}
    </Section>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    height: 44,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15 },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    height: 40,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { width: '48%', gap: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  outside: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
  },
});
