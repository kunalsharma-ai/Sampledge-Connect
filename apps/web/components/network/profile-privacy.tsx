'use client';
import * as React from 'react';
import { Copy, Eye, MessageSquareText } from 'lucide-react';
import {
  PRESENCE_AUDIENCES,
  PRESENCE_AUDIENCE_LABEL,
  PROFILE_AUDIENCES,
  FIND_ME_SWITCHES,
  PROFILE_FIELD_LABELS,
  PROFILE_PRIVACY_GROUPS,
  type MyNetworkProfile,
  type NetworkPrivacy,
  type ProfileAudience,
  type ProfileField,
  type ProfilePeopleList,
  type ProfileVisibility,
  type RichProfile,
  type UpdateRichProfile,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Switch,
  cn,
  useToast,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isConnect } from '@/lib/connect-mode';
import { useNet, useNetwork, useNetworkConfig } from '@/lib/network';
import { usePresenceSettings } from '@/lib/presence';
import { useMyProfile } from '@/lib/profile';
import { AudienceSelect } from '../profile/audience-select';
import { DeviceSwitch } from '../profile/device-switch';
import { PeoplePick } from '../profile/people-pick';
import { ProfilePage } from '../profile/profile-page';
import { LiveNowPrivacy } from '../live-now/live-now-privacy';
import { errorText } from './ui';

/**
 * Profile privacy & visibility (docs/network.md → Privacy): who sees each part of you, who may
 * write to you, how people find you, and your profile the way somebody else sees it. Every choice
 * saves at once, on every device; the server applies it everywhere your profile shows up.
 */

export function ProfilePrivacy() {
  const me = useMyProfile();
  const net = useNetwork();
  const { data: mine } = useNet<MyNetworkProfile>('/v1/network/me', ['profile', 'config']);
  const config = useNetworkConfig();
  const presence = usePresenceSettings();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState(false);
  const p = me.data;
  if (!mine || !p) return <StateView state="loading" title="Loading your privacy" />;

  const save = async (key: string, run: () => Promise<unknown>) => {
    setBusy(key);
    try {
      const r = await run();
      toast(
        r === null
          ? { title: 'Saved on this device', description: 'It syncs when you’re back online.' }
          : { title: 'Saved', tone: 'success' },
      );
    } catch (e) {
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const setNet = (key: string, body: Record<string, unknown>) =>
    save(key, () =>
      net.act({
        method: 'PATCH',
        path: '/v1/network/me',
        body,
        label: 'Update privacy',
        scopes: ['profile'],
      }),
    );
  const setPrivacy = (x: Partial<NetworkPrivacy>) => setNet(Object.keys(x)[0]!, { privacy: x });
  const setProfile = (key: string, body: UpdateRichProfile) => save(key, () => me.update(body));
  const options = config?.audiences ?? PROFILE_AUDIENCES;
  const offline = !net.online;
  const parts = config?.parts;
  return (
    <div className="flex flex-col gap-5" data-testid="profile-privacy">
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-label font-semibold text-text">Privacy & visibility</h2>
          <p className="mt-0.5 text-meta text-text-muted">
            You choose who sees each part of you. What you hide stays out of search, suggestions and
            previews too.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          onClick={() => setPreview(true)}
          data-testid="privacy-preview"
        >
          <Eye /> See your profile as others do
        </Button>
      </section>

      {isConnect() ? null : (
        <Box title="Connection requests">
          <Line
            label="Accept connection requests"
            hint="Off: nobody can ask you. Your connections stay."
          >
            <Switch
              checked={mine.privacy.allowRequestsFrom === 'everyone'}
              onChange={(v) => void setPrivacy({ allowRequestsFrom: v ? 'everyone' : 'nobody' })}
              label="Accept connection requests"
            />
          </Line>
          {parts?.requiredMessages ? (
            <Line
              label="Ask for a message"
              hint="People have to write why they want to connect before a request reaches you."
              icon={<MessageSquareText />}
            >
              <Switch
                checked={!!mine.privacy.requireMessage}
                onChange={(v) => void setPrivacy({ requireMessage: v })}
                label="Ask for a message"
              />
            </Line>
          ) : null}
          {parts?.follow ? (
            <Line
              label="Allow followers"
              hint="Followers see what you share with them or everyone."
            >
              <Switch
                checked={!!mine.privacy.allowFollowers}
                onChange={(v) => void setPrivacy({ allowFollowers: v })}
                label="Allow followers"
              />
            </Line>
          ) : null}
        </Box>
      )}

      <Box title="Your whole profile">
        <Line
          label="Who can open it"
          hint="Everybody else sees only your name and what you show below."
        >
          <select
            aria-label="Who can open your profile"
            className={SELECT}
            value={p.visibility.audience}
            disabled={offline || busy === 'visibility'}
            onChange={(e) =>
              void setProfile('visibility', {
                visibility: { audience: e.target.value as ProfileVisibility['audience'] },
              })
            }
          >
            <option value="everyone">Everyone</option>
            <option value="connections">Connections only</option>
            <option value="selected">Selected people</option>
          </select>
        </Line>
        <li className="pb-3">
          <SelectedPeople
            value={p.visibility.selectedUserIds}
            disabled={offline || busy === 'visibility'}
            onChange={(ids) =>
              void setProfile('visibility', { visibility: { selectedUserIds: ids } })
            }
          />
        </li>
        {isConnect() ? null : (
          <Line
            label="Public page"
            hint={
              mine.publicUrl ??
              'Off: only people signed in to SampConnect can open your profile link.'
            }
          >
            {mine.publicUrl ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Copy your profile link"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(mine.publicUrl!)
                    .then(() => toast({ title: 'Link copied', tone: 'success' }))
                }
              >
                <Copy />
              </Button>
            ) : null}
            <Switch
              checked={mine.privacy.profileVisibility === 'public'}
              onChange={(v) => void setPrivacy({ profileVisibility: v ? 'public' : 'network' })}
              label="Public page"
            />
          </Line>
        )}
      </Box>

      {PROFILE_PRIVACY_GROUPS.map((g) => (
        <Box key={g.title} title={g.title}>
          {g.rows.map((r) => {
            if ('net' in r) {
              if (r.net === 'mutualConnections' && parts && !parts.mutual) return null;
              return (
                <Line key={r.net} label={r.label} hint={r.hint}>
                  <AudienceSelect
                    label={r.label}
                    options={options}
                    value={mine.privacy[r.net] ?? 'everyone'}
                    disabled={busy === r.net}
                    onChange={(a: ProfileAudience) => void setPrivacy({ [r.net]: a })}
                  />
                </Line>
              );
            }
            const f = r.profile;
            if (isConnect() && CONTACT.includes(f)) return null;
            const { label, hint } = PROFILE_FIELD_LABELS[f];
            return (
              <Line key={f} label={label} hint={hint}>
                <AudienceSelect
                  label={label}
                  options={options}
                  value={p.privacy[f]}
                  disabled={offline || busy === f}
                  onChange={(a) => void setProfile(f, { privacy: { [f]: a } })}
                />
              </Line>
            );
          })}
        </Box>
      ))}

      {/* In a panel it is a page of its own: Status & presence. */}
      {isConnect() ? null : (
        <Box title="When you are here">
          {(
            [
              ['showOnline', 'Online status', 'The green dot on your photo'],
              ['showLastSeen', 'Last seen', '“Last seen today at 10:45” while you are away'],
              ['showActive', 'Last active', 'Also decides whether you come up in Recently active'],
            ] as const
          ).map(([key, label, hint]) => (
            <Line key={key} label={label} hint={hint}>
              <select
                aria-label={`Who can see: ${label}`}
                className={SELECT}
                value={presence.settings[key]}
                onChange={(e) =>
                  presence.setSettings({
                    ...presence.settings,
                    [key]: e.target.value as (typeof PRESENCE_AUDIENCES)[number],
                  })
                }
              >
                {PRESENCE_AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {PRESENCE_AUDIENCE_LABEL[a]}
                  </option>
                ))}
              </select>
            </Line>
          ))}
        </Box>
      )}

      {!isConnect() && parts?.liveNow ? (
        <Box title="LIVE NOW">
          <LiveNowPrivacy />
        </Box>
      ) : null}

      <Box title="How people find you">
        <HandleLine me={mine} onSave={(handle) => setNet('handle', { handle })} />
        {FIND_ME_SWITCHES.filter((s) => parts?.follow || s.key !== 'privateAccount').map((s) => (
          <Line key={s.key} label={s.label} hint={s.hint}>
            <Switch
              checked={s.on ? mine.privacy[s.key] !== false : !!mine.privacy[s.key]}
              onChange={(v) => void setPrivacy({ [s.key]: v })}
              label={s.label}
            />
          </Line>
        ))}
        {mine.kind === 'work' && mine.home ? (
          <Line
            label="Show where I work"
            hint={`Adds ${mine.home.tenantName} to your profile. Off: nobody sees it here.`}
          >
            <Switch
              checked={!!mine.privacy.showOrganization}
              onChange={(v) => void setPrivacy({ showOrganization: v })}
              label="Show where I work"
            />
          </Line>
        ) : null}
      </Box>
      {preview ? <PreviewDialog onClose={() => setPreview(false)} /> : null}
    </div>
  );
}

/** Never on a profile in a panel. */
const CONTACT: readonly ProfileField[] = ['contact', 'phone', 'websites', 'socials'];

const SELECT =
  'h-9 w-[12.5rem] rounded-full border border-border bg-surface px-3 text-meta text-text hover:border-border-strong focus:border-accent focus:outline-none disabled:opacity-60';

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-border bg-surface px-4 pb-1 pt-3.5 shadow-sm"
    >
      <h3 className="text-meta font-semibold text-text-muted">{title}</h3>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

function Line({
  label,
  hint,
  icon,
  children,
}: {
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="flex items-center gap-1.5 text-label font-normal text-text [&_svg]:size-4 [&_svg]:text-accent">
          {icon}
          {label}
        </p>
        {hint ? <p className="break-words text-[12px] text-text-subtle">{hint}</p> : null}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </li>
  );
}

/** The one list behind every "Selected people" choice: connections you pick. */
function SelectedPeople({
  value,
  disabled,
  onChange,
}: {
  value: string[];
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const { data } = useNet<ProfilePeopleList>('/v1/profiles/me/people?kind=connections', [
    'connections',
  ]);
  return (
    <PeoplePick
      label="Selected people: your own small circle, for anything you set to “Selected people” below"
      placeholder="Add a connection by name"
      people={(data?.items ?? []).map((x) => x.person)}
      value={value}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

function HandleLine({
  me,
  onSave,
}: {
  me: MyNetworkProfile;
  onSave: (h: string) => Promise<void>;
}) {
  const [value, setValue] = React.useState(me.handle);
  React.useEffect(() => setValue(me.handle), [me.handle]);
  return (
    <Line label="Connect ID" hint="Your username. Letters, numbers, dots and underscores.">
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onSave(value.trim());
        }}
      >
        <div className="relative w-[12.5rem]">
          <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-subtle">
            @
          </span>
          <Input
            aria-label="Connect ID"
            className="h-9 rounded-full ps-7"
            value={value}
            onChange={(e) => setValue(e.target.value.toLowerCase())}
          />
        </div>
        {value.trim() && value.trim() !== me.handle ? (
          <Button size="sm" type="submit" className="rounded-full">
            Save
          </Button>
        ) : null}
      </form>
    </Line>
  );
}

const VIEWS = [
  { id: 'public', label: 'Public', hint: 'Anybody who opens your link, also without signing in' },
  { id: 'member', label: 'Public', hint: 'Everybody on SampConnect who does not follow you' },
  { id: 'follower', label: 'Followers', hint: 'People who follow you' },
  { id: 'connection', label: 'Connections', hint: 'People you are connected with' },
  { id: 'selected', label: 'Selected people', hint: 'The connections you picked in your privacy' },
  {
    id: 'private',
    label: 'Only you',
    hint: 'Everything on your profile, also what nobody else sees',
  },
] as const;
type View = (typeof VIEWS)[number]['id'];

/** Your profile the way somebody else sees it, built by the server with their eyes. */
export function PreviewDialog({ onClose }: { onClose: () => void }) {
  const { getAccessToken } = useAuth();
  const me = useMyProfile();
  const [as, setAs] = React.useState<View>('member');
  const [wide, setWide] = React.useState(() => window.innerWidth >= 1024);
  const [data, setData] = React.useState<RichProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (as === 'private') return;
    let live = true;
    setData(null);
    void (async () => {
      try {
        const r = await apiRequest<RichProfile>('GET', `/v1/me/profile/preview?as=${as}`, {
          token: await getAccessToken(),
        });
        if (live) (setData(r), setError(null));
      } catch (e) {
        if (live) setError(errorText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [as, getAccessToken]);
  // Members of a panel are never open to people without an account.
  const views = VIEWS.filter((v) => !isConnect() || !['public', 'follower'].includes(v.id)).map(
    (v) => (v.id === 'member' && !isConnect() ? { ...v, label: 'SampConnect users' } : v),
  );
  const hidden = as === 'private' ? [] : (data?.hidden ?? []);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Your profile as others see it"
        className="flex max-h-[90dvh] w-[min(1120px,calc(100vw-1.5rem))] max-w-none flex-col"
      >
        <div
          role="radiogroup"
          aria-label="Seen by"
          className="-mx-1 flex shrink-0 gap-1 overflow-x-auto rounded-full bg-surface-sunken p-1 scroll-fade-x"
        >
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={as === v.id}
              onClick={() => setAs(v.id)}
              className={cn(
                'h-9 shrink-0 rounded-full px-4 text-meta transition-colors',
                as === v.id
                  ? 'bg-surface font-medium text-text shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="mt-2 hidden shrink-0 md:flex">
          <DeviceSwitch wide={wide} onChange={setWide} />
        </div>
        <p className="mt-2 shrink-0 text-meta text-text-muted">
          {isConnect() && as === 'member'
            ? 'Everybody on SampConnect you are not connected with'
            : views.find((v) => v.id === as)?.hint}
          .
          {hidden.length
            ? ` Hidden from them: ${hidden
                .filter((f) => !isConnect() || !CONTACT.includes(f))
                .map((f) => PROFILE_FIELD_LABELS[f].label.toLowerCase())
                .join(', ')}.`
            : ''}
        </p>
        <div className="-mx-2 mt-2 min-h-0 flex-1 overflow-y-auto px-2" data-testid="preview-as">
          {error && as !== 'private' ? (
            <p className="p-8 text-center text-label font-normal text-text-muted">{error}</p>
          ) : (
            <div className={cn('mx-auto', !wide && 'max-w-[390px]')}>
              <ProfilePage profile={as === 'private' ? me.data : data} compact preview />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
