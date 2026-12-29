'use client';
import * as React from 'react';
import { ChevronDown, Clipboard, Download, UserCheck, Send, X } from 'lucide-react';
import {
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORM_BY_ID,
  adaptSocialPost,
  mergeSocialVariant,
  socialFitTable,
  socialFormatsOf,
  socialFullText,
  type SocialCheckInput,
  type SocialFit,
  type SocialFitRow,
  type SocialMediaMeta,
  type SocialReviewer,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { useSocialApi } from '@/lib/social-publishing';
import { PlatformMark } from './platform-ui';

const FIT: Record<SocialFit, { title: string; hint: string }> = {
  direct: {
    title: 'SampConnect publishes it',
    hint: 'Once an account of that platform is connected',
  },
  assisted: {
    title: 'You finish it in the app',
    hint: 'These platforms don’t let apps publish. Take the prepared post with you.',
  },
  no: { title: 'Not this kind of post', hint: 'The platform doesn’t take it' },
};

/** Which platforms take this post, before publishing, and a way to post by hand where none can. */
export function FitTable({
  input,
}: {
  input: Omit<SocialCheckInput, 'media'> & {
    media: (SocialMediaMeta & { preview?: string | null })[];
  };
}) {
  const [open, setOpen] = React.useState(false);
  const { toast } = useToast();
  const rows = React.useMemo(() => socialFitTable(input), [input]);
  const of = (fit: SocialFit) => rows.filter((r) => r.fit === fit);
  const copy = async (r: SocialFitRow) => {
    const { variant } = adaptSocialPost(r.platform, input);
    try {
      await navigator.clipboard.writeText(
        socialFullText(mergeSocialVariant(input, variant), r.platform),
      );
      toast({
        title: `Copied for ${SOCIAL_PLATFORM_BY_ID[r.platform].name}`,
        description: 'Paste it in the platform’s own app or website.',
        tone: 'success',
      });
    } catch {
      toast({
        title: 'Couldn’t copy',
        description: 'Your browser blocked the clipboard.',
        tone: 'danger',
      });
    }
  };
  const files = input.media.filter((m) => m.preview);
  return (
    <section
      className="rounded-2xl border border-border bg-surface shadow-sm"
      data-testid="social-fit"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-label font-semibold text-text">Where this post fits</span>
          <span className="block text-meta text-text-muted">
            {of('direct').length} platforms can publish it, {of('assisted').length} by hand,{' '}
            {of('no').length} don’t take {SOCIAL_FORMAT_INFO[input.format].label.toLowerCase()}
          </span>
        </span>
        <ChevronDown
          className={cn('size-4 text-text-subtle transition', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-border p-4 sm:p-5">
          {(['direct', 'assisted', 'no'] as const).map((fit) => {
            const list = of(fit);
            return list.length ? (
              <div key={fit}>
                <h4 className="flex items-center gap-2 text-label text-text">
                  {fit === 'direct' ? (
                    <Send className="size-4 text-success" aria-hidden />
                  ) : fit === 'assisted' ? (
                    <UserCheck className="size-4 text-warning" aria-hidden />
                  ) : (
                    <X className="size-4 text-text-subtle" aria-hidden />
                  )}
                  {FIT[fit].title}
                </h4>
                <p className="mb-1 text-meta text-text-subtle">{FIT[fit].hint}</p>
                <ul className="divide-y divide-border">
                  {list.map((r) => (
                    <li key={r.platform} className="flex items-start gap-3 py-2">
                      <PlatformMark platform={r.platform} size="sm" className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-label text-text">
                          {SOCIAL_PLATFORM_BY_ID[r.platform].name}
                          {r.as ? (
                            <span className="font-normal text-text-muted"> · as {r.as}</span>
                          ) : null}
                        </span>
                        <span className="block text-meta text-text-muted">
                          {fit === 'no'
                            ? `Takes: ${socialFormatsOf(r.platform).join(', ')}`
                            : r.issues.length
                              ? r.issues.map((i) => i.message).join(' ')
                              : 'Fits as it is'}
                        </span>
                      </span>
                      {fit === 'no' ? null : (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Copy the words for ${SOCIAL_PLATFORM_BY_ID[r.platform].name}`}
                          disabled={!input.caption.trim()}
                          onClick={() => void copy(r)}
                        >
                          <Clipboard /> <span className="max-sm:sr-only">Copy</span>
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null;
          })}
          {files.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-meta text-text-muted">To post by hand:</span>
              {files.map((m, i) => (
                <Button key={m.attachmentId} size="sm" variant="secondary" asChild>
                  <a href={m.preview!} download={m.fileName ?? `media-${i + 1}`}>
                    <Download /> File{files.length > 1 ? ` ${i + 1}` : ''}
                  </a>
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Personal posts: people who read it before it goes out. */
export function ReviewerPicker({
  picked,
  onChange,
  max,
}: {
  picked: SocialReviewer[];
  onChange: (l: SocialReviewer[]) => void;
  max: number;
}) {
  const api = useSocialApi();
  const [q, setQ] = React.useState('');
  const [found, setFound] = React.useState<SocialReviewer[]>([]);
  const words = q.trim();
  React.useEffect(() => {
    if (!words) return setFound([]);
    let on = true;
    const t = setTimeout(
      () =>
        void api.reviewers(words).then(
          (r) => on && setFound(r.items),
          () => on && setFound([]),
        ),
      250,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [api, words]);
  const list = found.filter((p) => !picked.some((x) => x.userId === p.userId)).slice(0, 6);
  return (
    <div className="space-y-2">
      {picked.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <li
              key={p.userId}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-1 pl-3 pr-1 text-label text-text"
            >
              {p.name}
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => onChange(picked.filter((x) => x.userId !== p.userId))}
                className="rounded-full p-1 hover:bg-surface"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {picked.length < max ? (
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Ask somebody to approve it"
          placeholder="Find a colleague or connection"
        />
      ) : null}
      {list.length ? (
        <ul className="rounded-xl border border-border">
          {list.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                onClick={() => {
                  onChange([...picked, p]);
                  setQ('');
                }}
                className="w-full rounded-xl px-3 py-2 text-left text-label text-text hover:bg-surface-raised"
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
