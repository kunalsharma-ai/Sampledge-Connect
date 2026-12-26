'use client';
import * as React from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import { achievementIdOf, worldEventIdOf } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useLinkPreview } from '@/lib/link-previews';
import { EventLinkCard } from '../calendy/link-card';
import { AchievementLinkCard } from '../streaks/link-card';
import { avatarUrl } from './helpers';

/** The card under a message with a link: picture, site, title and description (WhatsApp style). */
export function LinkPreviewCard({ url, own }: { url: string; own: boolean }) {
  // An event of ours is drawn from the calendar, live (docs/global-calendar.md → Sharing).
  const eventId = worldEventIdOf(url, window.location.origin);
  const achievement = url.startsWith(window.location.origin) ? achievementIdOf(url) : null;
  if (achievement) return <AchievementLinkCard postId={achievement} own={own} />;
  return eventId ? <EventLinkCard eventId={eventId} own={own} /> : <SiteCard url={url} own={own} />;
}

function SiteCard({ url, own }: { url: string; own: boolean }) {
  const p = useLinkPreview(url);
  const [imgOk, setImgOk] = React.useState(true);
  if (!p) return null;
  const img = imgOk ? avatarUrl(p.imageUrl) : null;
  const onlyPicture = !p.title && !p.description;
  return (
    <a
      href={p.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      data-testid="link-preview"
      className={cn(
        'group/lp mt-1 flex w-[min(360px,100%)] flex-col overflow-hidden rounded-xl border bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none',
        own ? 'ml-auto border-accent/30' : 'border-border',
      )}
    >
      {img ? (
        <span className="relative block aspect-[1.91/1] w-full overflow-hidden bg-surface-sunken">
          <img
            src={img}
            alt=""
            loading="lazy"
            onError={() => setImgOk(false)}
            className="size-full object-cover transition duration-500 group-hover/lp:scale-[1.03]"
          />
        </span>
      ) : null}
      {onlyPicture ? null : (
        <span className="flex flex-col gap-0.5 border-l-4 border-accent px-3 py-2">
          <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
            <Globe className="size-3" aria-hidden />
            {p.siteName ?? p.domain}
          </span>
          {p.title ? (
            <span className="line-clamp-2 text-label font-semibold text-text">{p.title}</span>
          ) : null}
          {p.description ? (
            <span className="line-clamp-2 text-meta text-text-muted">{p.description}</span>
          ) : null}
          <span className="mt-0.5 flex items-center gap-1 text-meta text-accent">
            {p.domain}
            <ExternalLink className="size-3" aria-hidden />
          </span>
        </span>
      )}
    </a>
  );
}
