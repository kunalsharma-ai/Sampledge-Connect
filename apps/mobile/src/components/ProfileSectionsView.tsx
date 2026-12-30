import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  EMPLOYMENT_LABELS,
  PROFICIENCY_LABELS,
  RELATIONSHIP_LABELS,
  experienceSpan,
  type ProfileField,
  type RichProfile,
} from '@sampledge/contracts';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import { openAddress } from '../lib/openAddress';

const WORKPLACE: Record<string, string> = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

type IconName = keyof typeof Ionicons.glyphMap;

function Card({
  title,
  icon,
  delay,
  testID,
  hide,
  children,
}: {
  title: string;
  icon: IconName;
  delay: number;
  testID?: string;
  hide?: boolean;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (hide) return null;
  return (
    <Animated.View
      entering={FadeInDown.delay(delay).duration(350)}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID={testID}
    >
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
          <Ionicons name={icon} size={16} color={c.accent} />
        </View>
        <Text variant="heading">{title}</Text>
      </View>
      {children}
    </Animated.View>
  );
}

function Private({ what }: { what: string }) {
  const { theme } = useTheme();
  return (
    <View style={styles.row}>
      <Ionicons name="lock-closed-outline" size={14} color={theme.colors.textSubtle} />
      <Text variant="meta" tone="subtle">
        {what} are private
      </Text>
    </View>
  );
}

function Chips({ list }: { list: string[] }) {
  const { theme } = useTheme();
  return (
    <View style={styles.chips}>
      {list.map((x) => (
        <View key={x} style={[styles.chip, { backgroundColor: theme.colors.surfaceSunken }]}>
          <Text variant="meta">{x}</Text>
        </View>
      ))}
    </View>
  );
}

/** Category and #OpenToWork badges under the name. */
export function ProfileBadges({ p }: { p: RichProfile }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const s = p.sections;
  if (!s || (!s.category && !s.openToWork?.enabled)) return null;
  return (
    <View style={[styles.chips, { marginTop: space.xs }]}>
      {s.category ? (
        <View style={[styles.chip, { backgroundColor: alpha(c.accent, 0.14) }]}>
          <Text variant="meta" style={{ color: c.accent }}>
            {s.category}
          </Text>
        </View>
      ) : null}
      {s.openToWork?.enabled ? (
        <View
          style={[styles.chip, { backgroundColor: alpha(c.success, 0.16) }]}
          testID="open-to-work"
        >
          <Text variant="meta" style={{ color: c.success, fontWeight: '700' }}>
            #OpenToWork
            {s.openToWork.roles.length ? ` · ${s.openToWork.roles.join(', ')}` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Instagram, LinkedIn and Facebook style sections: experience, education, certifications,
 * featured links, websites, skills, languages, interests and personal details. A part withheld by
 * its privacy setting says so instead of looking empty.
 */
export function ProfileSectionsView({ p }: { p: RichProfile }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const s = p.sections;
  if (!s) return null;
  const hid = (f: ProfileField) => p.hidden.includes(f);
  // Visitors never see a card for what is hidden or not filled in.
  const skip = (f: ProfileField, empty: boolean) => !p.isSelf && (hid(f) || empty);
  const blank = (what: string) => (
    <Text variant="meta" tone="subtle">
      {p.isSelf ? `Add your ${what} in Edit profile.` : `No ${what} yet.`}
    </Text>
  );
  const open = (url: string) => void openAddress(url);
  const personal = [
    s.gender ? { icon: 'person-outline' as IconName, label: 'Gender', value: s.gender } : null,
    s.relationship
      ? {
          icon: 'heart-outline' as IconName,
          label: 'Relationship',
          value: RELATIONSHIP_LABELS[s.relationship],
        }
      : null,
    s.hometown ? { icon: 'home-outline' as IconName, label: 'From', value: s.hometown } : null,
  ].filter(Boolean) as { icon: IconName; label: string; value: string }[];

  return (
    <>
      <Card
        title="Experience"
        icon="briefcase-outline"
        delay={170}
        testID="profile-experience"
        hide={skip('work', !s.experience.length)}
      >
        {hid('work') ? (
          <Private what="Work details" />
        ) : s.experience.length ? (
          <View style={[styles.timeline, { borderColor: c.border }]}>
            {s.experience.map((e) => (
              <View key={e.id} style={{ gap: 2 }}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: e.end ? c.textSubtle : c.accent, borderColor: c.surface },
                  ]}
                />
                <Text variant="bodyStrong">{e.title}</Text>
                <Text>
                  {[e.company, e.employmentType ? EMPLOYMENT_LABELS[e.employmentType] : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text variant="meta" tone="muted">
                  {experienceSpan(e)}
                </Text>
                {e.location || e.workplace ? (
                  <Text variant="meta" tone="muted">
                    {[e.location, e.workplace ? WORKPLACE[e.workplace] : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
                {e.description ? <Text style={{ marginTop: 4 }}>{e.description}</Text> : null}
              </View>
            ))}
          </View>
        ) : (
          blank('experience')
        )}
      </Card>

      <Card
        title="Education"
        icon="school-outline"
        delay={200}
        testID="profile-education"
        hide={skip('education', !s.education.length)}
      >
        {hid('education') ? (
          <Private what="Education details" />
        ) : s.education.length ? (
          s.education.map((e) => (
            <View key={e.id} style={{ gap: 2 }}>
              <Text variant="bodyStrong">{e.school}</Text>
              {e.degree || e.field ? (
                <Text>{[e.degree, e.field].filter(Boolean).join(', ')}</Text>
              ) : null}
              <Text variant="meta" tone="muted">
                {[
                  e.startYear || e.endYear
                    ? `${e.startYear ?? ''}${e.startYear && e.endYear ? ' – ' : ''}${e.endYear ?? ''}`
                    : null,
                  e.grade ? `Grade: ${e.grade}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {e.activities ? (
                <Text variant="meta" tone="muted">
                  Activities: {e.activities}
                </Text>
              ) : null}
            </View>
          ))
        ) : (
          blank('education')
        )}
      </Card>

      {!hid('work') && s.certifications.length ? (
        <Card title="Licences and certifications" icon="ribbon-outline" delay={230}>
          {s.certifications.map((cert) => (
            <View key={cert.id} style={styles.between}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{cert.name}</Text>
                <Text variant="meta" tone="muted">
                  {[
                    cert.issuer,
                    cert.issued
                      ? `Issued ${cert.issued.month ? `${cert.issued.month}/` : ''}${cert.issued.year}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {cert.url ? (
                <Pressable
                  onPress={() => open(cert.url!)}
                  accessibilityRole="link"
                  accessibilityLabel={`Show credential for ${cert.name}`}
                  style={[styles.pill, { borderColor: c.border }]}
                >
                  <Text variant="meta">Show</Text>
                  <Ionicons name="open-outline" size={12} color={c.text} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}

      {!hid('work') && s.featured.some((f) => f.url) ? (
        <Card title="Featured" icon="star-outline" delay={250}>
          {s.featured.map((f) =>
            f.url ? (
              <Pressable
                key={f.id}
                onPress={() => open(f.url!)}
                accessibilityRole="link"
                style={[
                  styles.featured,
                  { backgroundColor: c.surfaceRaised, borderColor: c.border },
                ]}
              >
                <Text variant="bodyStrong">{f.title}</Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {f.description ? `${f.description} · ` : ''}
                  {host(f.url)}
                </Text>
              </Pressable>
            ) : null,
          )}
        </Card>
      ) : null}

      {s.websites.length || hid('websites') ? (
        <Card title="Websites" icon="link-outline" delay={270} hide={skip('websites', false)}>
          {hid('websites') ? (
            <Private what="Websites" />
          ) : (
            s.websites.map((w) => (
              <Pressable
                key={w.url}
                onPress={() => open(w.url)}
                accessibilityRole="link"
                style={styles.row}
              >
                <Ionicons name="open-outline" size={14} color={c.accent} />
                <Text tone="accent" numberOfLines={1} style={{ flex: 1 }}>
                  {w.label ? `${w.label} · ` : ''}
                  {host(w.url)}
                </Text>
              </Pressable>
            ))
          )}
        </Card>
      ) : null}

      {s.skills.length || hid('skills') ? (
        <Card
          title="Skills"
          icon="sparkles-outline"
          delay={290}
          testID="profile-skills"
          hide={skip('skills', false)}
        >
          {hid('skills') ? <Private what="Skills" /> : <Chips list={s.skills} />}
        </Card>
      ) : null}

      {s.languages.length || hid('languages') ? (
        <Card title="Languages" icon="language-outline" delay={310} hide={skip('languages', false)}>
          {hid('languages') ? (
            <Private what="Languages" />
          ) : (
            s.languages.map((l) => (
              <View key={l.name} style={styles.between}>
                <Text>{l.name}</Text>
                <Text variant="meta" tone="muted">
                  {PROFICIENCY_LABELS[l.proficiency]}
                </Text>
              </View>
            ))
          )}
        </Card>
      ) : null}

      {s.interests.length || hid('interests') ? (
        <Card title="Interests" icon="heart-outline" delay={330} hide={skip('interests', false)}>
          {hid('interests') ? <Private what="Interests" /> : <Chips list={s.interests} />}
        </Card>
      ) : null}

      {personal.length || hid('personal') ? (
        <Card title="Personal" icon="person-outline" delay={350} hide={skip('personal', false)}>
          {hid('personal') ? (
            <Private what="Personal details" />
          ) : (
            personal.map((d) => (
              <View key={d.label} style={styles.row}>
                <Ionicons name={d.icon} size={16} color={c.textMuted} />
                <Text variant="meta" tone="muted">
                  {d.label}
                </Text>
                <Text style={{ marginLeft: 'auto' }}>{d.value}</Text>
              </View>
            ))
          )}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  timeline: { borderLeftWidth: 1, paddingLeft: space.lg, gap: space.lg, marginLeft: 6 },
  dot: {
    position: 'absolute',
    left: -space.lg - 7,
    top: 4,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  featured: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 2,
  },
});
