'use client';
import * as React from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import {
  AvatarSpecSchema,
  avatar3dFrom2d,
  sameAvatar,
  withBody3d,
  type AvatarShot,
  type AvatarSpec,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, useTheme, useToast } from '@sampledge/ui';
import { forgetAvatarPictures } from '@/lib/auth';
import { avatarPng } from '@/lib/avatar';
import { Actions3d, useDraft } from './avatar-studio';
import { Create3d, Editor3d } from './studio-3d';

/** A drawn avatar opens as its 3D version; nothing changes until it is saved. */
const in3d = (s: AvatarSpec | null) => (s && !s.body3d ? withBody3d(s, avatar3dFrom2d(s)) : s);

type Say = (m: object) => void;
/** What the app tells the page (JSON in a window message, `to` first). */
type Order =
  | { to: 'shoot'; id: string; shot: AvatarShot }
  | { to: 'open'; spec: AvatarSpec | null; looks: number; moving: boolean; tab?: string }
  | { to: 'saved'; what: string; looks: number }
  | { to: 'failed'; message: string };

/**
 * What the phone app shows for 3D avatars. Out of sight it draws pictures (`shoot`); with
 * `?studio=1` it is the 3D studio. The page has no account: the app hands it an avatar, and
 * saving goes back to the app, which makes the request.
 */
export function AvatarView() {
  const { appearance, setAppearance } = useTheme();
  const [studio, setStudio] = React.useState<{ say: Say; able: boolean } | null>(null);
  const heard = React.useRef<(m: Order) => void>(() => {});

  React.useEffect(() => {
    const app = (window as { ReactNativeWebView?: { postMessage(s: string): void } })
      .ReactNativeWebView;
    // Only inside the app: in a browser this page does nothing and changes nobody's theme.
    if (!app) return;
    const say: Say = (m) => app.postMessage(JSON.stringify(m));
    const q = new URLSearchParams(window.location.search);
    const mode = q.get('mode');
    if (mode === 'dark' || mode === 'light') setAppearance({ ...appearance, mode });
    const on = (e: MessageEvent) => {
      // The app's own words arrive from this window; in the browser preview from the one around it.
      if (
        (e.source !== window && e.source !== window.parent) ||
        typeof e.data !== 'string' ||
        !e.data.startsWith('{"to"')
      )
        return;
      const m = JSON.parse(e.data) as Order;
      if (m.to !== 'shoot') return heard.current(m);
      void import('@/lib/avatar3d/snapshot')
        .then(({ shoot }) => shoot(m.shot))
        .then(
          (figure) => say({ id: m.id, figure }),
          (err) => say({ id: m.id, error: String((err as Error)?.message ?? err) }),
        );
    };
    window.addEventListener('message', on);
    void import('@/lib/avatar3d/snapshot').then(async ({ can3d }) => {
      if (q.get('studio') === '1') return setStudio({ say, able: can3d() });
      // Whose phone it is comes after the #: another person's kept pictures are dropped.
      const who = window.location.hash;
      if (localStorage.getItem('sampledge.avatar3d') !== who) {
        await forgetAvatarPictures();
        localStorage.setItem('sampledge.avatar3d', who);
      }
      say({ ready: true, able: can3d() });
    });
    return () => window.removeEventListener('message', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!studio) return null;
  return <PhoneStudio {...studio} heard={heard} />;
}

function PhoneStudio({
  say,
  able: ableNow,
  heard,
}: {
  say: Say;
  able: boolean;
  heard: React.RefObject<(m: Order) => void>;
}) {
  const t = useT();
  const { toast } = useToast();
  const d = useDraft();
  const [able, setAble] = React.useState(ableNow);
  const [open, setOpen] = React.useState<{ looks: number; moving: boolean; drawn: boolean } | null>(
    null,
  );
  const [saved, setSaved] = React.useState<AvatarSpec | null>(null);
  const [tab, setTab] = React.useState('people');
  const [busy, setBusy] = React.useState<string | null>(null);

  heard.current = (m) => {
    if (m.to === 'open') {
      const spec = m.spec ? AvatarSpecSchema.parse(m.spec) : null;
      const drawn = !!spec && !spec.body3d;
      setSaved(spec);
      d.reset(in3d(spec));
      if (m.tab) setTab(m.tab);
      setOpen({ looks: m.looks, moving: m.moving, drawn });
    } else if (m.to === 'saved') {
      if (busy === 'save') setSaved(d.draft);
      setBusy(null);
      setOpen((o) => o && { ...o, looks: m.looks, drawn: false });
      toast({ title: m.what, tone: 'success' });
    } else if (m.to === 'failed') {
      setBusy(null);
      toast({ title: t('That didn’t work'), description: m.message, tone: 'danger' });
    }
  };
  React.useEffect(() => say({ ready: true, able }), [say, able]);

  const s = d.draft;
  const dirty = !!s && (!saved || !sameAvatar(s, saved));
  // The app asks before throwing changes away.
  React.useEffect(() => say({ dirty }), [say, dirty]);
  if (!open) return null;

  const save = async () => {
    if (!s) return;
    setBusy('save');
    // The picture goes along for people whose profile photo is their avatar.
    say({ save: s, photo: await avatarPng(s, 512).catch(() => null) });
  };
  return (
    <main className="flex min-h-dvh flex-col gap-4 bg-bg px-4 pb-8 pt-2 text-text sm:px-6">
      {!able ? (
        <div className="m-auto flex max-w-sm flex-col items-center gap-4 text-center">
          <p>
            {t(
              'This device can’t show 3D, so you see the drawn version of your avatar here. Your 3D avatar is safe and shows on other devices.',
            )}
          </p>
          <Button variant="secondary" onClick={() => say({ leave: true })}>
            <ArrowLeft aria-hidden /> {t('Back')}
          </Button>
        </div>
      ) : !s ? (
        <Create3d onPick={d.set} />
      ) : (
        <>
          {open.drawn ? (
            <p
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-small"
            >
              <Sparkles className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              <span>
                <span className="font-semibold">{t('Meet your avatar in 3D.')}</span>{' '}
                {t(
                  'We kept your skin, hair, clothes and glasses. Save to use it everywhere, or go back to keep the drawn one.',
                )}
              </span>
            </p>
          ) : null}
          <Editor3d
            spec={s}
            onChange={d.set}
            tab={tab}
            setTab={setTab}
            moving={open.moving}
            onFail={() => setAble(false)}
            actions={
              <Actions3d
                d={d}
                dirty={dirty}
                busy={busy}
                onSave={() => void save()}
                onDiscard={() => d.reset(in3d(saved))}
                looks={open.looks}
                onSaveLook={(name) => say({ look: { name, spec: s } })}
              />
            }
          />
        </>
      )}
    </main>
  );
}
