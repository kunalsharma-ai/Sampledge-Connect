'use client';
import * as React from 'react';
import { CakeSlice, Plus, Trash2 } from 'lucide-react';
import {
  ACHIEVEMENT_CATEGORIES,
  BIRTHDAY_THEMES,
  CARD_ANIMATIONS,
  CARD_TEMPLATES,
  MILESTONE_RULES,
  type CardTemplateId,
  type CelebrationPolicy,
  type CelebrationState,
  type WishReport,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cardSvg, svgDataUrl, useCelebrationState, useCelebrations } from '@/lib/celebrations';
import { Switch } from '../network/profile';
import { FeatureHelp } from '../feature-help';

const slug = (s: string) =>
  `custom-${
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'x'
  }-${Date.now().toString(36).slice(-4)}`;

function Card({
  title,
  children,
  hint,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h3 className="text-h3 text-text">{title}</h3>
      {hint ? <p className="mt-0.5 text-meta text-text-subtle">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{label}</p>
        {hint ? <p className="text-meta text-text-subtle">{hint}</p> : null}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** Administration → Celebrations: birthday rules, themes, cards, categories, badges, moderation. */
export function CelebrationsAdmin() {
  const { getAccessToken, session } = useAuth();
  const { policy, reload } = useCelebrationState();
  const { toast } = useToast();
  const [d, setD] = React.useState<CelebrationPolicy>(policy);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setD(policy), [policy]);
  const dirty = JSON.stringify(d) !== JSON.stringify(policy);
  const set = (p: Partial<CelebrationPolicy>) => setD((x) => ({ ...x, ...p }));
  const { data: reports, reload: reloadReports } = useCelebrations<{ items: WishReport[] }>(
    '/v1/celebrations/admin/reports',
    ['reports'],
  );
  const [cat, setCat] = React.useState({ name: '', emoji: '🌟', color: '#7c3aed' });
  const [tpl, setTpl] = React.useState({
    name: '',
    title: 'Happy Birthday',
    message: 'Wishing you a wonderful birthday from all of us!',
    base: 'corporate' as CardTemplateId,
    colors: ['#0b3d91', '#1e5bd8', '#ffffff'] as [string, string, string],
    animation: 'sparkles' as (typeof CARD_ANIMATIONS)[number],
  });

  const save = async () => {
    setBusy(true);
    try {
      await apiRequest<CelebrationState>('PUT', '/v1/celebrations/admin/policy', {
        token: await getAccessToken(),
        body: d,
      });
      await reload();
      toast({ title: 'Celebration settings saved', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const resolve = async (id: string, action: 'remove' | 'dismiss') => {
    await apiRequest('POST', `/v1/celebrations/admin/reports/${id}`, {
      token: await getAccessToken(),
      body: { action },
    });
    await reloadReports();
  };
  const toggleIn = <T extends string>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  return (
    <div className="flex flex-col gap-5" data-testid="celebrations-admin">
      <div className="flex items-center gap-2">
        <CakeSlice className="size-5 text-pink-500" />
        <h2 className="text-h3 text-text">Celebrations</h2>
        <FeatureHelp id="celebrations" size="sm" />
        <Button className="ml-auto" disabled={!dirty} loading={busy} onClick={() => void save()}>
          Save changes
        </Button>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Birthdays"
          hint="Reminders go out at the chosen hour in each person’s own time zone, once."
        >
          <Toggle
            label="Birthday celebrations"
            hint="Reminders, the birthday Home, the wishes wall and the greeting studio."
            checked={d.birthdaysEnabled}
            onChange={(v) => set({ birthdaysEnabled: v })}
          />
          <div className="flex items-center gap-3 py-2">
            <p className="flex-1 text-label text-text">Reminder time</p>
            <select
              value={d.notifyHour}
              onChange={(e) => set({ notifyHour: Number(e.target.value) })}
              className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
              ))}
            </select>
          </div>
          <Toggle
            label="Remind the day before"
            checked={d.notifyDayBefore}
            onChange={(v) => set({ notifyDayBefore: v })}
          />
          <Toggle
            label="Push notifications"
            hint="Phones and browsers. In-app notifications are always on."
            checked={d.pushEnabled}
            onChange={(v) => set({ pushEnabled: v })}
          />
          <div className="flex items-center gap-3 py-2">
            <p className="flex-1 text-label text-text">Who is told</p>
            <div className="flex gap-1">
              {(['organization', 'department'] as const).map((v) => (
                <button
                  key={v}
                  aria-pressed={d.workAudience === v}
                  onClick={() => set({ workAudience: v })}
                  className={cn(
                    'rounded-md border px-2.5 py-1 text-meta',
                    d.workAudience === v
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {v === 'organization' ? 'Everyone' : 'Same department'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3 py-2">
            <p className="flex-1 text-label text-text">Celebration lasts</p>
            <div className="flex gap-1">
              {([24, 48, 72] as const).map((v) => (
                <button
                  key={v}
                  aria-pressed={d.celebrationHours === v}
                  onClick={() => set({ celebrationHours: v })}
                  className={cn(
                    'rounded-md border px-2.5 py-1 text-meta',
                    d.celebrationHours === v
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {v === 24 ? 'The day' : `${v / 24} days`}
                </button>
              ))}
            </div>
          </div>
          <Toggle
            label="Birthday Home takeover"
            hint="The birthday person’s Home becomes their celebration for the day."
            checked={d.takeoverEnabled}
            onChange={(v) => set({ takeoverEnabled: v })}
          />
          <Toggle
            label="Birthday wishes wall"
            checked={d.wallEnabled}
            onChange={(v) => set({ wallEnabled: v })}
          />
          <Toggle
            label="Video birthday messages"
            hint="Recorded and sent privately in chat."
            checked={d.videoWishesEnabled}
            onChange={(v) => set({ videoWishesEnabled: v })}
          />
          <label className="mt-2 flex flex-col gap-1 text-label text-text">
            Rewards note (optional)
            <Input
              value={d.rewardsNote ?? ''}
              maxLength={200}
              placeholder="e.g. Take your birthday off: ask HR"
              onChange={(e) => set({ rewardsNote: e.target.value || null })}
            />
            <span className="text-meta text-text-subtle">
              Shown to the birthday person. SampConnect never gives money or paid benefits by
              itself.
            </span>
          </label>
        </Card>

        <Card
          title="Birthday themes"
          hint="Themes the birthday Home can use. None ticked = all of them."
        >
          <div className="grid grid-cols-2 gap-2">
            {BIRTHDAY_THEMES.map((t) => {
              const on = d.themes.length === 0 || d.themes.includes(t.id);
              return (
                <button
                  key={t.id}
                  aria-pressed={on}
                  onClick={() =>
                    set({
                      themes: toggleIn(
                        d.themes.length ? d.themes : BIRTHDAY_THEMES.map((x) => x.id),
                        t.id,
                      ),
                    })
                  }
                  className={cn(
                    'overflow-hidden rounded-lg border text-left',
                    on ? 'border-accent ring-2 ring-accent/30' : 'border-border opacity-60',
                  )}
                >
                  <span
                    className="block h-10"
                    style={{ background: `linear-gradient(135deg, ${t.colors.join(',')})` }}
                  />
                  <span className="block px-2 py-1.5 text-meta text-text">{t.name}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card
          title="Greeting card templates"
          hint="Turn built-in designs on or off, and add your own."
        >
          <div className="grid grid-cols-4 gap-2">
            {CARD_TEMPLATES.map((t) => {
              const on = !d.hiddenTemplates.includes(t.id);
              const svg = cardSvg(
                {
                  templateId: t.id,
                  palette: 0,
                  title: t.defaultTitle,
                  to: null,
                  stickers: [],
                  animation: 'none',
                  photoUrl: null,
                },
                '',
                null,
                d,
              );
              return (
                <button
                  key={t.id}
                  aria-pressed={on}
                  title={t.name}
                  onClick={() => set({ hiddenTemplates: toggleIn(d.hiddenTemplates, t.id) })}
                  className={cn(
                    'rounded-lg border p-1',
                    on ? 'border-accent' : 'border-border opacity-40 grayscale',
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={svgDataUrl(svg)} alt="" className="rounded" />
                  <span className="block truncate text-[11px] text-text">{t.name}</span>
                </button>
              );
            })}
            {d.customTemplates.map((t) => (
              <div key={t.id} className="relative rounded-lg border border-accent p-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={svgDataUrl(
                    cardSvg(
                      {
                        templateId: t.id,
                        palette: 0,
                        title: t.title,
                        to: null,
                        stickers: [],
                        animation: 'none',
                        photoUrl: null,
                      },
                      '',
                      null,
                      d,
                      session!.tenant.name,
                    ),
                  )}
                  alt=""
                  className="rounded"
                />
                <span className="block truncate text-[11px] text-text">{t.name}</span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="absolute right-0 top-0"
                  aria-label={`Remove ${t.name}`}
                  onClick={() =>
                    set({ customTemplates: d.customTemplates.filter((x) => x.id !== t.id) })
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-2 rounded-lg border border-dashed border-border p-3">
            <p className="text-label text-text">Add a template</p>
            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Name (e.g. Team card)"
                value={tpl.name}
                maxLength={40}
                onChange={(e) => setTpl({ ...tpl, name: e.target.value })}
              />
              <Input
                placeholder="Headline"
                value={tpl.title}
                maxLength={60}
                onChange={(e) => setTpl({ ...tpl, title: e.target.value })}
              />
            </div>
            <Input
              placeholder="Message"
              value={tpl.message}
              maxLength={400}
              onChange={(e) => setTpl({ ...tpl, message: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tpl.base}
                onChange={(e) => setTpl({ ...tpl, base: e.target.value as CardTemplateId })}
                className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
              >
                {CARD_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{`Artwork: ${t.name}`}</option>
                ))}
              </select>
              {tpl.colors.map((c, i) => (
                <input
                  key={i}
                  type="color"
                  aria-label={`Colour ${i + 1}`}
                  value={c}
                  onChange={(e) => {
                    const colors = [...tpl.colors] as [string, string, string];
                    colors[i] = e.target.value;
                    setTpl({ ...tpl, colors });
                  }}
                  className="size-9 rounded border border-border"
                />
              ))}
              <Button
                size="sm"
                disabled={
                  !tpl.name.trim() ||
                  !tpl.title.trim() ||
                  !tpl.message.trim() ||
                  d.customTemplates.length >= 20
                }
                onClick={() => {
                  set({ customTemplates: [...d.customTemplates, { ...tpl, id: slug(tpl.name) }] });
                  setTpl({ ...tpl, name: '' });
                }}
              >
                <Plus /> Add
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title="Achievements and badges"
          hint="Categories people pick from, and milestones SampConnect awards on its own."
        >
          <Toggle
            label="Achievements on profiles"
            checked={d.achievementsEnabled}
            onChange={(v) => set({ achievementsEnabled: v })}
          />
          <p className="mt-2 text-label text-text">Categories</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {ACHIEVEMENT_CATEGORIES.map((c) => {
              const on = !d.hiddenCategories.includes(c.id);
              return (
                <button
                  key={c.id}
                  aria-pressed={on}
                  onClick={() => set({ hiddenCategories: toggleIn(d.hiddenCategories, c.id) })}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-meta',
                    on ? 'text-white' : 'border-border text-text-subtle line-through',
                  )}
                  style={on ? { background: c.color, borderColor: c.color } : undefined}
                >
                  {c.emoji} {c.name}
                </button>
              );
            })}
            {d.customCategories.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-meta text-white"
                style={{ background: c.color }}
              >
                {c.emoji} {c.name}
                <button
                  aria-label={`Remove ${c.name}`}
                  onClick={() =>
                    set({ customCategories: d.customCategories.filter((x) => x.id !== c.id) })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Input
              className="w-16"
              value={cat.emoji}
              maxLength={4}
              aria-label="Badge emoji"
              onChange={(e) => setCat({ ...cat, emoji: e.target.value })}
            />
            <Input
              placeholder="New category or badge"
              value={cat.name}
              maxLength={40}
              onChange={(e) => setCat({ ...cat, name: e.target.value })}
            />
            <input
              type="color"
              aria-label="Badge colour"
              value={cat.color}
              onChange={(e) => setCat({ ...cat, color: e.target.value })}
              className="size-9 rounded border border-border"
            />
            <Button
              size="sm"
              disabled={!cat.name.trim() || !cat.emoji.trim()}
              onClick={() => {
                set({ customCategories: [...d.customCategories, { ...cat, id: slug(cat.name) }] });
                setCat({ ...cat, name: '' });
              }}
            >
              <Plus /> Add
            </Button>
          </div>
          <Toggle
            label="Automatic milestones"
            hint="Profile, participation, networking, anniversaries and celebrations."
            checked={d.milestonesEnabled}
            onChange={(v) => set({ milestonesEnabled: v })}
          />
          <div className="grid gap-1 sm:grid-cols-2">
            {MILESTONE_RULES.map((r) => (
              <label
                key={r.id}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2 py-1 text-meta text-text',
                  !d.milestonesEnabled && 'opacity-50',
                )}
              >
                <input
                  type="checkbox"
                  disabled={!d.milestonesEnabled}
                  checked={!d.disabledMilestones.includes(r.id)}
                  onChange={() => set({ disabledMilestones: toggleIn(d.disabledMilestones, r.id) })}
                />
                {r.emoji} {r.title}
              </label>
            ))}
          </div>
        </Card>
      </div>

      <Card
        title="Reported birthday wishes"
        hint="Wishes people reported. Removing one takes it off the wall for everyone."
      >
        {!reports?.items.length ? (
          <p className="text-label font-normal text-text-subtle">Nothing reported.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {reports.items.map((r) => (
              <li key={r.reportId} className="flex items-start gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">
                    {r.wish.authorName}:{' '}
                    <span className="font-normal text-text-muted">
                      {r.wish.text || r.wish.card?.title}
                    </span>
                  </p>
                  <p className="text-meta text-text-subtle">
                    Reported by {r.reporterName} · {r.reason} · {r.status}
                  </p>
                </div>
                {r.status === 'open' ? (
                  <>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void resolve(r.reportId, 'remove')}
                    >
                      Remove
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void resolve(r.reportId, 'dismiss')}
                    >
                      Dismiss
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
