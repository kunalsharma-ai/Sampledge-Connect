'use client';
import * as React from 'react';
import {
  BadgeCheck,
  Building2,
  ExternalLink,
  Globe,
  Megaphone,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import {
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  isHandlePlatform,
  socialHandle,
  socialHandleNeedsLink,
  type HubBrand,
  type HubBrandLink,
  type SocialPlatformId,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useHubActions, useHubRead } from '@/lib/community-hub';
import { PlatformMark } from '../publishing/platform-ui';
import { selectClass } from '../workspace/work-ui';
import { CoverPicker, Field, type Look } from './hub-channel-form';
import { HubFeed, type HubFrame } from './hub-feed';
import { HubPostCard } from './hub-post-card';
import { CARD, Cover, FollowButton, HubEmpty, count, useRun } from './hub-ui';

/**
 * The company's own page (docs/company-social.md): who it is, where to follow it here and on
 * social media, its important announcements and its latest posts.
 */
export function BrandPage({ frame }: { frame: HubFrame }) {
  const { data: b, error, refresh } = useHubRead<HubBrand>('/brand', ['brand', 'channel', 'list']);
  const [editing, setEditing] = React.useState<'page' | 'links' | null>(null);
  if (!b)
    return (
      <StateView
        state={error ? 'error' : 'loading'}
        title={error ? 'Couldn’t open the company page' : 'Loading'}
        description={error?.message}
        action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
      />
    );
  const channel = frame.home.channels.find((c) => c.channelId === b.channel?.channelId);
  return (
    <div className="space-y-4" data-testid="hub-brand">
      <section className={cn(CARD, 'overflow-hidden')}>
        <Cover channel={b} className="h-36 sm:h-48" />
        <div className="px-4 pb-5 sm:px-6">
          <div className="flex items-end justify-between gap-3">
            <span className="relative -mt-10 flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-[#312E81] shadow ring-4 ring-surface">
              {b.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={toApiUrl(b.logoUrl)} alt="" className="size-full object-contain p-1.5" />
              ) : (
                <Building2 className="size-9" aria-hidden />
              )}
            </span>
            <span className="flex gap-2 pt-3">
              {b.can.edit ? (
                <Button size="sm" variant="outline" onClick={() => setEditing('page')}>
                  <Pencil /> Edit page
                </Button>
              ) : null}
              {channel ? <FollowButton channel={channel} /> : null}
            </span>
          </div>
          <h2 className="mt-3 break-words text-h1 text-text">{b.name}</h2>
          {b.tagline ? <p className="text-body text-text">{b.tagline}</p> : null}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-label font-normal text-text-muted">
            {b.channel ? (
              <button
                type="button"
                className="hover:text-text hover:underline"
                onClick={() => frame.go({ view: 'channel', channelId: b.channel!.channelId })}
              >
                {count(channel?.followers ?? b.channel.followers, 'follower')} in SampConnect ·{' '}
                {b.channel.name}
              </button>
            ) : null}
            {b.website ? (
              <a
                href={b.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-text hover:underline"
              >
                <Globe className="size-4" aria-hidden />
                {b.website.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </a>
            ) : null}
          </p>
          {b.about ? (
            <p className="mt-3 whitespace-pre-wrap break-words text-body text-text">{b.about}</p>
          ) : b.can.edit ? (
            <button
              type="button"
              onClick={() => setEditing('page')}
              className="mt-3 text-label text-accent hover:underline"
            >
              Tell people what the company does
            </button>
          ) : null}
        </div>
      </section>

      {b.links.length || b.can.links ? (
        <section className={cn(CARD, 'p-4 sm:p-5')} data-testid="hub-social-links">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-h3 text-text">Follow us</h3>
            {b.can.links ? (
              <Button size="sm" variant="outline" onClick={() => setEditing('links')}>
                <Pencil /> Edit links
              </Button>
            ) : null}
          </div>
          {b.links.length ? (
            <SocialLinkCards links={b.links} />
          ) : (
            <p className="text-label font-normal text-text-muted">
              Add the company’s Instagram, LinkedIn, YouTube and other accounts, so everyone can
              find and follow them.
            </p>
          )}
        </section>
      ) : null}

      {b.featured.length ? (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-h3 text-text">
            <Megaphone className="size-5 text-accent" aria-hidden /> Important now
          </h3>
          {b.featured.map((p) => (
            <HubPostCard
              key={p.postId}
              post={p}
              readOnly
              handlers={{
                go: frame.go,
                onChange: () => undefined,
                onEdit: () => undefined,
                onRepost: () => undefined,
              }}
            />
          ))}
        </section>
      ) : null}

      {b.channel ? (
        <section className="space-y-3">
          <h3 className="text-h3 text-text">Latest from {b.channel.name}</h3>
          <HubFeed
            frame={frame}
            query={{ view: 'latest', channelId: b.channel.channelId }}
            empty={{ title: 'Nothing yet', text: 'Company news shows here once it is posted.' }}
          />
        </section>
      ) : b.can.edit ? (
        <HubEmpty
          icon={Megaphone}
          title="Choose a channel for company news"
          text="People follow it from this page, and what you publish on social media can show there."
          action={<Button onClick={() => setEditing('page')}>Edit page</Button>}
        />
      ) : null}
      {editing ? (
        <EditBrand
          brand={b}
          frame={frame}
          only={editing === 'links'}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

/** The company's accounts as cards in each platform's colour; a card opens the account. */
function SocialLinkCards({ links }: { links: HubBrandLink[] }) {
  return (
    <ul className="grid gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
      {links.map((l) => {
        const p = SOCIAL_PLATFORM_BY_ID[l.platform];
        const body = (
          <>
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-1"
              style={{ background: p.color }}
            />
            <span className="flex items-start justify-between gap-2">
              <PlatformMark platform={l.platform} size="lg" />
              {l.url ? <ExternalLink className="size-4 text-text-subtle" aria-hidden /> : null}
            </span>
            <span className="mt-3 flex items-center gap-1.5">
              <span className="min-w-0 truncate text-label font-semibold text-text">{l.name}</span>
              {l.connected ? (
                <BadgeCheck
                  className="size-4 shrink-0 text-accent"
                  role="img"
                  aria-label="Confirmed: connected through the platform itself"
                />
              ) : null}
            </span>
            <span className="block truncate text-meta text-text-muted">
              {p.name}
              {l.followers !== null ? ` · ${count(l.followers, 'follower')}` : ''}
            </span>
          </>
        );
        const look =
          'relative block h-full overflow-hidden rounded-2xl border border-border bg-surface p-4';
        return (
          <li key={l.platform + (l.handle ?? l.name)}>
            {l.url ? (
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`${l.name} on ${p.name}, opens in a new tab`}
                className={cn(
                  look,
                  'sc-hub-lift hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                )}
              >
                {body}
              </a>
            ) : (
              <span className={look}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EditBrand({
  brand: b,
  frame,
  only,
  onClose,
}: {
  brand: HubBrand;
  frame: HubFrame;
  /** Just the social media links. */
  only: boolean;
  onClose: () => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const [look, setLook] = React.useState<Look>({ cover: b.cover, coverUrl: b.coverUrl });
  const [tagline, setTagline] = React.useState(b.tagline);
  const [about, setAbout] = React.useState(b.about);
  const [website, setWebsite] = React.useState(b.website);
  const [channelId, setChannelId] = React.useState(b.channel?.channelId ?? '');
  const [handles, setHandles] = React.useState(b.handles);
  const [busy, setBusy] = React.useState(false);
  const open = frame.home.channels.filter((c) => c.visibility === 'open' && !c.archived);
  const wrong = handles.some((h) => h.handle.trim() && !socialHandle(h.platform, h.handle));
  const patch = (i: number, p: Partial<(typeof handles)[number]>) =>
    setHandles(handles.map((h, n) => (n === i ? { ...h, ...p } : h)));
  const save = async () => {
    setBusy(true);
    const site = website.trim();
    const ok = await run(
      act.saveBrand({
        ...(only
          ? {}
          : {
              tagline,
              about,
              website: site && !/^https?:\/\//i.test(site) ? `https://${site}` : site,
              cover: look.cover,
              ...(look.coverImageId !== undefined ? { coverImageId: look.coverImageId } : {}),
              channelId: channelId || null,
            }),
        handles: handles.filter((h) => h.handle.trim()),
      }),
      'Couldn’t save the page',
      'Saved',
    );
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={only ? 'Social media links' : 'Edit company page'}
        description={only ? undefined : 'The name and logo come from Settings → Branding.'}
        className="max-w-xl"
      >
        <div className="mt-4 space-y-4">
          {only ? null : (
            <>
              <div className="space-y-3">
                <Cover channel={look} className="h-24 rounded-xl" />
                <CoverPicker look={look} onLook={setLook} />
              </div>
              <Field label="In one line">
                <Input
                  value={tagline}
                  maxLength={120}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="What the company stands for"
                />
              </Field>
              <Field label="About">
                <Textarea
                  rows={4}
                  value={about}
                  maxLength={2000}
                  onChange={(e) => setAbout(e.target.value)}
                />
              </Field>
              <Field label="Website">
                <Input
                  value={website}
                  maxLength={300}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://"
                />
              </Field>
              <Field
                label="Channel for company news"
                hint="People follow this channel from the page. Only channels everyone can open."
              >
                <select
                  className={cn(selectClass, 'w-full')}
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                >
                  <option value="">None</option>
                  {open.map((c) => (
                    <option key={c.channelId} value={c.channelId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
          <fieldset className="space-y-2">
            <legend className="mb-1 text-label text-text">Social media handles</legend>
            <p className="text-meta text-text-muted">
              Accounts connected under Social media show by themselves. Add the others here, so
              people can find and follow them.
            </p>
            {handles.map((h, i) => {
              const bad = !!h.handle.trim() && !socialHandle(h.platform, h.handle);
              const name = SOCIAL_PLATFORM_BY_ID[h.platform].name;
              return (
                <div key={i}>
                  <div className="flex items-center gap-2">
                    <PlatformMark platform={h.platform} size="sm" />
                    <select
                      aria-label="Platform"
                      className={cn(selectClass, 'w-36 shrink-0')}
                      value={h.platform}
                      onChange={(e) => patch(i, { platform: e.target.value as SocialPlatformId })}
                    >
                      {SOCIAL_PLATFORMS.filter((p) => isHandlePlatform(p.id)).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <Input
                      className="min-w-0 flex-1"
                      aria-label={`${name} handle`}
                      aria-invalid={bad}
                      value={h.handle}
                      placeholder={socialHandleNeedsLink(h.platform) ? 'https://' : '@yourcompany'}
                      onChange={(e) => patch(i, { handle: e.target.value })}
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Remove ${name}`}
                      onClick={() => setHandles(handles.filter((_, n) => n !== i))}
                    >
                      <X />
                    </Button>
                  </div>
                  {bad ? (
                    <p className="mt-1 text-meta text-danger">
                      {socialHandleNeedsLink(h.platform)
                        ? `Paste the full https:// address for ${name}.`
                        : 'Write the name without spaces, or paste the full address.'}
                    </p>
                  ) : null}
                </div>
              );
            })}
            {handles.length < 30 ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const next = SOCIAL_PLATFORMS.find(
                    (p) => isHandlePlatform(p.id) && !handles.some((h) => h.platform === p.id),
                  );
                  setHandles([...handles, { platform: next?.id ?? 'instagram', handle: '' }]);
                }}
              >
                <Plus /> Add a handle
              </Button>
            ) : null}
          </fieldset>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={wrong} onClick={() => void save()}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
