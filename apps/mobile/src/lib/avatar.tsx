import {
  featureUsable,
  renderAvatarSvg,
  type MyEntitlements,
  type AvatarAnimation,
  type AvatarLook,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStatusId,
  type AvatarStudioState,
  type PublicAvatar,
  type RenderAvatarOptions,
} from '@sampledge/contracts';
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../state/AppProvider';
import { keepEntitlementsFresh } from './entitlementLoads';

/** Avatar Studio on the phone (docs/avatar-studio.md): same API and art as the web. */
export function useAvatarApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T,>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
      engine.avatarStudio<T>(method, `/v1/avatar-studio${path}`, body);
    return {
      me: () => call<AvatarStudioState>('GET', '/me'),
      save: (spec: AvatarSpec, note?: string | null) =>
        call<AvatarStudioState>('PUT', '/me', { spec, note: note ?? null }),
      /** `removeSent`: your avatar also leaves the stickers you sent (they keep their words). */
      reset: (removeSent = false) =>
        call<AvatarStudioState & { stickersRemoved?: number; stickersKept?: number }>(
          'DELETE',
          removeSent ? '/me?stickers=remove' : '/me',
        ),
      exportJson: () => call<Record<string, unknown>>('GET', '/me/export'),
      setPrivacy: (p: Partial<AvatarPrivacy>) => call<AvatarStudioState>('PUT', '/privacy', p),
      /** Status avatar (In a meeting, On leave…); null clears it. */
      setStatus: (status: AvatarStatusId | null, until: string | null = null) =>
        call<AvatarStudioState>('PUT', '/me/status', { status, until }),
      addLook: (name: string, spec: AvatarSpec) =>
        call<AvatarStudioState>('POST', '/looks', { name, spec }),
      updateLook: (id: string, patch: Partial<Pick<AvatarLook, 'name' | 'spec'>>) =>
        call<AvatarStudioState>('PUT', `/looks/${id}`, patch),
      deleteLook: (id: string) => call<AvatarStudioState>('DELETE', `/looks/${id}`),
      wearLook: (id: string) => call<AvatarStudioState>('POST', `/looks/${id}/wear`),
      restoreVersion: (id: string) => call<AvatarStudioState>('POST', `/versions/${id}/restore`),
      deleteVersion: (id: string) => call<AvatarStudioState>('DELETE', `/versions/${id}`),
      clearVersions: () => call<AvatarStudioState>('DELETE', '/versions'),
      user: (id: string) => call<PublicAvatar>('GET', `/users/${id}`),
      lookup: (userIds: string[]) => call<PublicAvatar[]>('POST', '/users/lookup', { userIds }),
      trending: () => call<{ stickers: string[] }>('GET', '/trending'),
      /** Makes a PNG (from {@link avatarPngFrom}) this account's profile picture. */
      useAsPhoto: async (png: string) => {
        await engine.setAvatarNow(png);
        return call<AvatarStudioState>('PUT', '/me/photo', { used: true });
      },
    };
  }, [engine]);
}
export type AvatarApi = ReturnType<typeof useAvatarApi>;

/** Your studio, re-read when it changes on any device. */
export function useAvatarStudio() {
  const { engine } = useWorkspace();
  const api = useAvatarApi();
  const [data, setData] = useState<AvatarStudioState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    return engine.events.on('avatar', () => void load());
  }, [engine, load]);
  useEffect(() => {
    if (data) setMotionPref(data.privacy.animate !== false);
  }, [data]);
  return { data, error, reload: load, setData };
}

// "Play avatar animations" plus the device's reduce-motion setting, shared by every avatar.
let motionPref: boolean | null = null;
let motionLoading = false;
let reduceMotion = false;
const motionSubs = new Set<() => void>();
const notify = () => motionSubs.forEach((f) => f());
function setMotionPref(on: boolean) {
  if (motionPref === on) return;
  motionPref = on;
  notify();
}
void AccessibilityInfo.isReduceMotionEnabled?.()
  .then((r) => {
    reduceMotion = r;
    notify();
  })
  .catch(() => undefined);
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (r) => {
  reduceMotion = r;
  notify();
});

// The workspace's avatar rules (Avatar Studio, stickers + packs, animation), fetched once and
// shared by every bubble and picker; refreshed when the entitlements change.
let rights: { engine: unknown; e: MyEntitlements | null } = { engine: null, e: null };
const rightsSubs = new Set<() => void>();
let rightsVersion = 0;

/** Your entitlements as far as avatars go (null while loading = everything allowed). */
export function useAvatarRights(): MyEntitlements | null {
  const { engine } = useWorkspace();
  useSyncExternalStore(
    (f) => {
      rightsSubs.add(f);
      return () => rightsSubs.delete(f);
    },
    () => rightsVersion,
  );
  useEffect(() => {
    if (rights.engine === engine) return;
    rights = { engine, e: null };
    const load = () =>
      engine
        .platform<MyEntitlements>('GET', '/v1/me/entitlements')
        .then((e) => {
          if (rights.engine !== engine) return;
          rights = { engine, e };
          rightsVersion++;
          rightsSubs.forEach((f) => f());
        })
        .catch(() => undefined);
    keepEntitlementsFresh(engine, () => void load());
  }, [engine]);
  return rights.engine === engine ? rights.e : null;
}

/** Whether avatars and stickers should move for you (and the workspace allows animation). */
export function useAvatarMotion() {
  const api = useAvatarApi();
  const animated = featureUsable(useAvatarRights(), 'avatar.animated');
  const on = useSyncExternalStore(
    (f) => {
      motionSubs.add(f);
      return () => motionSubs.delete(f);
    },
    () => (motionPref ?? false) && !reduceMotion,
  );
  useEffect(() => {
    if (motionPref !== null || motionLoading) return;
    motionLoading = true;
    api
      .me()
      .then((s) => setMotionPref(s.privacy.animate !== false))
      .catch(() => setMotionPref(true));
  }, [api]);
  return animated && on;
}

// Many people's avatars (leaderboards, reaction chips), shared by every screen. Asks made in the
// same tick go out as one request, and nobody is asked for twice while a request is on its way.
const lookupCache = new Map<string, PublicAvatar>();
// People change their status avatar during the day: entries older than this are asked again
// the next time a list shows them.
const LOOKUP_FRESH_MS = 5 * 60_000;
const lookupAt = new Map<string, number>();
const fresh = (id: string) =>
  lookupCache.has(id) && Date.now() - (lookupAt.get(id) ?? 0) < LOOKUP_FRESH_MS;
const noAvatar = (userId: string): PublicAvatar => ({
  userId,
  avatar: null,
  moodExpression: null,
  status: null,
  statusFromPresence: false,
  inLists: false,
});
const lookupSubs = new Set<() => void>();
let lookupVersion = 0;
const lookupQueue = new Set<string>();
const lookupInFlight = new Set<string>();
let lookupTimer: ReturnType<typeof setTimeout> | null = null;

function queueLookup(api: ReturnType<typeof useAvatarApi>, ids: string[]) {
  for (const id of ids) if (!lookupInFlight.has(id)) lookupQueue.add(id);
  if (lookupTimer || !lookupQueue.size) return;
  lookupTimer = setTimeout(() => {
    lookupTimer = null;
    const want = [...lookupQueue];
    lookupQueue.clear();
    want.forEach((id) => lookupInFlight.add(id));
    void (async () => {
      for (let i = 0; i < want.length; i += 100) {
        const part = want.slice(i, i + 100);
        const rows = await api.lookup(part).catch(() => null);
        if (rows) {
          for (const r of rows) lookupCache.set(r.userId, r);
          for (const id of part) lookupAt.set(id, Date.now());
          // Hidden or no avatar: remembered as none, so they are not asked for again.
          for (const id of part)
            if (!rows.some((r) => r.userId === id)) lookupCache.set(id, noAvatar(id));
        }
        part.forEach((id) => lookupInFlight.delete(id));
      }
      lookupVersion++;
      lookupSubs.forEach((f) => f());
    })();
  }, 0);
}

/** Avatars for these people as each one's privacy allows (null = hidden or none). */
export function useAvatarLookup(userIds: string[]) {
  const get = usePublicAvatarLookup(userIds);
  return useCallback((id: string) => get(id)?.avatar ?? null, [get]);
}

/** Like useAvatarLookup, with each person's status and list choice too. */
export function usePublicAvatarLookup(userIds: string[]) {
  const api = useAvatarApi();
  const key = [...new Set(userIds)].sort().join(',');
  useSyncExternalStore(
    (f) => {
      lookupSubs.add(f);
      return () => lookupSubs.delete(f);
    },
    () => lookupVersion,
  );
  useEffect(() => {
    queueLookup(
      api,
      (key ? key.split(',') : []).filter((id) => !fresh(id)),
    );
  }, [api, key]);
  // The version changes the getter, so lists drawn with it update when answers arrive.
  const version = lookupVersion;
  return useCallback(
    (id: string) => (version >= 0 ? (lookupCache.get(id) ?? null) : null),
    [version],
  );
}

/** Gentle looping motion for a whole avatar view (phones can't run the SVG's own CSS). */
function useMotionStyle(kind: AvatarAnimation | undefined) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!kind || kind === 'none') return;
    const ms = {
      idle: 1600,
      wave: 450,
      bounce: 500,
      nod: 300,
      shake: 160,
      jump: 550,
      sway: 700,
      pulse: 400,
    }[kind];
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: ms,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: ms,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [kind, v]);
  if (!kind || kind === 'none') return null;
  const px = (to: number) => v.interpolate({ inputRange: [0, 1], outputRange: [0, to] });
  const deg = (a: number, b: number) =>
    v.interpolate({ inputRange: [0, 1], outputRange: [`${a}deg`, `${b}deg`] });
  switch (kind) {
    case 'idle':
      return { transform: [{ translateY: px(-3) }] };
    case 'bounce':
      return { transform: [{ translateY: px(-10) }] };
    case 'nod':
      return { transform: [{ translateY: px(5) }] };
    case 'shake':
      return {
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] }) }],
      };
    case 'jump':
      return { transform: [{ translateY: px(-18) }] };
    case 'wave':
    case 'sway':
      return { transform: [{ rotate: deg(-4, 4) }] };
    case 'pulse':
      return {
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
      };
  }
}

type ArtProps = { spec: AvatarSpec; size: number; label?: string } & RenderAvatarOptions;

/** The avatar drawn with react-native-svg. Pass a ref to read it back as a PNG. */
export const AvatarArt = memo(
  forwardRef<unknown, ArtProps>(function AvatarArt({ spec, size, label, animate, ...o }, ref) {
    const xml = useMemo(
      () => renderAvatarSvg(spec, o),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [spec, o.expression, o.pose, o.sticker?.id, o.caption, o.nameplate, o.idPrefix],
    );
    const moving = useMotionStyle(animate);
    const art = (
      <SvgXml
        xml={xml}
        width={size}
        height={size}
        // React 19 passes ref as a prop; SvgXml hands it on to the <Svg> it draws.
        {...({ ref } as object)}
        accessibilityLabel={label}
        accessible={!!label}
      />
    );
    return moving ? <Animated.View style={moving}>{art}</Animated.View> : art;
  }),
);

/**
 * Reads a drawn avatar back as a PNG data URL. Native: react-native-svg's toDataURL on the
 * rendered view. Web preview: the browser draws the SVG on a canvas.
 */
export async function avatarPngFrom(
  ref: { toDataURL?: (cb: (b64: string) => void, o?: object) => void } | null,
  spec: AvatarSpec,
  size = 320,
): Promise<string> {
  if (Platform.OS === 'web') {
    const svg = renderAvatarSvg(spec);
    const img = new (globalThis as unknown as { Image: new () => HTMLImageElement }).Image();
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not draw the avatar'));
      img.src = url;
    });
    const canvas = (globalThis as unknown as { document: Document }).document.createElement(
      'canvas',
    );
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d')!.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  }
  if (!ref?.toDataURL) throw new Error('Could not draw the avatar');
  const b64 = await new Promise<string>((res) =>
    ref.toDataURL!(res, { width: size, height: size }),
  );
  return `data:image/png;base64,${b64}`;
}
