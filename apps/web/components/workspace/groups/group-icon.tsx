'use client';
import * as React from 'react';
import { Camera, Hash, ImageIcon, Lock, Smile, Trash2, Upload, Users } from 'lucide-react';
import {
  GROUP_ICON_COLORS,
  GROUP_ICON_EMOJI_SUGGESTIONS,
  GROUP_PICTURES,
  MAX_GROUP_ICON_BYTES,
  groupIconColor,
  type Conversation,
  type GroupIcon,
  type GroupIconColorId,
  type SetGroupIconRequest,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { SectionIcon } from '../../section/section-identity';
import { CropDialog, type CropShape } from '../profile-card';
import { EmojiPicker } from '../emoji-picker';
import { avatarUrl } from '../helpers';

/** Shown before an upload: an emoji icon is drawn, a photo is a local preview. */
export type IconDraft = SetGroupIconRequest | null;

const ICON_SHAPE: CropShape = {
  viewW: 280,
  viewH: 280,
  outW: 384,
  outH: 384,
  maxBytes: MAX_GROUP_ICON_BYTES,
  round: true,
  title: 'Crop the group icon',
};

/** Paints a group icon (photo, picture or emoji). Falls back to the section tile. */
export function GroupIconView({
  icon,
  kind = 'group',
  size = 32,
  muted,
  className,
}: {
  icon: GroupIcon | IconDraft | undefined;
  kind?: Conversation['kind'];
  size?: number;
  muted?: boolean;
  className?: string;
}) {
  if (icon?.kind === 'emoji') {
    const c = groupIconColor(icon.color);
    return (
      <span
        aria-hidden
        data-testid="group-icon"
        className={cn('inline-flex shrink-0 items-center justify-center rounded-full', className)}
        style={{
          width: size,
          height: size,
          background: `linear-gradient(135deg, ${c.from}, ${c.to})`,
          fontSize: Math.round(size * 0.52),
          lineHeight: 1,
        }}
      >
        {icon.emoji}
      </span>
    );
  }
  if (icon?.kind === 'image') {
    const src = 'url' in icon ? avatarUrl(icon.url) : icon.image;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src ?? undefined}
        alt=""
        data-testid="group-icon"
        className={cn('shrink-0 rounded-full object-cover', className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <SectionIcon
      section={kind === 'group' ? 'communities' : 'channels'}
      icon={kind === 'channel_private' ? Lock : kind === 'group' ? Users : Hash}
      size={size}
      muted={muted}
      className={className}
    />
  );
}

type Tab = 'photo' | 'pictures' | 'emoji';

/**
 * Pick a group icon three ways, like WhatsApp/Messenger/Instagram: your own photo (or any
 * picture file you import), one of SampConnect's pictures, or an emoji on a colour.
 */
export function GroupIconPicker({
  open,
  onOpenChange,
  current,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  current: GroupIcon | IconDraft | undefined;
  /** null removes the icon. */
  onPick: (icon: IconDraft) => void;
}) {
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>('emoji');
  const [cropSrc, setCropSrc] = React.useState<string | null>(null);
  const [emoji, setEmoji] = React.useState<string>(
    current?.kind === 'emoji' ? current.emoji : '🎉',
  );
  const [color, setColor] = React.useState<GroupIconColorId>(
    current?.kind === 'emoji' ? (current.color as GroupIconColorId) : 'emerald',
  );
  const [moreEmoji, setMoreEmoji] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) {
      toast({ title: 'Choose a picture (PNG, JPEG, WebP or GIF)', tone: 'danger' });
      return;
    }
    setCropSrc(URL.createObjectURL(f));
  };

  const tabs: { id: Tab; label: string; icon: typeof Camera }[] = [
    { id: 'photo', label: 'Photo', icon: Camera },
    { id: 'pictures', label: 'Pictures', icon: ImageIcon },
    { id: 'emoji', label: 'Emoji', icon: Smile },
  ];

  return (
    <>
      <Dialog open={open && !cropSrc} onOpenChange={onOpenChange}>
        <DialogContent
          title="Group icon"
          description="Everyone in the group sees it, on every device."
          className="w-[min(560px,calc(100vw-2rem))]"
        >
          <div className="mt-4 flex items-center gap-4">
            <GroupIconView
              icon={tab === 'emoji' ? { kind: 'emoji', emoji, color } : current}
              size={72}
            />
            <div
              role="tablist"
              aria-label="Icon type"
              className="grid flex-1 grid-cols-3 gap-1 rounded-lg border border-border bg-surface-sunken p-1"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'flex h-9 items-center justify-center gap-1.5 rounded-md text-label',
                    tab === t.id
                      ? 'bg-surface-raised text-text shadow-sm'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  <t.icon className="size-3.5" /> {t.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'photo' ? (
            <div className="mt-5 grid gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={pickFile}
                data-testid="group-icon-file"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border-strong text-text-muted transition hover:border-accent hover:text-accent"
              >
                <Upload className="size-6" />
                <span className="text-label">Upload a photo or import any picture</span>
                <span className="text-meta text-text-subtle">
                  PNG, JPEG, WebP or GIF. You can crop and zoom next.
                </span>
              </button>
            </div>
          ) : null}

          {tab === 'pictures' ? (
            <ul className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-8" aria-label="Pictures">
              {GROUP_PICTURES.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    title={p.name}
                    aria-label={p.name}
                    onClick={() => setCropSrc(`/group-pictures/${p.id}.jpg`)}
                    className="block overflow-hidden rounded-full ring-accent transition hover:scale-105 hover:ring-2 focus-visible:ring-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/group-pictures/${p.id}.jpg`}
                      alt=""
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {tab === 'emoji' ? (
            <div className="relative mt-5 grid gap-4">
              <div>
                <p className="mb-2 text-overline uppercase text-text-subtle">Emoji</p>
                <div className="flex flex-wrap gap-1">
                  {GROUP_ICON_EMOJI_SUGGESTIONS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      aria-label={e}
                      aria-pressed={emoji === e}
                      onClick={() => setEmoji(e)}
                      className={cn(
                        'flex size-10 items-center justify-center rounded-lg text-[22px] transition hover:bg-surface-raised',
                        emoji === e && 'bg-accent-soft ring-2 ring-accent',
                      )}
                    >
                      {e}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMoreEmoji(true)}
                    className="flex h-10 items-center gap-1 rounded-lg border border-border px-3 text-label text-text-muted hover:text-text"
                  >
                    <Smile className="size-4" /> All emoji
                  </button>
                </div>
                {moreEmoji ? (
                  <EmojiPicker
                    onPick={(e) => {
                      setEmoji(e);
                      setMoreEmoji(false);
                    }}
                    onClose={() => setMoreEmoji(false)}
                    className="absolute left-0 top-12 z-10"
                  />
                ) : null}
              </div>
              <div>
                <p className="mb-2 text-overline uppercase text-text-subtle">Background</p>
                <div className="flex flex-wrap gap-2">
                  {GROUP_ICON_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Colour ${c.id}`}
                      aria-pressed={color === c.id}
                      onClick={() => setColor(c.id)}
                      className={cn(
                        'size-8 rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110',
                        color === c.id && 'ring-2 ring-accent',
                      )}
                      style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-2">
            {current ? (
              <Button
                variant="ghost"
                onClick={() => {
                  onPick(null);
                  onOpenChange(false);
                }}
              >
                <Trash2 className="size-4" /> Remove icon
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              {tab === 'emoji' ? (
                <Button
                  onClick={() => {
                    onPick({ kind: 'emoji', emoji, color });
                    onOpenChange(false);
                  }}
                >
                  Use this icon
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <CropDialog
        src={cropSrc}
        shape={ICON_SHAPE}
        onClose={() => setCropSrc(null)}
        onDone={(image) => {
          setCropSrc(null);
          onPick({ kind: 'image', image });
          onOpenChange(false);
        }}
      />
    </>
  );
}
