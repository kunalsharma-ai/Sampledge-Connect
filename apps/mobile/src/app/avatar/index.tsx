import { Ionicons } from '@expo/vector-icons';
import {
  AVATAR_ANIMATIONS,
  AVATAR_BACKGROUNDS,
  AVATAR_BG_COLORS,
  AVATAR_BROWS,
  AVATAR_COLORS,
  AVATAR_EARRINGS,
  AVATAR_EXPRESSIONS,
  AVATAR_EYES,
  AVATAR_EYE_COLORS,
  AVATAR_FACE_MARKS,
  AVATAR_FACE_SHAPES,
  AVATAR_FACIAL_HAIR,
  AVATAR_FESTIVALS,
  AVATAR_FRAMES,
  AVATAR_GLASSES,
  AVATAR_HAIR,
  AVATAR_HAIR_COLORS,
  AVATAR_HEADPHONES,
  AVATAR_HEADWEAR,
  AVATAR_LIGHTING,
  AVATAR_LIP_COLORS,
  AVATAR_LOOK_PRESETS,
  AVATAR_MOUTHS,
  AVATAR_NECKWEAR,
  AVATAR_NOSES,
  AVATAR_POSE_GROUPS,
  AVATAR_POSES,
  AVATAR_SKIN_TONES,
  AVATAR_STARTERS,
  AVATAR_STICKERS,
  AVATAR_REACTION_CATEGORIES,
  AVATAR_TOPS,
  MAX_AVATAR_LOOKS,
  describeAvatar,
  festivalLook,
  stickerAnimation,
  AVATAR_STATUSES,
  AVATAR_STATUS_DURATIONS,
  avatarStatusInfo,
  avatarStatusSticker,
  avatarStatusUntil,
  type AvatarStatusDuration,
  upcomingFestivalPacks,
  type AvatarAnimation,
  randomAvatar,
  sameAvatar,
  type AvatarAudience,
  type AvatarPose,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStudioState,
  featureUsable,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  AvatarArt,
  avatarPngFrom,
  useAvatarApi,
  useAvatarMotion,
  useAvatarRights,
  useAvatarStudio,
} from '../../lib/avatar';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

type Tab = 'studio' | 'looks' | 'stickers' | 'status' | 'history' | 'privacy';
type Cat =
  | 'face'
  | 'hair'
  | 'eyes'
  | 'clothing'
  | 'accessories'
  | 'background'
  | 'frame'
  | 'expressions'
  | 'poses'
  | 'festival';
const CATS: [Cat, string, boolean][] = [
  ['face', 'Face', true],
  ['hair', 'Hair', true],
  ['eyes', 'Eyes', false],
  ['clothing', 'Clothing', true],
  ['accessories', 'Accessories', false],
  ['background', 'Background', true],
  ['frame', 'Frame & light', false],
  ['expressions', 'Expressions', true],
  ['poses', 'Poses & motion', false],
  ['festival', 'Festival mode', true],
];
const TABS: [Tab, string][] = [
  ['studio', 'Studio'],
  ['looks', 'Looks'],
  ['stickers', 'Greetings'],
  ['status', 'Status'],
  ['history', 'History'],
  ['privacy', 'Privacy'],
];

function useDraft() {
  const [st, setSt] = useState<{ past: AvatarSpec[]; now: AvatarSpec | null; next: AvatarSpec[] }>({
    past: [],
    now: null,
    next: [],
  });
  return {
    draft: st.now,
    canUndo: st.past.length > 0,
    canRedo: st.next.length > 0,
    set: (s: AvatarSpec) =>
      setSt((x) =>
        // Same avatar once cleaned (e.g. a space just typed in the nameplate): keep the typed
        // text so the input does not snap back, but add no undo step.
        x.now && sameAvatar(x.now, s)
          ? { ...x, now: s }
          : { past: x.now ? [...x.past, x.now].slice(-50) : [], now: s, next: [] },
      ),
    reset: (s: AvatarSpec | null) => setSt({ past: [], now: s, next: [] }),
    undo: () =>
      setSt((x) =>
        x.past.length
          ? { past: x.past.slice(0, -1), now: x.past.at(-1)!, next: [x.now!, ...x.next] }
          : x,
      ),
    redo: () =>
      setSt((x) =>
        x.next.length ? { past: [...x.past, x.now!], now: x.next[0]!, next: x.next.slice(1) } : x,
      ),
  };
}

/** Avatar Studio on the phone (docs/avatar-studio.md). Same art, data and rules as the web. */
function AvatarStudioScreen() {
  const c = useTheme().theme.colors;
  const { data, error, setData } = useAvatarStudio();
  const studioOn = featureUsable(useAvatarRights(), 'avatar.studio');
  const api = useAvatarApi();
  const d = useDraft();
  const [tab, setTab] = useState<Tab>('studio');
  const [reactionCat, setReactionCat] = useState<string>('emotions');
  const [reactionGridW, setReactionGridW] = useState(0);
  // Fill the row: 4 tiles across on phones (3 on very narrow screens), never a ragged gap.
  const reactionCols = reactionGridW && reactionGridW < 300 ? 3 : 4;
  const reactionTile = reactionGridW
    ? Math.floor((reactionGridW - 8 * (reactionCols - 1)) / reactionCols) - 2
    : 92;
  const [cat, setCat] = useState<Cat>('face');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const photoRef = useRef<{ toDataURL?: (cb: (b: string) => void, o?: object) => void } | null>(
    null,
  );

  const saved = data?.avatar ?? null;
  const dirty = !!d.draft && !sameAvatar(d.draft, saved);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (saved && !dirtyRef.current) d.reset(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved && JSON.stringify(saved)]);

  const run = useCallback(
    async (label: string, fn: () => Promise<AvatarStudioState>) => {
      setBusy(label);
      try {
        const s = await fn();
        setData(s);
        return s;
      } catch (e) {
        Alert.alert('That didn’t work', (e as Error).message);
        return null;
      } finally {
        setBusy(null);
      }
    },
    [setData],
  );

  const useAsPhoto = async (spec: AvatarSpec) =>
    run('photo', async () => api.useAsPhoto(await avatarPngFrom(photoRef.current, spec)));

  const save = async () => {
    if (!d.draft) return;
    const s = await run('save', () => api.save(d.draft!));
    if (s?.usedAsPhoto && s.privacy.syncPhoto) await useAsPhoto(d.draft);
    setCreating(false);
  };

  const shown = d.draft ?? saved;
  const in3d = !!shown?.body3d;
  const open3d = (tab?: string) =>
    router.push({ pathname: '/avatar/studio', params: tab ? { tab } : {} });
  const simple = !!data?.privacy.simpleMode;
  const motion = useAvatarMotion();
  const festival = upcomingFestivalPacks()[0] ?? null;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: '3D Avatar Studio' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        testID="avatar-studio"
      >
        {!studioOn ? (
          <View
            accessibilityRole="alert"
            testID="avatar-studio-off"
            style={[styles.offNote, { borderColor: c.warning, backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="label">
              3D Avatar Studio is switched off in this workspace, so changes can’t be saved. You can
              still change your privacy, download your avatar or delete it (Privacy tab).
            </Text>
          </View>
        ) : null}
        <LinearGradient
          colors={['#0B4F40', '#1F8A70', '#5B4FD9']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroArt}>
            {shown ? (
              <AvatarArt
                spec={shown}
                size={196}
                nameplate
                animate={motion && !simple ? 'idle' : 'none'}
                label={describeAvatar(shown)}
              />
            ) : (
              <Ionicons name="person-outline" size={80} color="#fff" />
            )}
          </View>
          <Text variant="overline" style={{ color: '#fff', opacity: 0.9 }}>
            ✨ 3D Avatar Studio
          </Text>
          <Text variant="title" style={{ color: '#fff', textAlign: 'center' }}>
            Your Identity. Your Avatar. Your World.
          </Text>
          {data?.usedAsPhoto ? (
            <Text variant="meta" style={{ color: '#fff' }}>
              ✓ Your profile picture
            </Text>
          ) : null}
          {shown && saved ? (
            <View style={styles.heroRow}>
              <HeroBtn
                icon="color-wand-outline"
                label="Edit"
                onPress={() => (in3d ? open3d() : (setTab('studio'), setCat('face')))}
              />
              <HeroBtn
                icon="shirt-outline"
                label="Outfit"
                onPress={() => (in3d ? open3d('outfits') : (setTab('studio'), setCat('clothing')))}
              />
              <HeroBtn
                icon="happy-outline"
                label="Expressions"
                onPress={() =>
                  in3d ? open3d('expressions') : (setTab('studio'), setCat('expressions'))
                }
              />
              {festival ? (
                <HeroBtn
                  icon="sparkles-outline"
                  label={`${festival.emoji} ${festival.name}`}
                  onPress={() =>
                    in3d ? open3d('festival') : (setTab('studio'), setCat('festival'))
                  }
                />
              ) : null}
              <HeroBtn
                icon="camera-outline"
                label={busy === 'photo' ? 'Working…' : 'Use as profile picture'}
                solid
                onPress={() => void useAsPhoto(dirty ? shown : saved)}
              />
            </View>
          ) : null}
        </LinearGradient>

        {error && !data ? <Text tone="danger">{error}</Text> : null}
        {!data && !error ? <Text tone="muted">Loading your avatar…</Text> : null}

        {data && !saved && !d.draft && !creating ? (
          <View style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
            <Text variant="heading">Create my avatar</Text>
            <Text tone="muted">
              A full 3D person: choose the face, body, hair, clothes and shoes, then make it wave,
              dance and send greetings.
            </Text>
            <BigBtn label="Create in 3D" onPress={() => open3d()} />
            <Text tone="muted">Or start from a drawn avatar:</Text>
            <View style={styles.grid}>
              {AVATAR_STARTERS.map((s, i) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Start from avatar ${i + 1}`}
                  onPress={() => {
                    d.reset(null);
                    d.set(s.spec);
                    setCreating(true);
                  }}
                  style={[styles.tile, { borderColor: c.border }]}
                >
                  <AvatarArt spec={s.spec} size={92} />
                </Pressable>
              ))}
            </View>
            <SmallBtn
              icon="shuffle"
              label="Surprise me"
              onPress={() => (d.reset(null), d.set(randomAvatar()), setCreating(true))}
            />
            <View style={[styles.note, { borderColor: c.border }]}>
              <Text variant="bodyStrong">📷 Upload a photo and create my avatar</Text>
              <Text variant="meta" tone="muted">
                Needs an image AI service, which your workspace owner can add in Settings →
                Integrations. It isn’t set up yet, so build your avatar by hand for now. Only your
                own photo, with consent; deleted after use.
              </Text>
            </View>
          </View>
        ) : null}

        {data && (saved || d.draft || creating) ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {TABS.map(([id, label]) => (
                <Chip key={id} label={label} on={tab === id} onPress={() => setTab(id)} />
              ))}
            </ScrollView>

            {tab === 'studio' && saved ? (
              <View
                style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
                testID="avatar-3d"
              >
                <Text variant="heading">{in3d ? 'Your 3D avatar' : 'Meet your avatar in 3D'}</Text>
                <Text tone="muted">
                  {in3d
                    ? 'Turn it around, dress it, and try moves, expressions and places.'
                    : 'We keep your skin, hair, clothes and glasses. Nothing changes until you save.'}
                </Text>
                <BigBtn
                  label={in3d ? 'Open the 3D studio' : 'See it in 3D'}
                  onPress={() => open3d()}
                />
              </View>
            ) : null}
            {tab === 'studio' && d.draft && !in3d ? (
              <View style={{ gap: space.md }}>
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: c.surfaceRaised,
                      borderColor: c.border,
                      alignItems: 'center',
                    },
                  ]}
                >
                  <AvatarArt spec={d.draft} size={240} nameplate label={describeAvatar(d.draft)} />
                  <View style={styles.heroRow}>
                    <SmallBtn
                      icon="arrow-undo"
                      label="Undo"
                      disabled={!d.canUndo}
                      onPress={d.undo}
                    />
                    <SmallBtn
                      icon="arrow-redo"
                      label="Redo"
                      disabled={!d.canRedo}
                      onPress={d.redo}
                    />
                    <SmallBtn
                      icon="shuffle"
                      label="Surprise"
                      onPress={() => d.set({ ...randomAvatar(), nameplate: d.draft!.nameplate })}
                    />
                    <SmallBtn
                      icon="refresh"
                      label="Discard"
                      disabled={!dirty}
                      onPress={() => (d.reset(saved), !saved && setCreating(false))}
                    />
                  </View>
                  <View style={styles.heroRow}>
                    <BigBtn
                      label={busy === 'save' ? 'Saving…' : 'Save avatar'}
                      disabled={!(dirty || !saved)}
                      onPress={() => void save()}
                    />
                    <BigBtn
                      label="Save as a look"
                      secondary
                      disabled={data.looks.length >= MAX_AVATAR_LOOKS}
                      onPress={() => setLookOpen(true)}
                    />
                  </View>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6 }}
                >
                  {CATS.filter((x) => !simple || x[2]).map(([id, label]) => (
                    <Chip key={id} label={label} on={cat === id} onPress={() => setCat(id)} />
                  ))}
                </ScrollView>
                <View
                  style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
                >
                  <Panel
                    cat={cat}
                    s={d.draft}
                    set={(p) => d.set({ ...d.draft!, ...p })}
                    simple={simple}
                  />
                </View>
              </View>
            ) : null}

            {tab === 'looks' ? (
              data.looks.length ? (
                <View style={styles.grid}>
                  {data.looks.map((l) => (
                    <View
                      key={l.id}
                      style={[
                        styles.lookCard,
                        { backgroundColor: c.surfaceRaised, borderColor: c.border },
                      ]}
                    >
                      <AvatarArt spec={l.spec} size={130} label={l.name} />
                      <Text variant="bodyStrong">{l.name}</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <SmallBtn
                          icon="shirt-outline"
                          label={sameAvatar(l.spec, saved) ? 'Wearing' : 'Wear'}
                          disabled={sameAvatar(l.spec, saved)}
                          onPress={() => void run('wear', () => api.wearLook(l.id))}
                        />
                        <SmallBtn
                          icon="trash-outline"
                          label=""
                          onPress={() => void run('del', () => api.deleteLook(l.id))}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text tone="muted">
                  No saved looks yet. Dress your avatar, then tap “Save as a look”.
                </Text>
              )
            ) : null}

            {tab === 'stickers' && !saved ? (
              <Text tone="muted">
                Save your avatar first. Your greetings are drawn with your saved avatar.
              </Text>
            ) : null}

            {tab === 'stickers' && saved ? (
              <View style={{ gap: space.sm }}>
                <Text tone="muted">
                  {AVATAR_STICKERS.length} greetings and stickers with your avatar. Tap one to send
                  it with your own words, or use the avatar button in any chat.
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[
                      ['animated', '▶', 'Animated'] as const,
                      ...AVATAR_REACTION_CATEGORIES.map((x) => [x.id, x.icon, x.name] as const),
                    ].map(([id, icon, name]) => (
                      <Chip
                        key={id}
                        label={`${icon} ${name}`}
                        on={reactionCat === id}
                        onPress={() => setReactionCat(id)}
                      />
                    ))}
                  </View>
                </ScrollView>
                <View
                  style={styles.grid}
                  onLayout={(e) => setReactionGridW(e.nativeEvent.layout.width)}
                >
                  {AVATAR_STICKERS.filter((x) =>
                    reactionCat === 'animated' ? !!x.motion : x.category === reactionCat,
                  ).map((st) => (
                    <Pressable
                      key={st.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Send “${st.caption}”`}
                      onPress={() =>
                        router.push({ pathname: '/avatar/greeting', params: { sticker: st.id } })
                      }
                      style={[styles.tile, { borderColor: c.border }]}
                    >
                      <AvatarArt
                        spec={saved}
                        sticker={st}
                        size={reactionTile}
                        animate={
                          motion && reactionCat === 'animated' ? stickerAnimation(st.id) : 'none'
                        }
                        idPrefix={`tab${st.id}`}
                        label={st.caption}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {tab === 'history' ? (
              <View style={{ gap: space.sm }}>
                {data.versions.length ? (
                  <SmallBtn
                    icon="trash-outline"
                    label="Clear history"
                    onPress={() => void run('clear', () => api.clearVersions())}
                  />
                ) : (
                  <Text tone="muted">
                    Every time you save, the version is kept here (the last 30).
                  </Text>
                )}
                <View style={styles.grid}>
                  {data.versions.map((v, i) => (
                    <View
                      key={v.id}
                      style={[
                        styles.lookCard,
                        { backgroundColor: c.surfaceRaised, borderColor: c.border },
                      ]}
                    >
                      <AvatarArt spec={v.spec} size={110} />
                      <Text variant="meta" tone="muted">
                        {new Date(v.createdAt).toLocaleString()}
                      </Text>
                      {i === 0 ? (
                        <Text variant="label" style={{ color: c.accent }}>
                          Current
                        </Text>
                      ) : (
                        <SmallBtn
                          icon="time-outline"
                          label="Restore"
                          onPress={() => void run('restore', () => api.restoreVersion(v.id))}
                        />
                      )}
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {tab === 'status' ? <StatusPanel data={data} run={run} tile={reactionTile} /> : null}
            {tab === 'privacy' ? <Privacy data={data} run={run} /> : null}
          </>
        ) : null}
      </ScrollView>
      {/* Off-screen drawing that "Use as profile picture" reads back as a PNG. */}
      {shown ? (
        <View
          style={styles.offscreen}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <AvatarArt ref={photoRef} spec={dirty || !saved ? shown : saved} size={320} />
        </View>
      ) : null}
      <LookModal
        open={lookOpen}
        onClose={() => setLookOpen(false)}
        onSave={(name) => d.draft && void run('look', () => api.addLook(name, d.draft!))}
      />
    </Screen>
  );
}

function Panel({
  cat,
  s,
  set,
  simple,
}: {
  cat: Cat;
  s: AvatarSpec;
  set: (p: Partial<AvatarSpec>) => void;
  simple: boolean;
}) {
  switch (cat) {
    case 'face':
      return (
        <Section>
          <Opts
            label="Face shape"
            options={AVATAR_FACE_SHAPES}
            value={s.face}
            make={(face) => ({ ...s, face })}
            onPick={(face) => set({ face })}
            zoom
          />
          <Colors
            label="Skin tone"
            colors={AVATAR_SKIN_TONES}
            value={s.skin}
            onPick={(skin) => set({ skin })}
          />
          {!simple ? (
            <>
              <Chips
                label="Face details"
                options={AVATAR_FACE_MARKS}
                value={s.mark}
                onPick={(mark) => set({ mark })}
              />
              <Toggle
                label="Freckles"
                value={s.freckles}
                onChange={(freckles) => set({ freckles })}
              />
              <Toggle label="Rosy cheeks" value={s.blush} onChange={(blush) => set({ blush })} />
            </>
          ) : null}
        </Section>
      );
    case 'hair':
      return (
        <Section>
          <Opts
            label="Hairstyle"
            options={AVATAR_HAIR}
            value={s.hair}
            make={(hair) => ({
              ...s,
              hair,
              headwear: s.headwear === 'hijab' ? 'none' : s.headwear,
            })}
            onPick={(hair) =>
              set({ hair, ...(s.headwear === 'hijab' ? { headwear: 'none' as const } : {}) })
            }
            zoom
          />
          <Colors
            label="Hair colour"
            colors={AVATAR_HAIR_COLORS}
            value={s.hairColor}
            onPick={(hairColor) => set({ hairColor })}
          />
          {!simple ? (
            <Colors
              label="Highlights"
              colors={AVATAR_HAIR_COLORS}
              value={s.highlight}
              onPick={(highlight) => set({ highlight })}
              none
            />
          ) : null}
          <Opts
            label="Facial hair"
            options={AVATAR_FACIAL_HAIR}
            value={s.facialHair}
            make={(facialHair) => ({ ...s, facialHair })}
            onPick={(facialHair) => set({ facialHair })}
            zoom
          />
        </Section>
      );
    case 'eyes':
      return (
        <Section>
          <Opts
            label="Eye shape"
            options={AVATAR_EYES}
            value={s.eyes}
            make={(eyes) => ({ ...s, eyes })}
            onPick={(eyes) => set({ eyes })}
            zoom
          />
          <Colors
            label="Eye colour"
            colors={AVATAR_EYE_COLORS}
            value={s.eyeColor}
            onPick={(eyeColor) => set({ eyeColor })}
          />
          <Toggle label="Lashes" value={s.lashes} onChange={(lashes) => set({ lashes })} />
          <Chips
            label="Eyebrows"
            options={AVATAR_BROWS}
            value={s.brows}
            onPick={(brows) => set({ brows })}
          />
          <Chips
            label="Nose"
            options={AVATAR_NOSES}
            value={s.nose}
            onPick={(nose) => set({ nose })}
          />
          <Chips
            label="Lips"
            options={AVATAR_MOUTHS}
            value={s.mouth}
            onPick={(mouth) => set({ mouth })}
          />
          <Colors
            label="Lip colour"
            colors={AVATAR_LIP_COLORS}
            value={s.lipColor}
            onPick={(lipColor) => set({ lipColor })}
          />
        </Section>
      );
    case 'clothing':
      return (
        <Section>
          <Opts
            label="Outfit"
            options={AVATAR_TOPS}
            value={s.top}
            make={(top) => ({ ...s, top })}
            onPick={(top) => set({ top })}
          />
          <Colors
            label="Main colour"
            colors={AVATAR_COLORS}
            value={s.topColor}
            onPick={(topColor) => set({ topColor })}
          />
          <Colors
            label="Second colour"
            colors={AVATAR_COLORS}
            value={s.topAccent}
            onPick={(topAccent) => set({ topAccent })}
          />
        </Section>
      );
    case 'accessories':
      return (
        <Section>
          <Opts
            label="Glasses"
            options={AVATAR_GLASSES}
            value={s.glasses}
            make={(glasses) => ({ ...s, glasses })}
            onPick={(glasses) => set({ glasses })}
            zoom
          />
          <Opts
            label="Hats and head wear"
            options={AVATAR_HEADWEAR}
            value={s.headwear}
            make={(headwear) => ({ ...s, headwear })}
            onPick={(headwear) => set({ headwear })}
            zoom
          />
          {s.headwear !== 'none' ? (
            <Colors
              label="Head wear colour"
              colors={AVATAR_COLORS}
              value={s.headwearColor}
              onPick={(headwearColor) => set({ headwearColor })}
            />
          ) : null}
          <Chips
            label="Earrings"
            options={AVATAR_EARRINGS}
            value={s.earrings}
            onPick={(earrings) => set({ earrings })}
          />
          <Chips
            label="Neck"
            options={AVATAR_NECKWEAR}
            value={s.neckwear}
            onPick={(neckwear) => set({ neckwear })}
          />
          <Chips
            label="Headphones"
            options={AVATAR_HEADPHONES}
            value={s.headphones}
            onPick={(headphones) => set({ headphones })}
          />
          <Toggle
            label="Watch (shows in poses)"
            value={s.watch}
            onChange={(watch) => set({ watch })}
          />
          <Toggle label="Bag strap" value={s.bag} onChange={(bag) => set({ bag })} />
        </Section>
      );
    case 'background':
      return (
        <Section>
          <Opts
            label="Background"
            options={AVATAR_BACKGROUNDS}
            value={s.background}
            make={(background) => ({ ...s, background })}
            onPick={(background) => set({ background })}
          />
          <Text variant="label">Colours</Text>
          <View style={styles.swatches}>
            {AVATAR_BG_COLORS.map(([a, b]) => (
              <Pressable
                key={a + b}
                accessibilityRole="radio"
                accessibilityState={{ checked: s.bg1 === a && s.bg2 === b }}
                accessibilityLabel={`Background ${a} and ${b}`}
                onPress={() => set({ bg1: a, bg2: b })}
              >
                <LinearGradient
                  colors={[a, b]}
                  style={[styles.swatch, s.bg1 === a && s.bg2 === b && styles.swatchOn]}
                />
              </Pressable>
            ))}
          </View>
        </Section>
      );
    case 'frame':
      return (
        <Section>
          <Opts
            label="Profile frame"
            options={AVATAR_FRAMES}
            value={s.frame}
            make={(frame) => ({ ...s, frame })}
            onPick={(frame) => set({ frame })}
          />
          {s.frame !== 'none' ? (
            <Colors
              label="Frame colour"
              colors={AVATAR_COLORS}
              value={s.frameColor}
              onPick={(frameColor) => set({ frameColor })}
            />
          ) : null}
          <Chips
            label="Lighting"
            options={AVATAR_LIGHTING}
            value={s.lighting}
            onPick={(lighting) => set({ lighting })}
          />
          <NameplateInput value={s.nameplate} onChange={(nameplate) => set({ nameplate })} />
        </Section>
      );
    case 'expressions':
      return (
        <Opts
          label="Expression"
          options={AVATAR_EXPRESSIONS}
          value={s.expression}
          make={(expression) => ({ ...s, expression })}
          onPick={(expression) => set({ expression })}
          zoom
        />
      );
    case 'poses':
      return (
        <Section>
          <PosePicker
            value={s.pose}
            make={(pose) => ({ ...s, pose })}
            onPick={(pose) => set({ pose })}
          />
          <MotionPreview s={s} />
        </Section>
      );
    case 'festival':
      return (
        <Section>
          {upcomingFestivalPacks().length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              <Text variant="label">🎉 Coming up:</Text>
              {upcomingFestivalPacks().map((f) => (
                <Chip
                  key={f.id}
                  label={`${f.emoji} ${f.name}`}
                  on={s.festival === f.id}
                  onPress={() => set(festivalLook(s, f.id))}
                />
              ))}
            </View>
          ) : null}
          <Opts
            label="Festival"
            options={AVATAR_FESTIVALS}
            value={s.festival}
            make={(v) => festivalLook(s, v)}
            onPick={(v) => set(festivalLook(s, v))}
          />
          <Text tone="muted" variant="meta">
            Decorations and a matching scene. Your face, hair and outfit stay the same, and nothing
            changes until you save. Pick None to take the decorations off.
          </Text>
        </Section>
      );
  }
}

/** Try each motion on your avatar. Nothing about motion is saved. */
function MotionPreview({ s }: { s: AvatarSpec }) {
  const motion = useAvatarMotion();
  const [anim, setAnim] = useState<AvatarAnimation>('wave');
  return (
    <View style={{ gap: space.sm, alignItems: 'center' }}>
      <Text variant="label" style={{ alignSelf: 'flex-start' }}>
        Motion preview
      </Text>
      {/* Shown without its scene, as stickers are, so the person moves and the card doesn't. */}
      <AvatarArt
        spec={{ ...s, background: 'none', frame: 'none', festival: 'none' }}
        size={150}
        animate={motion ? anim : 'none'}
        idPrefix="motion"
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {AVATAR_ANIMATIONS.map((a) => (
          <Chip key={a.id} label={a.name} on={anim === a.id} onPress={() => setAnim(a.id)} />
        ))}
      </View>
      <Text tone="muted" variant="meta">
        {motion
          ? 'Your stickers move like this in chats, comments and status replies.'
          : 'Animations are off (Privacy, or your phone’s reduce-motion setting).'}
      </Text>
    </View>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <View style={{ gap: space.md }}>{children}</View>;
}

/**
 * Poses tab (same groups and hints as the web): two large cards per row on your own avatar,
 * a check badge and accent outline on the chosen pose, and a soft press-down. Theme colours
 * only, so it follows light, dark and every palette.
 */
function PosePicker({
  value,
  make,
  onPick,
}: {
  value: AvatarPose;
  make: (v: AvatarPose) => AvatarSpec;
  onPick: (v: AvatarPose) => void;
}) {
  const c = useTheme().theme.colors;
  const current = AVATAR_POSES.find((p) => p.id === value);
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.poseHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">Pose</Text>
          <Text variant="meta" tone="muted">
            A gesture for your avatar card, downloads and stickers.
          </Text>
        </View>
        {current ? (
          <View
            style={[
              styles.posePill,
              { backgroundColor: c.accent + '22', borderColor: c.accent + '66' },
            ]}
          >
            <Ionicons name="checkmark" size={14} color={c.accent} />
            <Text variant="label">{current.name}</Text>
          </View>
        ) : null}
      </View>
      {AVATAR_POSE_GROUPS.map((g) => (
        <View key={g.id} style={{ gap: 8 }}>
          <Text variant="label" tone="muted" style={styles.poseGroup}>
            {g.name}
          </Text>
          <View style={styles.poseGrid} accessibilityRole="radiogroup" accessibilityLabel={g.name}>
            {g.poses.map((p) => {
              const on = value === p.id;
              const name = AVATAR_POSES.find((o) => o.id === p.id)?.name ?? p.id;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={`${name}: ${p.hint}`}
                  onPress={() => onPick(p.id)}
                  style={({ pressed }) => [
                    styles.poseCard,
                    {
                      backgroundColor: c.surfaceRaised,
                      borderColor: on ? c.accent : c.border,
                      borderWidth: on ? 2 : 1,
                      transform: [{ scale: pressed ? 0.97 : 1 }],
                    },
                    on ? { shadowColor: c.accent, shadowOpacity: 0.3, elevation: 4 } : null,
                  ]}
                >
                  <LinearGradient
                    colors={[c.accent + '1A', c.accentSecondary + '1A']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.poseArt}
                  >
                    <AvatarArt spec={make(p.id)} size={132} idPrefix={`p${p.id}`} />
                  </LinearGradient>
                  <View style={[styles.poseText, on ? { backgroundColor: c.accent + '1A' } : null]}>
                    <Text variant="label" numberOfLines={1}>
                      {name}
                    </Text>
                    <Text variant="meta" tone="muted" numberOfLines={1}>
                      {p.hint}
                    </Text>
                  </View>
                  {on ? (
                    <View style={[styles.poseCheck, { backgroundColor: c.accent }]}>
                      <Ionicons name="checkmark" size={16} color={c.onAccent} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

function Opts<T extends string>({
  label,
  options,
  value,
  make,
  onPick,
  zoom,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  make: (v: T) => AvatarSpec;
  onPick: (v: T) => void;
  zoom?: boolean;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === o.id }}
            aria-checked={value === o.id}
            accessibilityLabel={o.name}
            onPress={() => onPick(o.id)}
            style={[
              styles.opt,
              {
                borderColor: value === o.id ? c.accent : c.border,
                borderWidth: value === o.id ? 2 : 1,
              },
            ]}
          >
            <View style={styles.optArt}>
              <View style={zoom ? { transform: [{ scale: 1.55 }, { translateY: 6 }] } : undefined}>
                <AvatarArt spec={make(o.id)} size={72} idPrefix={`o${o.id}`} />
              </View>
            </View>
            <Text variant="meta" numberOfLines={1}>
              {o.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Chips<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <View style={styles.swatches}>
        {options.map((o) => (
          <Chip key={o.id} label={o.name} on={value === o.id} onPress={() => onPick(o.id)} />
        ))}
      </View>
    </View>
  );
}

function Colors({
  label,
  colors,
  value,
  onPick,
  none,
}: {
  label: string;
  colors: readonly string[];
  value: string | null;
  onPick: (c: string) => void;
  none?: boolean;
}) {
  const pick = onPick as (c: string | null) => void;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {none ? <Chip label="None" on={value === null} onPress={() => pick(null)} /> : null}
        {colors.map((col) => (
          <Pressable
            key={col}
            accessibilityRole="radio"
            accessibilityLabel={col}
            accessibilityState={{ checked: value?.toLowerCase() === col.toLowerCase() }}
            onPress={() => onPick(col)}
            style={[
              styles.swatch,
              { backgroundColor: col },
              value?.toLowerCase() === col.toLowerCase() && styles.swatchOn,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function Toggle({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function NameplateInput({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">Nameplate</Text>
      <TextInput
        value={value ?? ''}
        maxLength={24}
        placeholder="A name or a few words"
        placeholderTextColor={c.textMuted}
        onChangeText={(t) => onChange(t || null)}
        style={[styles.input, { color: c.text, borderColor: c.border }]}
      />
    </View>
  );
}

const AUDIENCES: { id: AvatarAudience; name: string }[] = [
  { id: 'everyone', name: 'Everyone' },
  { id: 'connections', name: 'My connections' },
  { id: 'nobody', name: 'Only me' },
];

/**
 * Status avatar: pick how you are (In a meeting, On leave…) for a while, or let your avatar
 * follow your presence badge, and choose who sees it.
 */
function StatusPanel({
  data,
  run,
  tile,
}: {
  data: AvatarStudioState;
  run: (l: string, fn: () => Promise<AvatarStudioState>) => Promise<unknown>;
  tile: number;
}) {
  const c = useTheme().theme.colors;
  const api = useAvatarApi();
  const motion = useAvatarMotion();
  const [duration, setDuration] = useState<AvatarStatusDuration>('today');
  const [gridW, setGridW] = useState(0);
  const p = data.privacy;
  const spec = data.avatar;
  const current = avatarStatusInfo(data.status?.id);
  const set = (patch: Partial<AvatarPrivacy>) => void run('privacy', () => api.setPrivacy(patch));
  const cols = gridW && gridW < 300 ? 2 : 3;
  const size = gridW ? Math.floor((gridW - 8 * (cols - 1)) / cols) - 2 : tile || 96;
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        <Text variant="heading">Status avatar</Text>
        <Text tone="muted" testID="avatar-status-current">
          {current
            ? `${current.emoji} ${current.label}${data.status?.until ? ` until ${new Date(data.status.until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`
            : p.statusFromPresence
              ? 'Following your presence badge'
              : 'No status picked'}
        </Text>
        {current ? (
          <SmallBtn
            icon="close-circle-outline"
            label="Clear status"
            onPress={() => void run('status', () => api.setStatus(null))}
          />
        ) : null}
        {!spec ? (
          <Text tone="muted">Create your avatar first. Your status shows on it.</Text>
        ) : null}
        <Chips
          label="Show it for"
          options={AVATAR_STATUS_DURATIONS.map((d) => ({ id: d.id, name: d.label }))}
          value={duration}
          onPick={setDuration}
        />
        <View
          style={styles.grid}
          onLayout={(e) => setGridW(e.nativeEvent.layout.width)}
          accessibilityRole="radiogroup"
          accessibilityLabel="Status"
        >
          {AVATAR_STATUSES.map((st) => {
            const on = data.status?.id === st.id;
            return (
              <Pressable
                key={st.id}
                testID={`avatar-status-${st.id}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: !spec }}
                accessibilityLabel={st.label}
                disabled={!spec}
                onPress={() =>
                  void run('status', () => api.setStatus(st.id, avatarStatusUntil(duration)))
                }
                style={[
                  styles.tile,
                  {
                    width: size + 2,
                    alignItems: 'center',
                    paddingBottom: 6,
                    borderColor: on ? c.accent : c.border,
                    borderWidth: on ? 2 : 1,
                    opacity: spec ? 1 : 0.5,
                  },
                ]}
              >
                {spec ? (
                  <AvatarArt
                    spec={spec}
                    sticker={avatarStatusSticker(st.id)}
                    caption={false}
                    size={size - 4}
                    animate={motion && on ? stickerAnimation(st.sticker) : 'none'}
                    idPrefix={`st${st.id}`}
                  />
                ) : (
                  <Text style={{ fontSize: 32, paddingVertical: 16 }}>{st.emoji}</Text>
                )}
                <Text variant="label" tone={on ? 'accent' : 'default'}>
                  {st.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        <Chips
          label="Who sees my status avatar"
          options={AUDIENCES}
          value={p.statusAudience}
          onPick={(statusAudience) => set({ statusAudience })}
        />
        <Toggle
          label="Follow my presence"
          hint="With no status picked, your avatar shows Available, Busy, In a meeting, Away or Do not disturb from your presence badge. People who can't see your badge never see it here."
          value={p.statusFromPresence}
          onChange={(statusFromPresence) => set({ statusFromPresence })}
        />
      </View>
    </View>
  );
}

function Privacy({
  data,
  run,
}: {
  data: AvatarStudioState;
  run: (l: string, fn: () => Promise<AvatarStudioState>) => Promise<unknown>;
}) {
  const c = useTheme().theme.colors;
  const api = useAvatarApi();
  const p = data.privacy;
  const set = (patch: Partial<AvatarPrivacy>) => void run('privacy', () => api.setPrivacy(patch));
  return (
    <View style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
      <Chips
        label="Who can see my avatar card"
        options={AUDIENCES}
        value={p.visibility}
        onPick={(visibility) => set({ visibility })}
      />
      <Chips
        label="Who can include my avatar in shared pictures"
        options={AUDIENCES}
        value={p.allowUse}
        onPick={(allowUse) => set({ allowUse })}
      />
      <Toggle
        label="Show my avatar next to my name in lists"
        hint="Members, People, Contacts and birthdays. Your profile picture never changes."
        value={p.showInLists}
        onChange={(showInLists) => set({ showInLists })}
      />
      <Toggle
        label="Avatar invitations"
        hint="Duos, group pictures and challenges. You always approve first."
        value={p.invitations}
        onChange={(invitations) => set({ invitations })}
      />
      <Toggle
        label="Avatar collaborations"
        value={p.collaborations}
        onChange={(collaborations) => set({ collaborations })}
      />
      <Toggle
        label="Match my avatar to my mood"
        hint="Uses only the mood you set on your profile, never a guess."
        value={p.moodAvatar}
        onChange={(moodAvatar) => set({ moodAvatar })}
      />
      {p.moodAvatar ? (
        <Chips
          label="Who sees the mood expression"
          options={AUDIENCES}
          value={p.moodAudience}
          onPick={(moodAudience) => set({ moodAudience })}
        />
      ) : null}
      <Toggle
        label="Keep my profile picture in step"
        value={p.syncPhoto}
        onChange={(syncPhoto) => set({ syncPhoto })}
      />
      <Toggle
        label="Simple mode"
        hint="Fewer, larger choices."
        value={p.simpleMode}
        onChange={(simpleMode) => set({ simpleMode })}
      />
      <Toggle
        label="Play avatar animations"
        hint="Stickers and avatars move gently. Your phone’s reduce-motion setting always stops them."
        value={p.animate}
        onChange={(animate) => set({ animate })}
      />
      <SmallBtn
        icon="refresh"
        label="Reset avatar"
        onPress={() =>
          Alert.alert(
            'Reset your avatar?',
            'Your avatar, saved looks and history are deleted. You can also take your avatar out of stickers you sent: each turns into its words, like “👋 Hi”. Chats under a legal hold keep theirs.',
            [
              { text: 'Keep it', style: 'cancel' },
              {
                text: 'Reset',
                style: 'destructive',
                onPress: () => void run('reset', () => api.reset()),
              },
              {
                text: 'Reset and remove from sent stickers',
                style: 'destructive',
                onPress: () =>
                  void run('reset', async () => {
                    const r = await api.reset(true);
                    Alert.alert(
                      'Avatar reset',
                      `Removed from ${r.stickersRemoved ?? 0} sent sticker${r.stickersRemoved === 1 ? '' : 's'}${r.stickersKept ? `; ${r.stickersKept} kept under a legal hold` : ''}.`,
                    );
                    return r;
                  }),
              },
            ],
          )
        }
      />
    </View>
  );
}

function LookModal({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (n: string) => void;
}) {
  const c = useTheme().theme.colors;
  const [name, setName] = useState('');
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBack}>
        <View
          style={[
            styles.card,
            { backgroundColor: c.surfaceRaised, borderColor: c.border, width: '90%' },
          ]}
        >
          <Text variant="heading">Save as a look</Text>
          <View style={styles.swatches}>
            {AVATAR_LOOK_PRESETS.map((p) => (
              <Chip key={p} label={p} on={name === p} onPress={() => setName(p)} />
            ))}
          </View>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={30}
            placeholder="Name this look"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text, borderColor: c.border }]}
          />
          <View style={styles.heroRow}>
            <BigBtn label="Cancel" secondary onPress={onClose} />
            <BigBtn
              label="Save look"
              disabled={!name.trim()}
              onPress={() => {
                onSave(name.trim());
                setName('');
                onClose();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent' },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

function HeroBtn({
  icon,
  label,
  onPress,
  solid,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  solid?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.heroBtn, solid && { backgroundColor: '#fff' }]}
    >
      <Ionicons name={icon} size={16} color={solid ? '#0B4F40' : '#fff'} />
      <Text variant="label" style={{ color: solid ? '#0B4F40' : '#fff' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function SmallBtn({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label || icon}
      disabled={disabled}
      onPress={onPress}
      style={[styles.small, { borderColor: c.border, opacity: disabled ? 0.4 : 1 }]}
    >
      <Ionicons name={icon} size={16} color={c.text} />
      {label ? <Text variant="label">{label}</Text> : null}
    </Pressable>
  );
}

function BigBtn({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.big,
        {
          backgroundColor: secondary ? 'transparent' : c.accent,
          borderColor: secondary ? c.border : c.accent,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      <Text variant="bodyStrong" style={{ color: secondary ? c.text : c.onAccent }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, alignItems: 'center', gap: 6 },
  heroArt: {
    borderRadius: 28,
    padding: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    marginBottom: 6,
    overflow: 'hidden',
  },
  heroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
    marginTop: 6,
  },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.md,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  offNote: { borderWidth: 1, borderRadius: radius.md, padding: space.md },
  tile: { borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  opt: { width: 84, alignItems: 'center', borderRadius: radius.md, padding: 4, gap: 2 },
  optArt: { width: 72, height: 72, borderRadius: radius.sm, overflow: 'hidden' },
  poseHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  posePill: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  poseGroup: { textTransform: 'uppercase', letterSpacing: 0.8 },
  poseGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  poseCard: {
    width: '48%',
    flexGrow: 1,
    maxWidth: '50%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
  },
  poseArt: { alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  poseText: { paddingHorizontal: 10, paddingVertical: 8, gap: 1 },
  poseCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lookCard: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 6,
    alignItems: 'center',
  },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  swatchOn: { borderWidth: 3, borderColor: '#1F8A70' },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  big: {
    flex: 1,
    minWidth: 140,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  note: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: space.md,
    gap: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  modalBack: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offscreen: { position: 'absolute', left: -2000, top: 0, width: 320, height: 320 },
});

export default withSection('games', AvatarStudioScreen);
