import { Ionicons } from '@expo/vector-icons';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AWARD_KIND_LABELS,
  CAREER_EVENT_LABELS,
  PROJECT_KIND_LABELS,
  SKILL_CATEGORY_LABELS,
  DEFAULT_MODE_LOOKS,
  careerTimeline,
  companyHost,
  experienceSpan,
  groupSkills,
  modeColors,
  monthYearText,
  type CareerEventKind,
  type ModeLook,
  type PortfolioProject,
  type ProfileField,
  type RichProfile,
  type SkillEndorsement,
} from '@sampledge/contracts';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { openAddress } from '../../lib/openAddress';

type IconName = keyof typeof Ionicons.glyphMap;
export type CareerTab = 'overview' | 'portfolio' | 'timeline' | 'credentials';
const TABS: [CareerTab, string][] = [
  ['overview', 'Overview'],
  ['portfolio', 'Portfolio'],
  ['timeline', 'Timeline'],
  ['credentials', 'Credentials'],
];
const EVENT_ICON: Record<CareerEventKind, IconName> = {
  education: 'school-outline',
  first_job: 'rocket-outline',
  job: 'briefcase-outline',
  promotion: 'trending-up-outline',
  certification: 'ribbon-outline',
  award: 'trophy-outline',
  project: 'construct-outline',
};

/** The owner's CareerSpace look (colours, cards, corners), shared by the cards below. */
const LookCtx = createContext<ModeLook>(DEFAULT_MODE_LOOKS.career);
function useLook() {
  const look = useContext(LookCtx);
  const { theme } = useTheme();
  const c = theme.colors;
  const { colors, accent, ink } = modeColors(look);
  const r = look.shape === 'sharp' ? 6 : look.shape === 'pill' ? 32 : radius.xl;
  const cardStyle =
    look.cards === 'glass'
      ? { backgroundColor: alpha(c.surface, 0.72), borderColor: alpha(accent, 0.25) }
      : look.cards === 'outline'
        ? { backgroundColor: 'transparent', borderColor: alpha(accent, 0.6), borderWidth: 1.5 }
        : look.cards === 'bold'
          ? { backgroundColor: alpha(colors[1], 0.14), borderColor: alpha(colors[1], 0.3) }
          : { backgroundColor: c.surface, borderColor: c.border };
  return { look, accent, colors, ink, r, cardStyle };
}

function Card({
  title,
  icon,
  delay = 0,
  testID,
  hide,
  children,
}: {
  title: string;
  icon: IconName;
  delay?: number;
  testID?: string;
  hide?: boolean;
  children: ReactNode;
}) {
  const L = useLook();
  if (hide) return null;
  return (
    <Animated.View
      entering={FadeInDown.delay(delay).duration(350)}
      style={[styles.card, L.cardStyle, { borderRadius: L.r }]}
      testID={testID}
    >
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: alpha(L.accent, 0.14) }]}>
          <Ionicons name={icon} size={16} color={L.accent} />
        </View>
        <Text variant="heading">{title}</Text>
      </View>
      {children}
    </Animated.View>
  );
}

function Chip({ text, strong }: { text: string; strong?: boolean }) {
  const { theme } = useTheme();
  const { accent: A } = useLook();
  const c = theme.colors;
  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: strong ? alpha(A, 0.14) : c.surfaceSunken,
          borderColor: c.border,
        },
      ]}
    >
      <Text variant="meta">{text}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <Text variant="meta" tone="subtle">
      {text}
    </Text>
  );
}

function Logo({ uri, name }: { uri?: string; name: string }) {
  const { theme } = useTheme();
  const { accent: A } = useLook();
  if (uri)
    return <Image source={{ uri }} style={styles.logo} accessibilityLabel={`${name} logo`} />;
  return (
    <View
      style={[
        styles.logo,
        { backgroundColor: alpha(A, 0.16), alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Text style={{ fontWeight: '800', color: theme.colors.text }}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

/** CareerSpace: the professional side of a profile (docs/identity.md). */
export function CareerSpaceView({
  p,
  onEdit,
  look = DEFAULT_MODE_LOOKS.career,
}: {
  p: RichProfile;
  onEdit?: () => void;
  look?: ModeLook;
}) {
  return (
    <LookCtx.Provider value={look}>
      <CareerSpaceBody p={p} onEdit={onEdit} />
    </LookCtx.Provider>
  );
}

function CareerSpaceBody({ p, onEdit }: { p: RichProfile; onEdit?: () => void }) {
  const { theme } = useTheme();
  const { accent: A, colors: LC, ink } = useLook();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [tab, setTab] = useState<CareerTab>('overview');
  const [open, setOpen] = useState<PortfolioProject | null>(null);
  const [endorsed, setEndorsed] = useState<SkillEndorsement[]>(p.endorsements ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => setEndorsed(p.endorsements ?? []), [p.endorsements]);
  const s = p.sections;
  const first = p.displayName.split(' ')[0];
  const media = p.media ?? {};
  const hidden = (f: ProfileField) => p.hidden.includes(f);
  // Visitors never see a card for what is hidden or not filled in.
  const skip = (f: ProfileField, empty: boolean) => !p.isSelf && (hidden(f) || empty);
  const projects = s?.projects ?? [];
  const awards = s?.awards ?? [];
  const timeline = useMemo(() => (s ? careerTimeline(s) : []), [s]);
  const skills = useMemo(() => (s ? groupSkills(s) : { top: [], groups: [] }), [s]);
  const canEndorse = !p.isSelf && p.isConnection && !p.limited;
  const count = (k: string) => endorsed.find((e) => e.skill.toLowerCase() === k.toLowerCase());

  const endorse = async (skill: string) => {
    const mine = count(skill)?.byMe ?? false;
    setBusy(skill);
    try {
      setEndorsed(await engine.endorseSkill(p.userId, skill, !mine));
    } catch (e) {
      Alert.alert('Could not endorse', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  const projectCard = (x: PortfolioProject, i: number) => {
    const cover = x.media.find((m) => m.kind === 'image');
    const uri = cover ? media[cover.attachmentId]?.url : undefined;
    return (
      <Animated.View key={x.id} entering={FadeInDown.delay(i * 40).duration(300)}>
        <Pressable
          onPress={() => setOpen(x)}
          accessibilityRole="button"
          accessibilityLabel={`Open project ${x.title}`}
          testID={`project-${x.id}`}
          style={({ pressed }) => [
            styles.project,
            { borderColor: c.border, backgroundColor: c.surfaceRaised, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          {uri ? (
            <Image source={{ uri }} style={styles.projectImg} />
          ) : (
            <View
              style={[
                styles.projectImg,
                {
                  backgroundColor: alpha(A, 0.12),
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              ]}
            >
              <Ionicons name="construct-outline" size={28} color={A} />
            </View>
          )}
          <View style={{ padding: space.md, gap: 4 }}>
            <Text variant="overline" tone="muted">
              {PROJECT_KIND_LABELS[x.kind]} · {x.status === 'ongoing' ? 'Ongoing' : 'Completed'}
            </Text>
            <Text variant="bodyStrong">{x.title}</Text>
            {x.description ? (
              <Text variant="meta" tone="muted" numberOfLines={2}>
                {x.description}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    );
  };

  const overview = (
    <>
      <Card title="About" icon="person-outline" hide={skip('about', !(s?.careerSummary || p.bio))}>
        {hidden('about') ? (
          <Empty text={`${first} keeps this private.`} />
        ) : s?.careerSummary || p.bio ? (
          <Text>{s?.careerSummary || p.bio}</Text>
        ) : (
          <Empty
            text={
              p.isSelf ? 'Tell people what you do. Edit → Portfolio & skills.' : 'No summary yet.'
            }
          />
        )}
      </Card>
      {projects.some((x) => x.featured) ? (
        <Card title="Featured projects" icon="star-outline" delay={40}>
          {projects.filter((x) => x.featured).map(projectCard)}
        </Card>
      ) : null}
      <Card
        title="Experience"
        icon="briefcase-outline"
        delay={80}
        testID="career-experience"
        hide={skip('work', !s?.experience.length)}
      >
        {hidden('work') ? (
          <Empty text="Experience is private" />
        ) : !s?.experience.length ? (
          <Empty text="No experience added yet." />
        ) : (
          s.experience.map((e) => (
            <View key={e.id} style={styles.entry}>
              <Logo uri={e.logoId ? media[e.logoId]?.url : undefined} name={e.company || e.title} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{e.title}</Text>
                <Text variant="meta">
                  {e.company}
                  {e.companyUrl ? ` · ${companyHost(e.companyUrl)}` : ''}
                </Text>
                <Text variant="meta" tone="muted">
                  {experienceSpan(e)}
                  {e.location ? ` · ${e.location}` : ''}
                </Text>
                {e.description ? <Text variant="meta">{e.description}</Text> : null}
                {e.achievements ? (
                  <View style={styles.row}>
                    <Ionicons name="trophy-outline" size={14} color="#F5B83D" />
                    <Text variant="meta" style={{ flex: 1 }}>
                      {e.achievements}
                    </Text>
                  </View>
                ) : null}
                {e.skills?.length ? (
                  <View style={styles.chips}>
                    {e.skills.map((k) => (
                      <Chip key={k} text={k} />
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}
      </Card>
      <Card
        title="Education"
        icon="school-outline"
        delay={120}
        hide={skip('education', !s?.education.length)}
      >
        {hidden('education') ? (
          <Empty text="Education is private" />
        ) : !s?.education.length ? (
          <Empty text="No education added yet." />
        ) : (
          s.education.map((e) => (
            <View key={e.id} style={styles.entry}>
              <Logo name={e.school} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{e.school}</Text>
                <Text variant="meta">{[e.degree, e.field].filter(Boolean).join(', ')}</Text>
                <Text variant="meta" tone="muted">
                  {[e.startYear, e.endYear].filter(Boolean).join(' – ')}
                  {e.grade ? ` · ${e.grade}` : ''}
                </Text>
                {e.achievements ? <Text variant="meta">🏅 {e.achievements}</Text> : null}
              </View>
            </View>
          ))
        )}
      </Card>
      <Card
        title="Skills"
        icon="flash-outline"
        delay={160}
        testID="career-skills"
        hide={skip('skills', !s?.skills.length)}
      >
        {hidden('skills') ? (
          <Empty text="Skills are private" />
        ) : !s?.skills.length ? (
          <Empty text="No skills added yet." />
        ) : (
          <>
            {skills.top.length ? (
              <View style={{ gap: 6 }}>
                <Text variant="overline" tone="muted">
                  TOP SKILLS
                </Text>
                <View style={styles.chips}>
                  {skills.top.map((k) => (
                    <Chip key={k} text={`★ ${k}`} strong />
                  ))}
                </View>
              </View>
            ) : null}
            {skills.groups.map((g) => (
              <View key={g.category} style={{ gap: 6 }}>
                <Text variant="overline" tone="muted">
                  {SKILL_CATEGORY_LABELS[g.category].toUpperCase()}
                </Text>
                {g.skills.map((k) => {
                  const e = count(k);
                  return (
                    <View key={k} style={styles.skillRow}>
                      <Text style={{ flex: 1 }}>{k}</Text>
                      {e?.count ? (
                        <Text variant="meta" tone="muted">
                          {e.count} {e.count === 1 ? 'endorsement' : 'endorsements'}
                        </Text>
                      ) : null}
                      {canEndorse ? (
                        <Pressable
                          onPress={() => void endorse(k)}
                          disabled={busy === k}
                          accessibilityRole="button"
                          accessibilityLabel={
                            e?.byMe ? `Take back endorsement for ${k}` : `Endorse ${k}`
                          }
                          testID={`endorse-${k}`}
                          style={[
                            styles.endorse,
                            {
                              borderColor: e?.byMe ? A : c.border,
                              backgroundColor: e?.byMe ? alpha(A, 0.14) : 'transparent',
                              opacity: busy === k ? 0.5 : 1,
                            },
                          ]}
                        >
                          <Ionicons
                            name={e?.byMe ? 'checkmark' : 'add'}
                            size={14}
                            color={e?.byMe ? A : c.text}
                          />
                          <Text variant="meta">{e?.byMe ? 'Endorsed' : 'Endorse'}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </>
        )}
      </Card>
    </>
  );

  const portfolio = (
    <Card title="Portfolio" icon="albums-outline">
      {hidden('projects') ? (
        <Empty text="Projects are private" />
      ) : projects.length ? (
        projects.map(projectCard)
      ) : (
        <Empty
          text={p.isSelf ? 'Add projects in Edit → Portfolio & skills.' : 'No projects yet.'}
        />
      )}
    </Card>
  );

  const timelineView = (
    <Card title="Career timeline" icon="git-commit-outline">
      {timeline.length ? (
        timeline.map((ev, i) => (
          <Animated.View
            key={ev.id}
            entering={FadeInDown.delay(i * 30).duration(300)}
            style={styles.tl}
          >
            <View style={{ alignItems: 'center' }}>
              <View style={[styles.tlDot, { backgroundColor: alpha(A, 0.16) }]}>
                <Ionicons name={EVENT_ICON[ev.kind]} size={15} color={A} />
              </View>
              {i < timeline.length - 1 ? (
                <View style={[styles.tlLine, { backgroundColor: c.border }]} />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: space.md, gap: 2 }}>
              <Text variant="overline" tone="muted">
                {ev.when} · {CAREER_EVENT_LABELS[ev.kind]}
              </Text>
              <Text variant="bodyStrong">{ev.title}</Text>
              {ev.subtitle ? (
                <Text variant="meta" tone="muted">
                  {ev.subtitle}
                </Text>
              ) : null}
            </View>
          </Animated.View>
        ))
      ) : (
        <Empty text="Nothing on the timeline yet." />
      )}
    </Card>
  );

  const credentials = (
    <>
      <Card
        title="Certifications"
        icon="ribbon-outline"
        hide={skip('skills', !s?.certifications.length)}
      >
        {hidden('skills') ? (
          <Empty text="Certifications are private" />
        ) : s?.certifications.length ? (
          s.certifications.map((x) => (
            <Pressable
              key={x.id}
              disabled={!x.url}
              onPress={() => x.url && void openAddress(x.url)}
              style={styles.entry}
            >
              <Ionicons name="ribbon" size={22} color={A} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{x.name}</Text>
                <Text variant="meta" tone="muted">
                  {[x.issuer, x.issued ? monthYearText(x.issued) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {x.url ? <Ionicons name="open-outline" size={16} color={c.textMuted} /> : null}
            </Pressable>
          ))
        ) : (
          <Empty text="No certifications yet." />
        )}
      </Card>
      <Card
        title="Awards & recognition"
        icon="trophy-outline"
        delay={40}
        hide={skip('awards', !awards.length)}
      >
        {hidden('awards') ? (
          <Empty text="Awards are private" />
        ) : awards.length ? (
          awards.map((a) => (
            <Pressable
              key={a.id}
              disabled={!a.url}
              onPress={() => a.url && void openAddress(a.url)}
              style={styles.entry}
            >
              <Ionicons name="trophy" size={22} color="#F5B83D" />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{a.title}</Text>
                <Text variant="meta" tone="muted">
                  {[AWARD_KIND_LABELS[a.kind], a.issuer, a.date ? monthYearText(a.date) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {a.description ? <Text variant="meta">{a.description}</Text> : null}
              </View>
            </Pressable>
          ))
        ) : (
          <Empty text="No awards yet." />
        )}
      </Card>
    </>
  );

  // A visitor gets no tab that has nothing in it.
  const filled: Record<(typeof TABS)[number][0], boolean> = {
    overview: true,
    portfolio: !hidden('projects') && projects.length > 0,
    timeline: timeline.length > 0,
    credentials:
      (!hidden('skills') && !!s?.certifications.length) || (!hidden('awards') && awards.length > 0),
  };
  const tabs = TABS.filter(([k]) => p.isSelf || filled[k]);
  const nothing =
    !p.isSelf &&
    tabs.length === 1 &&
    skip('about', !(s?.careerSummary || p.bio)) &&
    skip('work', !s?.experience.length) &&
    skip('education', !s?.education.length) &&
    skip('skills', !s?.skills.length);
  if (nothing)
    return (
      <Text tone="subtle" style={{ textAlign: 'center', padding: space.lg }}>
        {first} hasn’t added anything here yet.
      </Text>
    );
  return (
    <View style={{ gap: space.md }} testID="career-space">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {tabs.map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => setTab(k)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === k }}
            testID={`career-tab-${k}`}
            style={[
              styles.tab,
              {
                backgroundColor: tab === k ? LC[1] : c.surface,
                borderColor: tab === k ? LC[1] : c.border,
              },
            ]}
          >
            <Text variant="label" style={{ color: tab === k ? ink : c.text }}>
              {label}
            </Text>
          </Pressable>
        ))}
        {p.isSelf && onEdit ? (
          <Pressable onPress={onEdit} style={[styles.tab, { borderColor: c.border }]}>
            <Text variant="label">✎ Edit</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {tab === 'overview'
        ? overview
        : tab === 'portfolio'
          ? portfolio
          : tab === 'timeline'
            ? timelineView
            : credentials}

      <Modal
        visible={!!open}
        animationType="slide"
        transparent
        onRequestClose={() => setOpen(null)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: c.surface }]} testID="project-sheet">
            <ScrollView contentContainerStyle={{ gap: space.md, padding: space.lg }}>
              {open ? (
                <>
                  <View style={styles.row}>
                    <Text variant="heading" style={{ flex: 1 }}>
                      {open.title}
                    </Text>
                    <Pressable
                      onPress={() => setOpen(null)}
                      accessibilityLabel="Close"
                      accessibilityRole="button"
                    >
                      <Ionicons name="close" size={24} color={c.text} />
                    </Pressable>
                  </View>
                  <Text variant="meta" tone="muted">
                    {PROJECT_KIND_LABELS[open.kind]} ·{' '}
                    {[open.start, open.end]
                      .filter((m): m is NonNullable<typeof m> => !!m)
                      .map(monthYearText)
                      .join(' – ') || (open.status === 'ongoing' ? 'Ongoing' : 'Completed')}
                  </Text>
                  {open.media
                    .filter((m) => m.kind === 'image' && media[m.attachmentId])
                    .map((m) => (
                      <Image
                        key={m.attachmentId}
                        source={{ uri: media[m.attachmentId]!.url }}
                        style={styles.sheetImg}
                        resizeMode="cover"
                      />
                    ))}
                  {open.description ? <Text>{open.description}</Text> : null}
                  {open.role ? (
                    <View style={{ gap: 2 }}>
                      <Text variant="label">My role</Text>
                      <Text variant="meta">{open.role}</Text>
                    </View>
                  ) : null}
                  {open.outcomes ? (
                    <View style={{ gap: 2 }}>
                      <Text variant="label">Results</Text>
                      <Text variant="meta">{open.outcomes}</Text>
                    </View>
                  ) : null}
                  {open.skills.length ? (
                    <View style={styles.chips}>
                      {open.skills.map((k) => (
                        <Chip key={k} text={k} />
                      ))}
                    </View>
                  ) : null}
                  {[
                    ...open.media
                      .filter((m) => m.kind !== 'image' && media[m.attachmentId])
                      .map((m) => ({
                        key: m.attachmentId,
                        label: m.name,
                        url: media[m.attachmentId]!.url,
                        icon: (m.kind === 'video'
                          ? 'videocam-outline'
                          : 'document-text-outline') as IconName,
                      })),
                    ...open.links.map((l) => ({
                      key: l.url,
                      label: l.label || companyHost(l.url) || l.url,
                      url: l.url,
                      icon: (l.type === 'video'
                        ? 'play-circle-outline'
                        : l.type === 'document'
                          ? 'document-outline'
                          : 'link-outline') as IconName,
                    })),
                  ].map((l) => (
                    <Pressable
                      key={l.key}
                      onPress={() => void openAddress(l.url)}
                      style={[styles.link, { borderColor: c.border }]}
                      accessibilityRole="link"
                    >
                      <Ionicons name={l.icon} size={18} color={A} />
                      <Text style={{ flex: 1 }} numberOfLines={1}>
                        {l.label}
                      </Text>
                      <Ionicons name="open-outline" size={16} color={c.textMuted} />
                    </Pressable>
                  ))}
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  entry: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { width: 44, height: 44, borderRadius: 12 },
  project: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  projectImg: { width: '100%', height: 140 },
  skillRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 34 },
  endorse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  tl: { flexDirection: 'row', gap: space.md },
  tlDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlLine: { width: 2, flex: 1, marginTop: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetImg: { width: '100%', height: 200, borderRadius: radius.lg },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
