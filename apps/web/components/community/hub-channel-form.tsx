'use client';
import * as React from 'react';
import { ArrowLeft, Check, ImagePlus, Smile, Trash2 } from 'lucide-react';
import {
  HUB_ABOUT_MAX,
  HUB_CHANNEL_CATEGORIES,
  HUB_CHANNEL_TYPE_INFO,
  HUB_COVERS,
  HUB_NAME_MAX,
  HUB_POST_WHO,
  HUB_TAGS_MAX,
  HUB_TYPE_VISIBILITY,
  HUB_WHO,
  HUB_WHO_LABEL,
  hubDefaultRules,
  uuidv7,
  type GroupIcon,
  type HubChannelCategory,
  type HubChannelPage,
  type HubChannelRules,
  type HubChannelType,
  type HubCoverId,
  type HubHome,
  type HubVisibility,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Switch, Textarea, cn } from '@sampledge/ui';
import { useHubActions } from '@/lib/community-hub';
import { useEngine } from '@/lib/engine';
import { errorText } from '../network/ui';
import { ConfirmDialog } from '../games/confirm-dialog';
import { GroupIconPicker, type IconDraft } from '../workspace/groups/group-icon';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { ChannelIcon, Cover, TYPE_ICON, TypeBadge, useRun } from './hub-ui';

export const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <label className="block">
    <span className="mb-1 block text-label text-text">{label}</span>
    {children}
    {hint ? <span className="mt-1 block text-meta text-text-subtle">{hint}</span> : null}
  </label>
);

export interface Look {
  cover: HubCoverId;
  /** `undefined` keeps the picture it has. */
  coverImageId?: string | null;
  coverUrl: string | null;
}

/** A gradient, or an own picture. */
export function CoverPicker({
  look,
  onLook,
  colorsOnly,
}: {
  look: Look;
  onLook: (l: Look) => void;
  colorsOnly?: boolean;
}) {
  const act = useHubActions();
  const run = useRun();
  const [busy, setBusy] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const local = React.useRef<string | null>(null);
  React.useEffect(() => () => void (local.current && URL.revokeObjectURL(local.current)), []);
  const upload = async (file: File) => {
    setBusy(true);
    await run(
      act
        .upload(file, () => undefined, new AbortController().signal)
        .then((id) => {
          if (local.current) URL.revokeObjectURL(local.current);
          local.current = URL.createObjectURL(file);
          onLook({ ...look, coverImageId: id, coverUrl: local.current });
        }),
      'Couldn’t add the picture',
    );
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cover">
      {HUB_COVERS.map((c) => (
        <button
          key={c.id}
          type="button"
          title={c.label}
          aria-label={`${c.label} cover`}
          aria-pressed={look.cover === c.id && !look.coverUrl}
          onClick={() => onLook({ cover: c.id, coverImageId: null, coverUrl: null })}
          className={cn(
            'flex size-9 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-surface',
            look.cover === c.id && !look.coverUrl && 'ring-2 ring-accent',
          )}
          style={{ background: `linear-gradient(135deg, ${c.from}, ${c.via} 55%, ${c.to})` }}
        >
          {look.cover === c.id && !look.coverUrl ? <Check className="size-4" /> : null}
        </button>
      ))}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void upload(f);
        }}
      />
      {colorsOnly ? null : (
        <Button size="sm" variant="outline" loading={busy} onClick={() => input.current?.click()}>
          <ImagePlus /> Own picture
        </Button>
      )}
      {look.coverUrl ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onLook({ ...look, coverImageId: null, coverUrl: null })}
        >
          <Trash2 /> Remove picture
        </Button>
      ) : null}
    </div>
  );
}

/** The colours or a picture behind the channel's name, its icon on top. */
function LookEditor({
  name,
  type,
  icon,
  look,
  onIcon,
  onLook,
}: {
  name: string;
  type: HubChannelType;
  icon: GroupIcon | IconDraft;
  look: Look;
  onIcon: (i: IconDraft) => void;
  onLook: (l: Look) => void;
}) {
  const [picking, setPicking] = React.useState(false);
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-border">
        <Cover channel={look} className="h-28" />
        <div className="flex items-end gap-3 px-4 pb-3">
          <button
            type="button"
            onClick={() => setPicking(true)}
            aria-label="Choose an icon"
            className="group relative -mt-7 rounded-[20px] ring-4 ring-surface"
          >
            <ChannelIcon
              channel={{ name: name || 'New', type, icon, cover: look.cover }}
              size={64}
            />
            <span className="absolute -bottom-1 -right-1 rounded-full border border-border bg-surface p-1 text-text-muted group-hover:text-text">
              <Smile className="size-3.5" />
            </span>
          </button>
          <span className="min-w-0 pt-2">
            <span className="block truncate text-h3 text-text">{name || 'Channel name'}</span>
            <TypeBadge type={type} />
          </span>
        </div>
      </div>
      <CoverPicker look={look} onLook={onLook} />
      <GroupIconPicker open={picking} onOpenChange={setPicking} current={icon} onPick={onIcon} />
    </div>
  );
}

interface Details {
  name: string;
  about: string;
  category: HubChannelCategory;
  tags: string;
  departmentId: string | null;
  rules: HubChannelRules;
}
const tagList = (s: string) =>
  s
    .split(/[,\s]+/)
    .map((t) => t.replace(/^#+/, '').slice(0, 30))
    .filter(Boolean)
    .slice(0, HUB_TAGS_MAX);

function DetailFields({
  d,
  set,
  type,
  departments,
}: {
  d: Details;
  set: (p: Partial<Details>) => void;
  type: HubChannelType;
  departments: HubHome['departments'];
}) {
  return (
    <>
      <Field label="Name" hint="Each name is used once. Letters, numbers, spaces, - _ .">
        <Input
          value={d.name}
          maxLength={HUB_NAME_MAX}
          placeholder={HUB_CHANNEL_TYPE_INFO[type].examples.split(', ')[0]}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Field>
      <Field label="About" hint="Shown on the channel’s page and in its chat.">
        <Textarea
          rows={3}
          value={d.about}
          maxLength={HUB_ABOUT_MAX}
          placeholder="What is this channel for?"
          onChange={(e) => set({ about: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          <select
            className={selectClass}
            value={d.category}
            onChange={(e) => set({ category: e.target.value as HubChannelCategory })}
          >
            {HUB_CHANNEL_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tags" hint="Separate them with a comma.">
          <Input
            value={d.tags}
            placeholder="survey, field work"
            onChange={(e) => set({ tags: e.target.value })}
          />
        </Field>
        {type === 'department' ? (
          <Field
            label="Department"
            hint={departments.length ? undefined : 'Teams are made in Settings, under Users.'}
          >
            <select
              className={selectClass}
              value={d.departmentId ?? ''}
              onChange={(e) => set({ departmentId: e.target.value || null })}
            >
              <option value="">None</option>
              {departments.map((x) => (
                <option key={x.departmentId} value={x.departmentId}>
                  {x.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
    </>
  );
}

function RuleFields({ rules, set }: { rules: HubChannelRules; set: (r: HubChannelRules) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Who can post">
        <select
          className={selectClass}
          value={rules.post}
          onChange={(e) => set({ ...rules, post: e.target.value as HubChannelRules['post'] })}
        >
          {HUB_POST_WHO.map((w) => (
            <option key={w} value={w}>
              {HUB_WHO_LABEL[w]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Who can comment">
        <select
          className={selectClass}
          value={rules.comment}
          onChange={(e) => set({ ...rules, comment: e.target.value as HubChannelRules['comment'] })}
        >
          {HUB_WHO.map((w) => (
            <option key={w} value={w}>
              {HUB_WHO_LABEL[w]}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

const ACCESS: Record<HubVisibility, { label: string; hint: string }> = {
  open: { label: 'Open', hint: 'Everyone at work can find, read and follow it.' },
  invite: { label: 'By invitation', hint: 'Only the people you add can see it.' },
};
const STEPS = ['Kind', 'Details', 'Look', 'People and rules'];

/** + in the hub: a new channel in four short steps. */
export function CreateChannel({
  home,
  onClose,
  onDone,
}: {
  home: HubHome;
  onClose: () => void;
  onDone: (id: string) => void;
}) {
  const act = useHubActions();
  const { directory } = useEngine();
  const clientId = React.useRef(uuidv7());
  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState<HubChannelType | null>(null);
  const [visibility, setVisibility] = React.useState<HubVisibility>('open');
  const [d, setD] = React.useState<Details>({
    name: '',
    about: '',
    category: 'other',
    tags: '',
    departmentId: null,
    rules: hubDefaultRules('community'),
  });
  const [icon, setIcon] = React.useState<IconDraft>(null);
  const [look, setLook] = React.useState<Look>({ cover: 'indigo', coverUrl: null });
  const [people, setPeople] = React.useState<string[]>([]);
  const [team, setTeam] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const next = async () => {
    setProblem(null);
    if (!type) return setProblem('Choose a kind of channel.');
    if (step === 1) {
      const name = d.name.trim();
      if (!name) return setProblem('Give the channel a name.');
      if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(name))
        return setProblem('Use letters, numbers, spaces, - _ and . in the name.');
      if (home.channels.some((c) => c.name.toLowerCase() === name.toLowerCase()))
        return setProblem('There is already a channel with that name.');
    }
    if (step < 3) return setStep(step + 1);
    setBusy(true);
    try {
      const made = await act.createChannel({
        clientId: clientId.current,
        type,
        visibility,
        name: d.name.trim(),
        about: d.about.trim(),
        category: d.category,
        tags: tagList(d.tags),
        cover: look.cover,
        coverImageId: look.coverImageId ?? null,
        departmentId: type === 'department' ? d.departmentId : null,
        ...(icon ? { icon } : {}),
        rules: d.rules,
        memberIds: people,
        includeTeam: type === 'department' && !!d.departmentId && team,
      });
      onDone(made.channelId);
    } catch (e) {
      setProblem(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title="Create a channel"
        description={`Step ${step + 1} of 4: ${STEPS[step]}`}
        className="w-[min(720px,calc(100vw-1rem))]"
        onInteractOutside={(e) => type && e.preventDefault()}
        data-testid="hub-create"
      >
        <div className="mb-5 flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors',
                i <= step ? 'bg-accent' : 'bg-surface-raised',
              )}
            />
          ))}
        </div>
        <div key={step} className="sc-hub-in min-h-[300px] space-y-4">
          {step === 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {home.create.types.map((t) => {
                const Icon = TYPE_ICON[t];
                const i = HUB_CHANNEL_TYPE_INFO[t];
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={type === t}
                    onClick={() => {
                      setType(t);
                      setVisibility(HUB_TYPE_VISIBILITY[t][0]!);
                      setD((x) => ({ ...x, rules: hubDefaultRules(t) }));
                      setProblem(null);
                      setStep(1);
                    }}
                    className={cn(
                      'sc-hub-lift flex gap-3 rounded-2xl border bg-surface p-4 text-left hover:border-accent hover:shadow-md',
                      type === t ? 'border-accent ring-1 ring-accent' : 'border-border',
                    )}
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-label font-semibold text-text">{i.label}</span>
                      <span className="block text-meta text-text-muted">{i.hint}</span>
                      <span className="mt-1 block text-meta text-text-subtle">{i.examples}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : step === 1 ? (
            <DetailFields
              d={d}
              set={(p) => setD((x) => ({ ...x, ...p }))}
              type={type!}
              departments={home.departments}
            />
          ) : step === 2 ? (
            <LookEditor
              name={d.name}
              type={type!}
              icon={icon}
              look={look}
              onIcon={setIcon}
              onLook={setLook}
            />
          ) : (
            <>
              {HUB_TYPE_VISIBILITY[type!].length > 1 ? (
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="mb-1 text-label text-text">Who can see it</legend>
                  {HUB_TYPE_VISIBILITY[type!].map((v) => (
                    <label
                      key={v}
                      className={cn(
                        'flex cursor-pointer gap-2.5 rounded-xl border p-3',
                        visibility === v ? 'border-accent bg-accent-soft' : 'border-border',
                      )}
                    >
                      <input
                        type="radio"
                        name="hub-access"
                        checked={visibility === v}
                        onChange={() => setVisibility(v)}
                      />
                      <span>
                        <span className="block text-label text-text">{ACCESS[v].label}</span>
                        <span className="block text-meta text-text-muted">{ACCESS[v].hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="rounded-xl bg-surface-raised px-3 py-2 text-label font-normal text-text-muted">
                  {ACCESS[visibility].hint}
                </p>
              )}
              <RuleFields rules={d.rules} set={(rules) => setD((x) => ({ ...x, rules }))} />
              {type === 'department' && d.departmentId ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-label text-text">
                  Add everyone in this department
                  <Switch
                    checked={team}
                    onChange={setTeam}
                    label="Add everyone in this department"
                  />
                </div>
              ) : null}
              <div>
                <p className="mb-1 text-label text-text">
                  Add people{people.length ? ` (${people.length})` : ''}
                </p>
                <PeoplePicker
                  candidates={[...directory.keys()].filter((id) => id !== home.me.userId)}
                  picked={people}
                  onChange={setPeople}
                  directory={directory}
                  label="People in this channel"
                />
              </div>
            </>
          )}
        </div>
        {problem ? (
          <p role="alert" className="mt-4 text-label font-normal text-danger">
            {problem}
          </p>
        ) : null}
        <div className="mt-6 flex justify-between gap-2">
          {step ? (
            <Button variant="ghost" disabled={busy} onClick={() => setStep(step - 1)}>
              <ArrowLeft /> Back
            </Button>
          ) : (
            <span />
          )}
          {step || type ? (
            <Button loading={busy} onClick={() => void next()}>
              {step === 3 ? 'Create channel' : 'Next'}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The gear on a channel's page. */
export function ChannelSettings({
  channel,
  home,
  onClose,
  onChange,
}: {
  channel: HubChannelPage;
  home: HubHome;
  onClose: () => void;
  onChange: (c: HubChannelPage) => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const id = channel.channelId;
  const [type, setType] = React.useState(channel.type);
  const [d, setD] = React.useState<Details>({
    name: channel.name,
    about: channel.about,
    category: channel.category,
    tags: channel.tags.join(', '),
    departmentId: channel.departmentId,
    rules: channel.rules,
  });
  const [look, setLook] = React.useState<Look>({
    cover: channel.cover,
    coverUrl: channel.coverUrl,
  });
  const [icon, setIcon] = React.useState<{ to: IconDraft } | null>(null);
  const [featured, setFeatured] = React.useState(channel.featured);
  const [busy, setBusy] = React.useState(false);
  const [archive, setArchive] = React.useState(false);
  // Only kinds that match who can read it now, and that this person may use.
  const types = (Object.keys(HUB_TYPE_VISIBILITY) as HubChannelType[]).filter(
    (t) =>
      HUB_TYPE_VISIBILITY[t].includes(channel.visibility) &&
      (t !== 'company' || home.manager || t === channel.type),
  );
  const save = async () => {
    setBusy(true);
    const ok = await run(
      (async () => {
        if (d.name.trim() !== channel.name) await act.renameChat(id, d.name.trim());
        if (icon) await act.setIcon(id, icon.to);
        onChange(
          await act.updateChannel(id, {
            type,
            about: d.about.trim(),
            category: d.category,
            tags: tagList(d.tags),
            departmentId: type === 'department' ? d.departmentId : null,
            rules: d.rules,
            cover: look.cover,
            ...(look.coverImageId !== undefined ? { coverImageId: look.coverImageId } : {}),
            ...(channel.can.feature && featured !== channel.featured ? { featured } : {}),
          }),
        );
      })(),
      'Couldn’t save the channel',
      'Channel saved',
    );
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title="Channel settings"
        className="w-[min(720px,calc(100vw-1rem))]"
        data-testid="hub-channel-settings"
      >
        <div className="space-y-5">
          <LookEditor
            name={d.name}
            type={type}
            icon={icon ? icon.to : channel.icon}
            look={look}
            onIcon={(to) => setIcon({ to })}
            onLook={setLook}
          />
          {types.length > 1 ? (
            <Field label="Kind">
              <select
                className={selectClass}
                value={type}
                onChange={(e) => setType(e.target.value as HubChannelType)}
              >
                {types.map((t) => (
                  <option key={t} value={t}>
                    {HUB_CHANNEL_TYPE_INFO[t].label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <DetailFields
            d={d}
            set={(p) => setD((x) => ({ ...x, ...p }))}
            type={type}
            departments={home.departments}
          />
          <RuleFields rules={d.rules} set={(rules) => setD((x) => ({ ...x, rules }))} />
          {channel.can.feature && channel.visibility === 'open' ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
              <span>
                <span className="block text-label text-text">Put forward in Discover</span>
                <span className="block text-meta text-text-muted">Shown first to everyone.</span>
              </span>
              <Switch checked={featured} onChange={setFeatured} label="Put forward in Discover" />
            </div>
          ) : null}
        </div>
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          <Button variant="ghost" className="text-danger" onClick={() => setArchive(true)}>
            {channel.archived ? 'Bring back the channel' : 'Archive the channel'}
          </Button>
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!d.name.trim()} onClick={() => void save()}>
              Save
            </Button>
          </span>
        </div>
        <ConfirmDialog
          open={archive}
          title={channel.archived ? 'Bring this channel back?' : 'Archive this channel?'}
          description={
            channel.archived
              ? 'People can post and write in it again.'
              : 'Nobody can post or write in it any more. Everything in it stays, and you can bring it back.'
          }
          confirm={channel.archived ? 'Bring back' : 'Archive'}
          onClose={() => setArchive(false)}
          onConfirm={async () => {
            const ok = await run(
              act.archive(id, !channel.archived),
              'Couldn’t change that',
              channel.archived ? 'The channel is back' : 'Archived',
            );
            setArchive(false);
            if (ok) onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
