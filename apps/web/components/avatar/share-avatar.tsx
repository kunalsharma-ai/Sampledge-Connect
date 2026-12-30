'use client';
import * as React from 'react';
import { Download, Send } from 'lucide-react';
import {
  AVATAR_NAME_MAX,
  NOTIFICATION_TONES,
  type AvatarParts,
  type MyShownAvatar,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, Input, Switch, useToast } from '@sampledge/ui';
import { isNetworkSession, useAuth } from '@/lib/auth';
import { useConversations, useEngine } from '@/lib/engine';
import { playUiSound } from '@/lib/notification-sounds';
import {
  fileName,
  saveBlob,
  saveFile,
  shownPicture,
  useShownAvatarApi,
  type PictureType,
  type ShowChoices,
} from '@/lib/shown-avatars';
import { ShareSheet } from '../games/share-sheet';
import { Chip } from '../look/parts';
import { ConversationPicker, NEW_CHAT } from '../workspace/forward';
import { ShownPicture, SoundButton } from './shown-avatar';

/** An avatar from one of the studios, or one that is on show already. */
export type ShareTarget = { parts: AvatarParts; name: string; item?: MyShownAvatar };
type Tab = 'show' | 'send' | 'keep';
const TABS: [Tab, string][] = [
  ['show', 'Show it'],
  ['send', 'Send it'],
  ['keep', 'Save a picture'],
];
const KINDS: [PictureType, string][] = [
  ['png', 'PNG'],
  ['jpeg', 'JPG'],
  ['webp', 'WebP'],
];

/**
 * One window for everything that happens to a finished avatar: who may see it, sending it, and
 * keeping it as a picture or a file (docs/avatar-cover-studio.md → Showing your avatars).
 */
export function ShareAvatarDialog({
  target,
  directChat,
  onClose,
}: {
  target: ShareTarget;
  directChat?: (userId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const { parts } = target;
  const { session } = useAuth();
  const network = isNetworkSession(session);
  const api = useShownAvatarApi();
  const { toast } = useToast();
  const [item, setItem] = React.useState<MyShownAvatar | null>(target.item ?? null);
  const [tab, setTab] = React.useState<Tab>('show');
  const [busy, setBusy] = React.useState(false);
  const [c, setC] = React.useState<ShowChoices>(() => ({
    name: target.name,
    showcase: item?.showcase ?? true,
    gallery: item?.gallery ?? false,
    credit: item?.credit ?? true,
    remix: item?.remix ?? false,
    sound: item?.sound ?? null,
    link: !!item?.url,
  }));
  const name = c.name.trim();
  const removed = !!item?.removed;
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ title: 'That did not work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const save = async (over: Partial<ShowChoices> = {}) => {
    const next = { ...c, name, ...over };
    const got = item ? await api.change(item.id, next) : await api.show(parts, next);
    setC(next);
    setItem(got);
    return got;
  };
  const by = c.credit ? (session?.user.displayName.split(' ')[0] ?? null) : null;

  const row = (
    key: 'showcase' | 'gallery' | 'link' | 'credit' | 'remix',
    label: string,
    hint: string,
  ) => (
    <li className="flex items-center gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-label font-semibold text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
      <Switch
        label={label}
        checked={c[key]}
        disabled={removed && key !== 'credit' && key !== 'remix'}
        onChange={(on) => setC({ ...c, [key]: on })}
        data-testid={`share-${key}`}
      />
    </li>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Share your avatar"
        titleClassName="font-display text-h3 font-extrabold"
        className="w-[min(860px,calc(100vw-1.5rem))]"
        data-testid="share-avatar"
      >
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)] md:gap-6">
          <div className="relative mx-auto w-36 self-start overflow-hidden rounded-3xl border border-border bg-surface md:w-full">
            <ShownPicture parts={parts} />
            {c.sound ? (
              <SoundButton sound={c.sound} className="absolute end-2 top-2 md:end-3 md:top-3" />
            ) : null}
            <span className="block px-3 py-2 text-center md:px-4 md:py-3">
              <span className="block truncate font-display text-label font-extrabold text-text md:text-h3">
                {name || 'Name it'}
              </span>
              {by ? (
                <span className="block truncate text-meta text-text-muted">by {by}</span>
              ) : null}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <Field label="Name" htmlFor="share-name">
              <Input
                id="share-name"
                value={c.name}
                maxLength={AVATAR_NAME_MAX}
                placeholder="Such as My weekend avatar"
                onChange={(e) => setC({ ...c, name: e.target.value })}
                data-testid="share-name"
              />
            </Field>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="What to do">
              {TABS.map(([id, label]) => (
                <Chip
                  key={id}
                  on={tab === id}
                  onClick={() => setTab(id)}
                  data-testid={`share-tab-${id}`}
                >
                  {label}
                </Chip>
              ))}
            </div>
            {removed && tab !== 'keep' ? (
              <p role="status" className="rounded-xl bg-warning/10 px-3 py-2 text-label text-text">
                Our team removed this avatar after a report. Only you can see it.
              </p>
            ) : null}
            {tab === 'show' ? (
              <>
                <ul className="divide-y divide-border">
                  {row('showcase', 'On my profile', 'For people who may see your avatar')}
                  {network
                    ? row('gallery', 'In the gallery', 'Every member can find and like it')
                    : null}
                  {row('link', 'Anyone with the link', 'A page with only this avatar on it')}
                  {row('credit', 'My name under it', 'Your first name on the public page')}
                  {row('remix', 'Others can use it', 'They can start their own avatar from it')}
                </ul>
                <div>
                  <p className="mb-1.5 text-label font-semibold text-text">Greeting sound</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Greeting sound">
                    <Chip on={!c.sound} onClick={() => setC({ ...c, sound: null })}>
                      None
                    </Chip>
                    {NOTIFICATION_TONES.map((x) => (
                      <Chip
                        key={x.id}
                        on={c.sound === x.id}
                        title={x.description}
                        onClick={() => {
                          playUiSound(x.id, 70);
                          setC({ ...c, sound: x.id });
                        }}
                        data-testid={`share-sound-${x.id}`}
                      >
                        {x.name}
                      </Chip>
                    ))}
                  </div>
                  <p className="mt-1.5 text-meta text-text-muted">
                    It plays only when somebody taps the speaker. Your own notification sounds are
                    in Settings.
                  </p>
                </div>
                <Button
                  disabled={!name}
                  loading={busy}
                  onClick={() =>
                    void run(async () => {
                      await save();
                      toast({ title: `“${name}” is saved`, tone: 'success' });
                      onClose();
                    })
                  }
                  data-testid="share-save"
                >
                  Save
                </Button>
              </>
            ) : tab === 'send' ? (
              item?.url ? (
                <SendIt
                  url={item.url}
                  name={item.name}
                  directChat={directChat}
                  onSent={onClose}
                  onError={(e) =>
                    toast({ title: 'Not sent', description: e.message, tone: 'danger' })
                  }
                />
              ) : (
                <div className="flex flex-col items-start gap-3">
                  <p className="text-label font-normal text-text-muted">
                    You send a link to a page with only this avatar on it. You can close the link at
                    any time under “Show it”.
                  </p>
                  <Button
                    disabled={!name || removed}
                    loading={busy}
                    onClick={() => void run(() => save({ link: true }))}
                    data-testid="share-make-link"
                  >
                    Make the link
                  </Button>
                </div>
              )
            ) : (
              <Keep
                busy={busy}
                run={(f) => void run(f)}
                parts={parts}
                name={name || 'My avatar'}
                by={by}
              />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SendIt({
  url,
  name,
  directChat,
  onSent,
  onError,
}: {
  url: string;
  name: string;
  directChat?: (userId: string) => Promise<string | null>;
  onSent: () => void;
  onError: (e: Error) => void;
}) {
  const { engine, directory } = useEngine();
  const all = useConversations();
  const conversations = React.useMemo(() => all ?? [], [all]);
  const me = useAuth().session!.user.userId;
  const { toast } = useToast();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  // Colleagues and connections you have no chat with yet.
  const people = React.useMemo(() => {
    const known = new Set(conversations.filter((c) => c.kind === 'dm').flatMap((c) => c.memberIds));
    return [...directory.values()]
      .filter((p) => p.userId !== me && p.status === 'active' && !known.has(p.userId))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [conversations, directory, me]);
  const send = async () => {
    setBusy(true);
    try {
      for (const id of picked) {
        const chat = id.startsWith(NEW_CHAT) ? await directChat?.(id.slice(NEW_CHAT.length)) : id;
        if (!chat) throw new Error('Couldn’t open a chat with one of them.');
        // Sent there: trying again after a failure must not send it twice.
        setPicked((p) => p.filter((x) => x !== id));
        await engine.compose(chat, `Look at my avatar “${name}”: ${url}`, { mentions: [] });
      }
      toast({ title: 'Avatar sent', tone: 'success' });
      onSent();
    } catch (e) {
      onError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ConversationPicker
        {...{ conversations, me, directory, picked, people }}
        onChange={setPicked}
        className="max-h-44"
      />
      <Button
        className="self-end"
        disabled={!picked.length}
        loading={busy}
        onClick={() => void send()}
        data-testid="share-send"
      >
        <Send aria-hidden /> Send
      </Button>
      <p
        className="truncate rounded-xl bg-surface-raised px-3 py-2 text-meta text-text-muted"
        data-testid="share-url"
      >
        {url}
      </p>
      <ShareSheet url={url} title={name} text={`Look at my avatar “${name}”`} />
    </div>
  );
}

function Keep({
  parts,
  name,
  by,
  busy,
  run,
}: {
  parts: AvatarParts;
  name: string;
  by: string | null;
  busy: boolean;
  run: (f: () => Promise<unknown>) => void;
}) {
  const [type, setType] = React.useState<PictureType>('png');
  const [style, setStyle] = React.useState<'card' | 'plain' | 'clear'>('card');
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of picture">
        <Chip on={style === 'card'} onClick={() => setStyle('card')}>
          Card with the name
        </Chip>
        <Chip on={style === 'plain'} onClick={() => setStyle('plain')}>
          Only the avatar
        </Chip>
        <Chip on={style === 'clear'} onClick={() => setStyle('clear')} data-testid="keep-clear">
          No background
        </Chip>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="File type">
        {KINDS.map(([id, label]) => (
          <Chip key={id} on={type === id} onClick={() => setType(id)} data-testid={`keep-${id}`}>
            {label}
          </Chip>
        ))}
      </div>
      {type === 'jpeg' && style === 'clear' ? (
        <p className="text-meta text-text-muted">
          JPG can’t be see-through, so it gets a white background. PNG and WebP can.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          loading={busy}
          onClick={() =>
            run(async () =>
              saveBlob(
                `${fileName(name)}.${type === 'jpeg' ? 'jpg' : type}`,
                await shownPicture(parts, {
                  type,
                  clear: style === 'clear',
                  card: style === 'card' ? { name, by } : undefined,
                }),
              ),
            )
          }
          data-testid="keep-picture"
        >
          <Download aria-hidden /> Download the picture
        </Button>
        <Button variant="secondary" onClick={() => saveFile(name, parts)} data-testid="keep-file">
          <Download aria-hidden /> Avatar file
        </Button>
      </div>
      <p className="text-meta text-text-muted">
        An avatar file can be opened again in the gallery, under Mine, and changed there.
      </p>
    </div>
  );
}
