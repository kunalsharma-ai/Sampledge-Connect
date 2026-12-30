'use client';
import * as React from 'react';
import {
  AvatarSpecSchema,
  avatar3dFrom2d,
  featureUsable,
  sameAvatar,
  withBody3d,
  type AvatarSpec,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Dialog, DialogContent, StateView, useToast } from '@sampledge/ui';
import { useMyEntitlements } from '@/components/plans/usage';
import { useAuth } from '@/lib/auth';
import { useAvatarApi, useAvatarStudio } from '@/lib/avatar';
import { Actions3d, useDraft } from './avatar-studio';
import { Create3d, Editor3d } from './studio-3d';

/** What was being made here, kept on this device until it is saved. */
interface Kept {
  spec: AvatarSpec;
  /** The saved avatar it started from: a newer one from elsewhere wins. */
  from: string;
}
const read = (key: string): Kept | null => {
  try {
    const k = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept | null;
    const spec = AvatarSpecSchema.safeParse(k?.spec);
    return k && spec.success ? { from: String(k.from), spec: spec.data } : null;
  } catch {
    return null;
  }
};

/**
 * The 3D Avatar Studio in the same window as the photo, cover and 2D studios
 * (docs/avatar-cover-studio.md). The full screen under the menu has the same editor.
 */
export default function Studio3dDialog({
  onClose,
  onNo3d,
  base,
}: {
  /** Somebody's avatar, or one from a file, to start from. */
  base?: AvatarSpec;
  onClose: () => void;
  /** This device cannot draw it: the full screen has the drawn avatar instead. */
  onNo3d: () => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const { session } = useAuth();
  const { data, error, setData } = useAvatarStudio();
  const studioOn = featureUsable(useMyEntitlements({ skipUsage: true }), 'avatar.studio');
  const api = useAvatarApi();
  const d = useDraft();
  const [tab, setTab] = React.useState('people');
  const [busy, setBusy] = React.useState<string | null>(null);
  const key = `sampconnect.avatar3d.${session?.user.userId ?? ''}`;
  const fail = React.useRef(onNo3d);
  fail.current = onNo3d;
  React.useEffect(() => {
    import('@/lib/avatar3d/snapshot').then(
      (m) => void (m.can3d() || fail.current()),
      () => fail.current(),
    );
  }, []);

  const saved = data?.avatar ?? null;
  const from = JSON.stringify(saved);
  const ready = !!data;
  // Opens with what is saved, or with what was left unfinished here.
  const { reset } = d;
  const based = React.useRef(false);
  React.useEffect(() => {
    // Just saved here: the draft and its undo steps stay.
    if (!ready || (d.draft && saved && sameAvatar(d.draft, saved))) return;
    const kept = read(key);
    // Undo leads back to your own.
    if (base && !based.current) {
      based.current = true;
      reset(saved?.body3d ? saved : base);
      if (saved?.body3d) d.set(withBody3d(saved, base.body3d!));
    } else if (kept?.from === from) reset(kept.spec);
    else reset(saved && !saved.body3d ? withBody3d(saved, avatar3dFrom2d(saved)) : saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, from, key]);
  const s = d.draft;
  const dirty = !!s && (!saved || !sameAvatar(s, saved));
  // Closing by mistake loses nothing, not even the last change.
  const keep = React.useRef(() => {});
  keep.current = () => {
    if (!ready || !s) return;
    try {
      if (dirty) localStorage.setItem(key, JSON.stringify({ spec: s, from }));
      else localStorage.removeItem(key);
    } catch {
      /* storage is full or blocked: saving to the account still works */
    }
  };
  React.useEffect(() => {
    const w = setTimeout(() => keep.current(), 250);
    return () => clearTimeout(w);
  }, [ready, s, dirty, from, key]);
  React.useEffect(() => {
    const now = () => keep.current();
    window.addEventListener('pagehide', now);
    return () => {
      window.removeEventListener('pagehide', now);
      now();
    };
  }, []);

  const run = async (label: string, done: string, f: () => ReturnType<typeof api.me>) => {
    setBusy(label);
    try {
      const next = await f();
      setData(next);
      toast({ title: done, tone: 'success' });
      return next;
    } catch (e) {
      toast({ title: t('That didn’t work'), description: (e as Error).message, tone: 'danger' });
      return null;
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    if (!s) return;
    const next = await run('save', t('Avatar saved'), () => api.save(s));
    // People whose photo is their avatar asked for it to follow (Privacy).
    if (next?.usedAsPhoto && next.privacy.syncPhoto)
      await run('save', t('Your profile picture is updated too'), () => api.useAsPhoto(s));
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('3D Avatar Studio')}
        titleClassName="shrink-0 px-4 pt-3.5 pe-14 font-display text-h3 font-extrabold md:px-6 md:pt-5 md:text-h2"
        className="flex h-[100dvh] max-h-[100dvh] w-screen flex-col overflow-hidden rounded-none p-0 md:h-[min(880px,calc(100dvh-2rem))] md:w-[min(1240px,calc(100vw-2rem))] md:rounded-3xl"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
        data-testid="avatar3d-studio"
      >
        <div className="min-h-0 flex-1 overflow-y-auto bg-bg px-4 pb-4 sm:px-6 lg:pt-4">
          {!studioOn ? (
            <p
              role="status"
              className="mb-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-small text-text"
            >
              {' '}
              {/* prettier-ignore */}
              {t(
                'This studio is switched off here, so your avatar can’t be saved. Photos can still be downloaded.',
              )}{' '}
              {/* prettier-ignore */}
            </p>
          ) : null}
          {error && !data ? (
            <StateView state="error" title={t('Your avatar didn’t load')} description={error} />
          ) : !data ? (
            <div className="h-96 animate-pulse rounded-3xl bg-surface-raised" aria-busy="true" />
          ) : !s ? (
            <Create3d onPick={d.set} />
          ) : s.body3d ? (
            <Editor3d
              inWindow
              spec={s}
              onChange={d.set}
              tab={tab}
              setTab={setTab}
              moving={data.privacy.animate !== false}
              onFail={onNo3d}
              actions={
                <Actions3d
                  d={d}
                  dirty={dirty}
                  busy={busy}
                  onSave={() => void save()}
                  onDiscard={() =>
                    d.reset(
                      saved && !saved.body3d ? withBody3d(saved, avatar3dFrom2d(saved)) : saved,
                    )
                  }
                  looks={data.looks.length}
                  onSaveLook={(name) =>
                    void run('look', t('Look saved'), () => api.addLook(name, s))
                  }
                />
              }
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
