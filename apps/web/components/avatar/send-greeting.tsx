'use client';
import * as React from 'react';
import { Download, Send, Share2 } from 'lucide-react';
import {
  MAX_STICKER_WORDS,
  avatarStickerText,
  sentSticker,
  stickerAnimation,
  type AvatarSpec,
  type AvatarStickerInfo,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, Dialog, DialogContent, Field, Input, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { AvatarImage, avatarPng, downloadFile, useAvatarMotion } from '@/lib/avatar';
import { useConversations, useEngine } from '@/lib/engine';
import { ConversationPicker, NEW_CHAT } from '../workspace/forward';

/**
 * One greeting with your avatar: your own words if you like, then into chats and groups, to
 * another app, or saved as a picture.
 */
export function SendGreetingDialog({
  spec,
  sticker,
  canSend,
  directChat,
  onClose,
}: {
  spec: AvatarSpec;
  sticker: AvatarStickerInfo;
  /** False when the workspace switched avatar stickers off: saving still works. */
  canSend: boolean;
  directChat: (userId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const t = useT();
  const { engine, state, directory } = useEngine();
  const all = useConversations();
  const conversations = React.useMemo(() => all ?? [], [all]);
  const me = useAuth().session!.user.userId;
  const { toast } = useToast();
  const motion = useAvatarMotion();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  // Colleagues and connections you have no chat with yet.
  const people = React.useMemo(() => {
    const known = new Set(conversations.filter((c) => c.kind === 'dm').flatMap((c) => c.memberIds));
    return [...directory.values()]
      .filter((p) => p.userId !== me && p.status === 'active' && !known.has(p.userId))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [conversations, directory, me]);
  const words = text.trim() || undefined;
  const shown = sentSticker({ sticker: sticker.id as never, words }) ?? sticker;

  const send = async () => {
    setBusy(true);
    try {
      for (const id of picked) {
        const chat = id.startsWith(NEW_CHAT) ? await directChat(id.slice(NEW_CHAT.length)) : id;
        if (!chat) throw new Error(t('Couldn’t open a chat with one of them.'));
        // Sent there: trying again after a failure must not send it twice.
        setPicked((p) => p.filter((x) => x !== id));
        await engine.compose(chat, avatarStickerText(sticker.id, words), {
          mentions: [],
          avatarSticker: { sticker: sticker.id as never, look: spec, ...(words ? { words } : {}) },
        });
      }
      toast({
        title:
          picked.length === 1
            ? t('Greeting sent')
            : t('Greeting sent to {count} chats', { count: picked.length }),
        description: state.online ? undefined : t('It goes when you are back online.'),
        tone: 'success',
      });
      onClose();
    } catch (e) {
      toast({
        title: t('Couldn’t send the greeting'),
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const save = async (share: boolean) => {
    const png = await avatarPng(spec, 768, { sticker: shown });
    const type = png.slice(5, png.indexOf(';'));
    const name = `avatar-${sticker.id}.${type.split('/')[1]}`;
    if (share) {
      const file = new File([await (await fetch(png)).blob()], name, { type });
      if (navigator.canShare?.({ files: [file] })) {
        // Closing the share sheet is not a failure.
        await navigator.share({ files: [file] }).catch(() => {});
        return;
      }
    }
    downloadFile(name, png);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('Send a greeting')}
        description={t('Your avatar says it for you, in any chat or group.')}
        data-testid="avatar-greeting"
      >
        <form
          className="flex min-h-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked.length && canSend) void send();
          }}
        >
          <div className="flex justify-center rounded-2xl bg-surface-raised p-2">
            <AvatarImage
              spec={spec}
              sticker={shown}
              animate={motion ? stickerAnimation(sticker.id) : 'none'}
              idPrefix="greet"
              size={208}
              alt={shown.caption}
            />
          </div>
          <Field label={t('Your own words (optional)')} htmlFor="greeting-words">
            <Input
              id="greeting-words"
              value={text}
              maxLength={MAX_STICKER_WORDS}
              placeholder={sticker.caption}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          {canSend ? (
            <ConversationPicker
              {...{ conversations, me, directory, picked, people }}
              onChange={setPicked}
              className="max-h-44"
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => void save(false)}>
              <Download aria-hidden /> {t('Save picture')}
            </Button>
            {typeof navigator !== 'undefined' && 'canShare' in navigator ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => void save(true)}>
                <Share2 aria-hidden /> {t('Other apps')}
              </Button>
            ) : null}
            {canSend ? (
              <Button type="submit" size="sm" disabled={!picked.length} loading={busy}>
                <Send aria-hidden /> {t('Send')}
              </Button>
            ) : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
