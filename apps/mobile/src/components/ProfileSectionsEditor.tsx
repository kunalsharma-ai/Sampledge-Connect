import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { INDUSTRIES, countryByCode, searchCountries } from '@sampledge/contracts';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import {
  EMPLOYMENT_LABELS,
  EMPLOYMENT_TYPES,
  GENDER_OPTIONS,
  LANGUAGE_PROFICIENCIES,
  PROFICIENCY_LABELS,
  PROFILE_CATEGORIES,
  RELATIONSHIP_LABELS,
  RELATIONSHIP_STATUSES,
  WORKPLACE_TYPES,
  AWARD_KINDS,
  AWARD_KIND_LABELS,
  CAREER_ABOUT_PROMPTS,
  PROJECT_KINDS,
  PROJECT_KIND_LABELS,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_LABELS,
  composeCareerAbout,
  type Award,
  type CareerAboutKey,
  type PortfolioProject,
  type Certification,
  type Education,
  type Experience,
  type Featured,
  type MonthYear,
  type ProfileSections,
} from '@sampledge/contracts';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

type Patch = (p: Partial<ProfileSections>) => void;

const WORKPLACE_LABELS: Record<(typeof WORKPLACE_TYPES)[number], string> = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};
const newId = () => Math.random().toString(36).slice(2, 10);
const thisYear = new Date().getFullYear();
const num = (t: string) => {
  const d = t.replace(/\D/g, '');
  return d ? Number(d) : null;
};
function update<T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] {
  return list.map((x) => (x.id === id ? { ...x, ...patch } : x));
}

function useInput() {
  const { theme } = useTheme();
  const c = theme.colors;
  return [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];
}

function Field({
  label,
  value,
  onChange,
  ...rest
}: { label: string; value: string | null; onChange: (t: string) => void } & Omit<
  TextInputProps,
  'value' | 'onChangeText' | 'onChange'
>) {
  const { theme } = useTheme();
  const input = useInput();
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        value={value ?? ''}
        onChangeText={onChange}
        placeholderTextColor={theme.colors.textSubtle}
        accessibilityLabel={label}
        {...rest}
        style={[input, rest.multiline && { minHeight: 80, textAlignVertical: 'top' }, rest.style]}
      />
    </View>
  );
}

/** One-tap choice chips; tapping the chosen one clears it unless `required`. */
function Chips<K extends string>({
  label,
  options,
  labels,
  value,
  onChange,
  required,
}: {
  label: string;
  options: readonly K[];
  labels?: Record<K, string>;
  value: K | null;
  onChange: (v: K | null) => void;
  required?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o === value;
          return (
            <Pressable
              key={o}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityState={{ checked: on }}
              onPress={() => onChange(on && !required ? null : o)}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? alpha(c.accent, 0.18) : c.surfaceSunken,
                  borderColor: on ? c.accent : 'transparent',
                },
              ]}
            >
              <Text variant="meta" style={{ color: on ? c.accent : c.textMuted }}>
                {labels ? labels[o] : o}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MonthYearInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: MonthYear | null;
  onChange: (v: MonthYear | null) => void;
}) {
  return (
    <View style={styles.row}>
      <Field
        label={`${label} month`}
        placeholder="1–12"
        keyboardType="number-pad"
        maxLength={2}
        value={value?.month ? String(value.month) : ''}
        onChange={(t) =>
          onChange(!t && !value?.year ? null : { year: value?.year ?? thisYear, month: num(t) })
        }
      />
      <Field
        label={`${label} year`}
        placeholder={String(thisYear)}
        keyboardType="number-pad"
        maxLength={4}
        value={value?.year ? String(value.year) : ''}
        onChange={(t) => {
          const year = num(t);
          onChange(
            year === null && !value?.month
              ? null
              : { month: value?.month ?? null, year: year ?? 0 },
          );
        }}
      />
    </View>
  );
}

/** Add-as-you-type tags (skills, interests, open-to-work roles). */
function Tags({
  label,
  value,
  onChange,
  max,
  placeholder,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const input = useInput();
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    if (!value.some((v) => v.toLowerCase() === t.toLowerCase()) && value.length < max)
      onChange([...value, t]);
    setText('');
  };
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label} ({value.length}/{max})
      </Text>
      <View style={styles.wrap}>
        {value.map((v) => (
          <Pressable
            key={v}
            onPress={() => onChange(value.filter((x) => x !== v))}
            accessibilityLabel={`Remove ${v}`}
            style={[styles.tag, { backgroundColor: alpha(c.accent, 0.14) }]}
          >
            <Text variant="meta" style={{ color: c.accent }}>
              {v}
            </Text>
            <Ionicons name="close" size={13} color={c.accent} />
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel={`Add to ${label}`}
          style={[input, { flex: 1, minWidth: 0 }]}
        />
        <Button title="Add" kind="quiet" icon="add" onPress={add} disabled={!text.trim()} />
      </View>
    </View>
  );
}

function ItemCard({
  title,
  onRemove,
  children,
}: {
  title: string;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.item, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
      <View style={styles.itemHead}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Text>
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${title}`}
          hitSlop={8}
        >
          <Ionicons name="trash-outline" size={18} color={c.danger} />
        </Pressable>
      </View>
      {children}
    </View>
  );
}

export function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

/** Experience, open to work, certifications and featured links. */
export function WorkSections({ value: s, onChange }: { value: ProfileSections; onChange: Patch }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const otw = s.openToWork ?? { enabled: false, roles: [], workplaces: [] };
  const exp = (id: string, p: Partial<Experience>) =>
    onChange({ experience: update(s.experience, id, p) });
  const cert = (id: string, p: Partial<Certification>) =>
    onChange({ certifications: update(s.certifications, id, p) });
  const feat = (id: string, p: Partial<Featured>) =>
    onChange({ featured: update(s.featured, id, p) });
  return (
    <>
      <SectionCard title="Industry and location">
        <Field
          label="Industry"
          value={s.industry}
          maxLength={80}
          placeholder="Fintech, Healthcare, Software…"
          onChange={(t) => onChange({ industry: t || null })}
        />
        {!s.industry ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {INDUSTRIES.slice(0, 10).map((i) => (
              <Pressable
                key={i}
                onPress={() => onChange({ industry: i })}
                accessibilityRole="button"
                style={[styles.suggest, { borderColor: c.border }]}
              >
                <Text variant="meta">{i}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <PlaceEditor value={s.place} onChange={(place) => onChange({ place })} />
      </SectionCard>

      <SectionCard title="Open to work">
        <Pressable
          onPress={() => onChange({ openToWork: { ...otw, enabled: !otw.enabled } })}
          accessibilityRole="switch"
          aria-checked={otw.enabled}
          accessibilityState={{ checked: otw.enabled }}
          style={styles.row}
        >
          <Ionicons
            name={otw.enabled ? 'toggle' : 'toggle-outline'}
            size={30}
            color={otw.enabled ? c.success : c.textSubtle}
          />
          <Text style={{ flex: 1 }}>Show #OpenToWork on my profile</Text>
        </Pressable>
        {otw.enabled ? (
          <Tags
            label="Roles you want"
            value={otw.roles}
            max={5}
            placeholder="Product designer"
            onChange={(roles) => onChange({ openToWork: { ...otw, roles } })}
          />
        ) : null}
      </SectionCard>

      <SectionCard title="Experience">
        {s.experience.map((e, i) => (
          <ItemCard
            key={e.id}
            title={e.title || e.company || `Role ${i + 1}`}
            onRemove={() => onChange({ experience: s.experience.filter((x) => x.id !== e.id) })}
          >
            <Field
              label="Title"
              value={e.title}
              maxLength={100}
              onChange={(t) => exp(e.id, { title: t })}
            />
            <Field
              label="Company"
              value={e.company}
              maxLength={100}
              onChange={(t) => exp(e.id, { company: t })}
            />
            <Field
              label="Department"
              value={e.department ?? null}
              maxLength={100}
              placeholder="Marketing"
              onChange={(t) => exp(e.id, { department: t || null })}
            />
            <Chips
              label="Employment type"
              options={EMPLOYMENT_TYPES}
              labels={EMPLOYMENT_LABELS}
              value={e.employmentType}
              onChange={(v) => exp(e.id, { employmentType: v })}
            />
            <Chips
              label="Workplace"
              options={WORKPLACE_TYPES}
              labels={WORKPLACE_LABELS}
              value={e.workplace}
              onChange={(v) => exp(e.id, { workplace: v })}
            />
            <Field
              label="Location"
              value={e.location}
              maxLength={100}
              onChange={(t) => exp(e.id, { location: t })}
            />
            <MonthYearInput
              label="Start"
              value={e.start}
              onChange={(v) => exp(e.id, { start: v ?? { month: null, year: thisYear } })}
            />
            <Pressable
              onPress={() => exp(e.id, { end: e.end ? null : { month: null, year: thisYear } })}
              accessibilityRole="checkbox"
              aria-checked={!e.end}
              accessibilityState={{ checked: !e.end }}
              style={styles.row}
            >
              <Ionicons name={!e.end ? 'checkbox' : 'square-outline'} size={20} color={c.accent} />
              <Text>I work here now</Text>
            </Pressable>
            {e.end ? (
              <MonthYearInput
                label="End"
                value={e.end}
                onChange={(v) => exp(e.id, { end: v ?? { month: null, year: thisYear } })}
              />
            ) : null}
            <Field
              label="Description"
              value={e.description}
              multiline
              maxLength={2000}
              onChange={(t) => exp(e.id, { description: t })}
            />
            <Field
              label="Key contributions and achievements"
              value={e.achievements ?? null}
              multiline
              maxLength={1500}
              placeholder="Grew revenue 40%, led a team of 6…"
              onChange={(t) => exp(e.id, { achievements: t || null })}
            />
            <Tags
              label="Skills used"
              value={e.skills ?? []}
              max={10}
              placeholder="Negotiation"
              onChange={(skills) => exp(e.id, { skills })}
            />
            <Field
              label="Company website"
              value={e.companyUrl ?? null}
              maxLength={300}
              autoCapitalize="none"
              keyboardType="url"
              placeholder="https://company.com"
              onChange={(t) => exp(e.id, { companyUrl: t.trim() || null })}
            />
          </ItemCard>
        ))}
        <Button
          title="Add experience"
          icon="add"
          kind="quiet"
          disabled={s.experience.length >= 30}
          onPress={() =>
            onChange({
              experience: [
                ...s.experience,
                {
                  id: newId(),
                  title: '',
                  company: '',
                  employmentType: 'full_time',
                  location: null,
                  workplace: null,
                  start: { month: null, year: thisYear },
                  end: null,
                  description: null,
                },
              ],
            })
          }
        />
      </SectionCard>

      <SectionCard title="Licences and certifications">
        {s.certifications.map((x, i) => (
          <ItemCard
            key={x.id}
            title={x.name || `Certification ${i + 1}`}
            onRemove={() =>
              onChange({ certifications: s.certifications.filter((y) => y.id !== x.id) })
            }
          >
            <Field
              label="Name"
              value={x.name}
              maxLength={120}
              onChange={(t) => cert(x.id, { name: t })}
            />
            <Field
              label="Issued by"
              value={x.issuer}
              maxLength={120}
              onChange={(t) => cert(x.id, { issuer: t })}
            />
            <MonthYearInput
              label="Issued"
              value={x.issued}
              onChange={(v) => cert(x.id, { issued: v })}
            />
            <Field
              label="Credential link"
              value={x.url}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={300}
              placeholder="example.com/credential"
              onChange={(t) => cert(x.id, { url: t || null })}
            />
          </ItemCard>
        ))}
        <Button
          title="Add certification"
          icon="add"
          kind="quiet"
          disabled={s.certifications.length >= 30}
          onPress={() =>
            onChange({
              certifications: [
                ...s.certifications,
                {
                  id: newId(),
                  name: '',
                  issuer: null,
                  issued: null,
                  expires: null,
                  credentialId: null,
                  url: null,
                },
              ],
            })
          }
        />
      </SectionCard>

      <SectionCard title="Featured links">
        <Text variant="meta" tone="muted">
          Up to 6 posts, projects or articles you’re proud of.
        </Text>
        {s.featured.map((f, i) => (
          <ItemCard
            key={f.id}
            title={f.title || `Link ${i + 1}`}
            onRemove={() => onChange({ featured: s.featured.filter((y) => y.id !== f.id) })}
          >
            <Field
              label="Title"
              value={f.title}
              maxLength={100}
              onChange={(t) => feat(f.id, { title: t })}
            />
            <Field
              label="Link"
              value={f.url}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={300}
              onChange={(t) => feat(f.id, { url: t })}
            />
            <Field
              label="Short description"
              value={f.description}
              maxLength={200}
              onChange={(t) => feat(f.id, { description: t })}
            />
          </ItemCard>
        ))}
        <Button
          title="Add link"
          icon="add"
          kind="quiet"
          disabled={s.featured.length >= 6}
          onPress={() =>
            onChange({
              featured: [...s.featured, { id: newId(), title: '', url: '', description: null }],
            })
          }
        />
      </SectionCard>
    </>
  );
}

/** Schools, colleges and courses. */
export function EducationSections({
  value: s,
  onChange,
}: {
  value: ProfileSections;
  onChange: Patch;
}) {
  const ed = (id: string, p: Partial<Education>) =>
    onChange({ education: update(s.education, id, p) });
  return (
    <SectionCard title="Education">
      {s.education.map((e, i) => (
        <ItemCard
          key={e.id}
          title={e.school || `School ${i + 1}`}
          onRemove={() => onChange({ education: s.education.filter((x) => x.id !== e.id) })}
        >
          <Field
            label="School"
            value={e.school}
            maxLength={120}
            onChange={(t) => ed(e.id, { school: t })}
          />
          <Field
            label="Degree"
            value={e.degree}
            maxLength={120}
            placeholder="Bachelor’s, MBA, High school…"
            onChange={(t) => ed(e.id, { degree: t })}
          />
          <Field
            label="Field of study"
            value={e.field}
            maxLength={120}
            onChange={(t) => ed(e.id, { field: t })}
          />
          <View style={styles.row}>
            <Field
              label="Start year"
              value={e.startYear ? String(e.startYear) : ''}
              keyboardType="number-pad"
              maxLength={4}
              onChange={(t) => ed(e.id, { startYear: num(t) })}
            />
            <Field
              label="End year"
              value={e.endYear ? String(e.endYear) : ''}
              keyboardType="number-pad"
              maxLength={4}
              onChange={(t) => ed(e.id, { endYear: num(t) })}
            />
          </View>
          <Field
            label="Grade"
            value={e.grade}
            maxLength={40}
            onChange={(t) => ed(e.id, { grade: t })}
          />
          <Field
            label="Activities and societies"
            value={e.activities}
            maxLength={500}
            multiline
            onChange={(t) => ed(e.id, { activities: t })}
          />
          <Field
            label="Academic achievements"
            value={e.achievements ?? null}
            maxLength={1000}
            multiline
            onChange={(t) => ed(e.id, { achievements: t || null })}
          />
        </ItemCard>
      ))}
      <Button
        title="Add education"
        icon="add"
        kind="quiet"
        disabled={s.education.length >= 15}
        onPress={() =>
          onChange({
            education: [
              ...s.education,
              {
                id: newId(),
                school: '',
                degree: null,
                field: null,
                startYear: null,
                endYear: null,
                grade: null,
                activities: null,
                description: null,
              },
            ],
          })
        }
      />
    </SectionCard>
  );
}

/** Category, websites, skills, languages, interests and personal details. */
export function MoreSections({ value: s, onChange }: { value: ProfileSections; onChange: Patch }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <>
      <SectionCard title="Category">
        <Text variant="meta" tone="muted">
          Shows under your name, like on Instagram.
        </Text>
        <Chips
          label="Pick one"
          options={PROFILE_CATEGORIES}
          value={
            (PROFILE_CATEGORIES as readonly string[]).includes(s.category ?? '')
              ? (s.category as (typeof PROFILE_CATEGORIES)[number])
              : null
          }
          onChange={(v) => onChange({ category: v })}
        />
        <Field
          label="Or type your own"
          value={s.category}
          maxLength={60}
          onChange={(t) => onChange({ category: t || null })}
        />
      </SectionCard>

      <SectionCard title="Websites">
        {s.websites.map((w, i) => (
          <View key={i} style={[styles.row, { alignItems: 'flex-end' }]}>
            <Field
              label={`Website ${i + 1}`}
              value={w.url}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={300}
              placeholder="example.com"
              onChange={(t) =>
                onChange({ websites: s.websites.map((x, j) => (j === i ? { ...x, url: t } : x)) })
              }
            />
            <Field
              label="Label"
              value={w.label}
              maxLength={40}
              placeholder="Portfolio"
              onChange={(t) =>
                onChange({
                  websites: s.websites.map((x, j) => (j === i ? { ...x, label: t || null } : x)),
                })
              }
            />
            <Pressable
              onPress={() => onChange({ websites: s.websites.filter((_, j) => j !== i) })}
              accessibilityRole="button"
              accessibilityLabel={`Remove website ${i + 1}`}
              style={{ paddingBottom: 10 }}
            >
              <Ionicons name="trash-outline" size={18} color={c.danger} />
            </Pressable>
          </View>
        ))}
        <Button
          title="Add website"
          icon="add"
          kind="quiet"
          disabled={s.websites.length >= 5}
          onPress={() => onChange({ websites: [...s.websites, { url: '', label: null }] })}
        />
      </SectionCard>

      <SectionCard title="Skills">
        <Tags
          label="Skills"
          value={s.skills}
          max={50}
          placeholder="Market research"
          onChange={(skills) => onChange({ skills })}
        />
      </SectionCard>

      <SectionCard title="Languages">
        {s.languages.map((l, i) => (
          <ItemCard
            key={i}
            title={l.name || `Language ${i + 1}`}
            onRemove={() => onChange({ languages: s.languages.filter((_, j) => j !== i) })}
          >
            <Field
              label="Language"
              value={l.name}
              maxLength={40}
              onChange={(t) =>
                onChange({
                  languages: s.languages.map((x, j) => (j === i ? { ...x, name: t } : x)),
                })
              }
            />
            <Chips
              label="Proficiency"
              options={LANGUAGE_PROFICIENCIES}
              labels={PROFICIENCY_LABELS}
              value={l.proficiency}
              required
              onChange={(v) =>
                v &&
                onChange({
                  languages: s.languages.map((x, j) => (j === i ? { ...x, proficiency: v } : x)),
                })
              }
            />
          </ItemCard>
        ))}
        <Button
          title="Add language"
          icon="add"
          kind="quiet"
          disabled={s.languages.length >= 20}
          onPress={() =>
            onChange({
              languages: [...s.languages, { name: '', proficiency: 'professional_working' }],
            })
          }
        />
      </SectionCard>

      <SectionCard title="Interests">
        <Tags
          label="Interests"
          value={s.interests}
          max={30}
          placeholder="Travel, cricket, photography"
          onChange={(interests) => onChange({ interests })}
        />
      </SectionCard>

      <SectionCard title="Personal">
        <Chips
          label="Gender"
          options={GENDER_OPTIONS}
          value={
            (GENDER_OPTIONS as readonly string[]).includes(s.gender ?? '')
              ? (s.gender as (typeof GENDER_OPTIONS)[number])
              : null
          }
          onChange={(v) => onChange({ gender: v })}
        />
        <Chips
          label="Relationship status"
          options={RELATIONSHIP_STATUSES}
          labels={RELATIONSHIP_LABELS}
          value={s.relationship}
          onChange={(v) => onChange({ relationship: v })}
        />
        <Field
          label="Hometown"
          value={s.hometown}
          maxLength={100}
          placeholder="Jaipur, India"
          onChange={(t) => onChange({ hometown: t || null })}
        />
      </SectionCard>
    </>
  );
}

export type ProfileFile = {
  attachmentId: string;
  kind: 'image' | 'video' | 'document';
  name: string;
};

/**
 * CareerSpace editor: career summary (guided "Help me write" + optional AI polish), top skills
 * and skill groups, portfolio projects with files and links, and awards. docs/identity.md.
 */
export function CareerSections({
  value: s,
  onChange,
  facts,
  media,
  pickFile,
  polish,
}: {
  value: ProfileSections;
  onChange: Patch;
  facts: { title?: string | null; company?: string | null };
  /** Signed links for files already on the profile. */
  media: Record<string, { url: string; mimeType: string }>;
  /** Picks and uploads a file; null when cancelled. */
  pickFile: (kind: 'image' | 'any') => Promise<ProfileFile | null>;
  /** AI polish, only when the workspace has a model you may use. */
  polish?: (text: string) => Promise<string | null>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [guided, setGuided] = useState(false);
  const [answers, setAnswers] = useState<Partial<Record<CareerAboutKey, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const projects = s.projects ?? [];
  const awards = s.awards ?? [];
  const top = s.topSkills ?? [];
  const cats = s.skillCategories ?? {};
  const proj = (id: string, p: Partial<PortfolioProject>) =>
    onChange({ projects: update(projects, id, p) });
  const aw = (id: string, p: Partial<Award>) => onChange({ awards: update(awards, id, p) });
  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key);
    setProblem(null);
    try {
      await f();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SectionCard title="Career summary">
        <Field
          label="About (CareerSpace)"
          value={s.careerSummary ?? null}
          multiline
          maxLength={3000}
          placeholder="What you do, what you are good at and what you want next."
          onChange={(t) => onChange({ careerSummary: t || null })}
        />
        <View style={styles.row}>
          <Button
            title={guided ? 'Hide questions' : 'Help me write'}
            kind="quiet"
            icon="create-outline"
            onPress={() => setGuided((g) => !g)}
          />
          {polish && s.careerSummary ? (
            <Button
              title="Polish with AI"
              kind="quiet"
              icon="sparkles-outline"
              busy={busy === 'polish'}
              onPress={() =>
                void run('polish', async () => {
                  const t = await polish(s.careerSummary ?? '');
                  if (t) onChange({ careerSummary: t });
                })
              }
            />
          ) : null}
        </View>
        {guided ? (
          <View style={{ gap: space.sm }} testID="about-writer">
            {CAREER_ABOUT_PROMPTS.map((q) => (
              <Field
                key={q.key}
                label={q.label}
                placeholder={q.hint}
                value={answers[q.key] ?? ''}
                maxLength={400}
                onChange={(t) => setAnswers((a) => ({ ...a, [q.key]: t }))}
              />
            ))}
            <Button
              title="Write my summary"
              icon="checkmark"
              disabled={!Object.values(answers).some((v) => v?.trim())}
              onPress={() => {
                onChange({ careerSummary: composeCareerAbout(answers, facts) });
                setGuided(false);
              }}
            />
          </View>
        ) : null}
      </SectionCard>

      <SectionCard title="Skills">
        <Text variant="meta" tone="muted">
          Tap ★ to pin up to 5 top skills, then pick a group for each. Add skills under Work →
          Skills.
        </Text>
        {s.skills.length === 0 ? (
          <Text variant="meta" tone="subtle">
            No skills yet.
          </Text>
        ) : null}
        {s.skills.map((k) => {
          const pinned = top.some((t) => t.toLowerCase() === k.toLowerCase());
          return (
            <View key={k} style={{ gap: 6 }}>
              <View style={styles.row}>
                <Pressable
                  onPress={() =>
                    onChange({
                      topSkills: pinned
                        ? top.filter((t) => t.toLowerCase() !== k.toLowerCase())
                        : top.length < 5
                          ? [...top, k]
                          : top,
                    })
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: pinned }}
                  accessibilityLabel={`Pin ${k} as a top skill`}
                  hitSlop={8}
                >
                  <Ionicons name={pinned ? 'star' : 'star-outline'} size={20} color="#F5B83D" />
                </Pressable>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {k}
                </Text>
              </View>
              <Chips
                label={`Group for ${k}`}
                options={SKILL_CATEGORIES}
                labels={SKILL_CATEGORY_LABELS}
                value={cats[k] ?? null}
                onChange={(v) => {
                  const next = { ...cats };
                  if (v) next[k] = v;
                  else delete next[k];
                  onChange({ skillCategories: next });
                }}
              />
            </View>
          );
        })}
      </SectionCard>

      <SectionCard title="Portfolio projects">
        {projects.map((x, i) => (
          <ItemCard
            key={x.id}
            title={x.title || `Project ${i + 1}`}
            onRemove={() => onChange({ projects: projects.filter((y) => y.id !== x.id) })}
          >
            <Field
              label="Title"
              value={x.title}
              maxLength={120}
              onChange={(t) => proj(x.id, { title: t })}
            />
            <Chips
              label="Type"
              options={PROJECT_KINDS}
              labels={PROJECT_KIND_LABELS}
              value={x.kind}
              required
              onChange={(v) => v && proj(x.id, { kind: v })}
            />
            <Chips
              label="Status"
              options={['completed', 'ongoing'] as const}
              labels={{ completed: 'Completed', ongoing: 'Ongoing' }}
              value={x.status}
              required
              onChange={(v) => v && proj(x.id, { status: v })}
            />
            <MonthYearInput
              label="Start"
              value={x.start}
              onChange={(v) => proj(x.id, { start: v })}
            />
            <MonthYearInput label="End" value={x.end} onChange={(v) => proj(x.id, { end: v })} />
            <Field
              label="Description"
              value={x.description}
              multiline
              maxLength={3000}
              onChange={(t) => proj(x.id, { description: t || null })}
            />
            <Field
              label="My role"
              value={x.role}
              multiline
              maxLength={600}
              onChange={(t) => proj(x.id, { role: t || null })}
            />
            <Field
              label="Results"
              value={x.outcomes}
              multiline
              maxLength={1500}
              placeholder="Numbers, impact, what changed"
              onChange={(t) => proj(x.id, { outcomes: t || null })}
            />
            <Tags
              label="Skills"
              value={x.skills}
              max={15}
              placeholder="Research"
              onChange={(skills) => proj(x.id, { skills })}
            />
            <Text variant="label" tone="muted">
              Files ({x.media.length}/10)
            </Text>
            <View style={styles.wrap}>
              {x.media.map((m) => (
                <Pressable
                  key={m.attachmentId}
                  onPress={() =>
                    proj(x.id, { media: x.media.filter((y) => y.attachmentId !== m.attachmentId) })
                  }
                  accessibilityLabel={`Remove ${m.name ?? 'file'}`}
                  style={[styles.tag, { backgroundColor: alpha(c.accent, 0.14) }]}
                >
                  <Ionicons
                    name={
                      m.kind === 'image'
                        ? 'image-outline'
                        : m.kind === 'video'
                          ? 'videocam-outline'
                          : 'document-outline'
                    }
                    size={13}
                    color={c.accent}
                  />
                  <Text variant="meta" style={{ color: c.accent }} numberOfLines={1}>
                    {m.name ?? (media[m.attachmentId] ? 'File' : 'New file')}
                  </Text>
                  <Ionicons name="close" size={13} color={c.accent} />
                </Pressable>
              ))}
            </View>
            <View style={styles.row}>
              {(['image', 'any'] as const).map((k) => (
                <Button
                  key={k}
                  title={k === 'image' ? 'Add photo' : 'Add video or document'}
                  kind="quiet"
                  icon={k === 'image' ? 'image-outline' : 'attach-outline'}
                  disabled={x.media.length >= 10}
                  busy={busy === `${x.id}:${k}`}
                  onPress={() =>
                    void run(`${x.id}:${k}`, async () => {
                      const f = await pickFile(k);
                      if (f) proj(x.id, { media: [...x.media, f] });
                    })
                  }
                />
              ))}
            </View>
            {x.links.map((l, li) => (
              <View key={li} style={styles.row}>
                <Field
                  label={`Link ${li + 1}`}
                  value={l.url}
                  autoCapitalize="none"
                  keyboardType="url"
                  maxLength={300}
                  onChange={(t) =>
                    proj(x.id, {
                      links: x.links.map((y, j) => (j === li ? { ...y, url: t.trim() } : y)),
                    })
                  }
                />
                <Pressable
                  onPress={() => proj(x.id, { links: x.links.filter((_, j) => j !== li) })}
                  accessibilityLabel="Remove link"
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={20} color={c.textMuted} />
                </Pressable>
              </View>
            ))}
            {x.links.length < 6 ? (
              <Button
                title="Add link"
                kind="quiet"
                icon="link-outline"
                onPress={() =>
                  proj(x.id, { links: [...x.links, { url: '', label: null, type: 'link' }] })
                }
              />
            ) : null}
            <Pressable
              onPress={() => proj(x.id, { featured: !x.featured })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: x.featured }}
              disabled={!x.featured && projects.filter((y) => y.featured).length >= 3}
              style={styles.row}
            >
              <Ionicons
                name={x.featured ? 'checkbox' : 'square-outline'}
                size={20}
                color={c.accent}
              />
              <Text>Feature at the top of CareerSpace (up to 3)</Text>
            </Pressable>
            {s.experience.length ? (
              <Chips
                label="Part of this role"
                options={s.experience.map((e) => e.id)}
                labels={Object.fromEntries(
                  s.experience.map((e) => [e.id, `${e.title} · ${e.company}`]),
                )}
                value={x.experienceId}
                onChange={(v) => proj(x.id, { experienceId: v })}
              />
            ) : null}
          </ItemCard>
        ))}
        <Button
          title="Add project"
          icon="add"
          kind="quiet"
          disabled={projects.length >= 30}
          onPress={() =>
            onChange({
              projects: [
                ...projects,
                {
                  id: newId(),
                  title: '',
                  kind: 'project',
                  status: 'completed',
                  start: null,
                  end: null,
                  description: null,
                  role: null,
                  outcomes: null,
                  skills: [],
                  links: [],
                  media: [],
                  featured: false,
                  experienceId: null,
                },
              ],
            })
          }
        />
      </SectionCard>

      <SectionCard title="Awards and recognition">
        {awards.map((a, i) => (
          <ItemCard
            key={a.id}
            title={a.title || `Award ${i + 1}`}
            onRemove={() => onChange({ awards: awards.filter((y) => y.id !== a.id) })}
          >
            <Field
              label="Title"
              value={a.title}
              maxLength={120}
              onChange={(t) => aw(a.id, { title: t })}
            />
            <Chips
              label="Kind"
              options={AWARD_KINDS}
              labels={AWARD_KIND_LABELS}
              value={a.kind}
              required
              onChange={(v) => v && aw(a.id, { kind: v })}
            />
            <Field
              label="Given by"
              value={a.issuer}
              maxLength={120}
              onChange={(t) => aw(a.id, { issuer: t || null })}
            />
            <MonthYearInput label="Date" value={a.date} onChange={(v) => aw(a.id, { date: v })} />
            <Field
              label="Description"
              value={a.description}
              multiline
              maxLength={1000}
              onChange={(t) => aw(a.id, { description: t || null })}
            />
            <Field
              label="Link"
              value={a.url}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={300}
              onChange={(t) => aw(a.id, { url: t.trim() || null })}
            />
          </ItemCard>
        ))}
        <Button
          title="Add award"
          icon="add"
          kind="quiet"
          disabled={awards.length >= 30}
          onPress={() =>
            onChange({
              awards: [
                ...awards,
                {
                  id: newId(),
                  title: '',
                  kind: 'award',
                  issuer: null,
                  date: null,
                  description: null,
                  url: null,
                },
              ],
            })
          }
        />
      </SectionCard>
      {problem ? (
        <Text variant="meta" style={{ color: c.danger }}>
          {problem}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  suggest: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.md,
  },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  item: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});

/** Country, state and city (people search filters by them, docs/discovery.md). */
function PlaceEditor({
  value,
  onChange,
}: {
  value: ProfileSections['place'];
  onChange: (p: ProfileSections['place']) => void;
}) {
  const { theme } = useTheme();
  const v = value ?? { country: null, region: null, city: null };
  const [q, setQ] = useState('');
  const matches = q.trim() ? searchCountries(q).slice(0, 4) : [];
  const country = countryByCode(v.country);
  return (
    <View style={{ gap: 8 }}>
      {country ? (
        <Pressable
          onPress={() => onChange({ ...v, country: null })}
          accessibilityRole="button"
          accessibilityLabel={`Country ${country.name}, tap to change`}
          style={[styles.suggest, { borderColor: theme.colors.accent, alignSelf: 'flex-start' }]}
        >
          <Text variant="label">
            {country.flag} {country.name} ✕
          </Text>
        </Pressable>
      ) : (
        <>
          <Field label="Country" value={q} placeholder="India" onChange={setQ} />
          {matches.map((m) => (
            <Pressable
              key={m.code}
              onPress={() => {
                onChange({ ...v, country: m.code });
                setQ('');
              }}
              accessibilityRole="button"
            >
              <Text>
                {m.flag} {m.name}
              </Text>
            </Pressable>
          ))}
        </>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field
          label="State or region"
          value={v.region}
          maxLength={80}
          placeholder="Maharashtra"
          onChange={(t) => onChange({ ...v, region: t || null })}
        />
        <Field
          label="City"
          value={v.city}
          maxLength={80}
          placeholder="Pune"
          onChange={(t) => onChange({ ...v, city: t || null })}
        />
      </View>
    </View>
  );
}
