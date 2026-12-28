import { Ionicons } from '@expo/vector-icons';
import {
  HUB_ABOUT_MAX,
  HUB_CHANNEL_CATEGORIES,
  HUB_CHANNEL_TYPE_INFO,
  HUB_COVERS,
  HUB_NAME_MAX,
  HUB_POST_WHO,
  HUB_TAGS_MAX,
  HUB_WHO,
  HUB_WHO_LABEL,
  type HubChannelCategory,
  type HubChannelRules,
  type HubChannelType,
  type HubCoverId,
  type HubHome,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { keepPickedFile } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Field } from '../ChannelBits';
import type { GroupIconDraft } from '../GroupIcon';
import { GroupIconSheet } from '../GroupIconSheet';
import { Text } from '../Text';
import { Choice } from '../voice/VoiceBits';
import { ChannelIcon, Cover, PillButton, TypeBadge, tryTo } from './HubBits';

export interface ChannelDraft {
  type: HubChannelType;
  name: string;
  about: string;
  category: HubChannelCategory;
  tags: string;
  departmentId: string | null;
  rules: HubChannelRules;
  cover: HubCoverId;
  coverUrl: string | null;
  /** `undefined` keeps the picture it has. */
  coverImageId?: string | null;
}
export const tagsOf = (s: string) =>
  s
    .split(/[,\s]+/)
    .map((t) => t.replace(/^#+/, '').slice(0, 30))
    .filter(Boolean)
    .slice(0, HUB_TAGS_MAX);

type Props = { d: ChannelDraft; set: (p: Partial<ChannelDraft>) => void };

type CoverDraft = Pick<ChannelDraft, 'cover' | 'coverUrl' | 'coverImageId'>;
/** A gradient, or an own picture. */
export function CoverFields({ d, set }: { d: CoverDraft; set: (p: Partial<CoverDraft>) => void }) {
  const c = useTheme().theme.colors;
  const { engine } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const picture = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [3, 1],
      quality: 0.85,
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy(true);
    await tryTo(
      (async () => {
        const name = a.fileName ?? 'cover.jpg';
        const uri = await keepPickedFile(a.uri, name);
        const id = await engine.hubUpload({
          uri,
          fileName: name,
          mimeType: a.mimeType ?? 'image/jpeg',
          sizeBytes: a.fileSize ?? 1,
        });
        set({ coverImageId: id, coverUrl: uri });
      })(),
      'Couldn’t add the picture',
    );
    setBusy(false);
  };
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.covers}>
        {HUB_COVERS.map((x) => {
          const on = d.cover === x.id && !d.coverUrl;
          return (
            <Pressable
              key={x.id}
              onPress={() => set({ cover: x.id, coverImageId: null, coverUrl: null })}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${x.label} cover`}
              style={[styles.swatch, { borderColor: on ? c.accent : 'transparent' }]}
            >
              <LinearGradient colors={[x.from, x.via, x.to]} style={styles.dot}>
                {on ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
              </LinearGradient>
            </Pressable>
          );
        })}
      </View>
      <PillButton
        icon="image-outline"
        title={busy ? 'Uploading' : 'Own picture'}
        disabled={busy}
        onPress={() => void picture()}
      />
    </View>
  );
}

export function LookFields({
  d,
  set,
  icon,
  onIcon,
}: Props & {
  icon: Parameters<typeof ChannelIcon>[0]['channel']['icon'];
  onIcon?: (i: GroupIconDraft) => void;
}) {
  const c = useTheme().theme.colors;
  const [picking, setPicking] = useState(false);
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.preview, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Cover channel={d} height={90} />
        <View style={{ paddingHorizontal: space.md, paddingBottom: space.md }}>
          <Pressable
            disabled={!onIcon}
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel="Choose an icon"
            style={{ marginTop: -30, alignSelf: 'flex-start' }}
          >
            <ChannelIcon
              channel={{ ...d, name: d.name || 'New', icon }}
              size={58}
              ring={c.surface}
            />
          </Pressable>
          <Text variant="heading" numberOfLines={1} style={{ marginVertical: 6 }}>
            {d.name || 'Channel name'}
          </Text>
          <TypeBadge type={d.type} />
        </View>
      </View>
      {onIcon ? (
        <PillButton icon="happy-outline" title="Choose an icon" onPress={() => setPicking(true)} />
      ) : null}
      <CoverFields d={d} set={set} />
      {onIcon ? (
        <GroupIconSheet
          visible={picking}
          current={icon}
          name={d.name || 'New'}
          onPick={onIcon}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

export function DetailFields({
  d,
  set,
  departments,
  named = true,
}: Props & { departments: HubHome['departments']; named?: boolean }) {
  return (
    <View style={{ gap: space.lg }}>
      {named ? (
        <Field
          label="Name"
          help="Each name is used once. Letters, numbers, spaces, - _ ."
          value={d.name}
          maxLength={HUB_NAME_MAX}
          placeholder={HUB_CHANNEL_TYPE_INFO[d.type].examples.split(', ')[0]}
          onChangeText={(name) => set({ name })}
        />
      ) : null}
      <Field
        label="About"
        value={d.about}
        multiline
        maxLength={HUB_ABOUT_MAX}
        placeholder="What is this channel for?"
        onChangeText={(about) => set({ about })}
      />
      <Choice
        label="Category"
        value={d.category}
        options={HUB_CHANNEL_CATEGORIES}
        onChange={(category) => set({ category })}
      />
      <Field
        label="Tags"
        help="Separate them with a comma."
        value={d.tags}
        autoCapitalize="none"
        placeholder="survey, fieldwork"
        onChangeText={(tags) => set({ tags })}
      />
      {d.type === 'department' && departments.length ? (
        <Choice
          label="Department"
          value={d.departmentId ?? ''}
          options={[
            { id: '', label: 'None' },
            ...departments.map((x) => ({ id: x.departmentId, label: x.name })),
          ]}
          onChange={(v) => set({ departmentId: v || null })}
        />
      ) : null}
    </View>
  );
}

export function RuleFields({ d, set }: Props) {
  const who = <K extends string>(list: readonly K[]) =>
    list.map((id) => ({ id, label: HUB_WHO_LABEL[id as keyof typeof HUB_WHO_LABEL] }));
  return (
    <View style={{ gap: space.lg }}>
      <Choice
        label="Who can post"
        value={d.rules.post}
        options={who(HUB_POST_WHO)}
        onChange={(post) => set({ rules: { ...d.rules, post } })}
      />
      <Choice
        label="Who can comment"
        value={d.rules.comment}
        options={who(HUB_WHO)}
        onChange={(comment) => set({ rules: { ...d.rules, comment } })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  covers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swatch: { borderWidth: 2, borderRadius: 24, padding: 2 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
