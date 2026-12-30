'use client';
import * as React from 'react';
import { Save, Sprout } from 'lucide-react';
import type { JourneyLimits, JourneyPolicy, JourneyPolicyView } from '@sampledge/contracts';
import { Button, Input, StateView, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from './api';

const LIMITS: { id: keyof JourneyLimits; label: string }[] = [
  { id: 'habits', label: 'Habits at a time' },
  { id: 'goals', label: 'Goals at a time' },
  { id: 'boards', label: 'Vision boards' },
  { id: 'challenges', label: 'Challenges at a time' },
  { id: 'people', label: 'People in a challenge or group' },
  { id: 'storageMb', label: 'Pictures and files (MB)' },
];

/**
 * Console → Features → My Journey (docs/my-journey.md → Console): the limits. Which plan has which
 * part is in the plans themselves. What people write there is never shown here.
 */
export function JourneyTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<JourneyPolicyView | null>(null);
  const [draft, setDraft] = React.useState<JourneyPolicy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const call = React.useCallback(
    async (method: 'GET' | 'PUT', body?: JourneyPolicy) => {
      const v = await apiRequest<JourneyPolicyView>(method, '/v1/platform/journey', {
        token: await getAccessToken(),
        body,
      });
      setView(v);
      setDraft(v.policy);
    },
    [getAccessToken],
  );
  React.useEffect(() => {
    call('GET').catch((e) => setError(errorText(e)));
  }, [call]);
  if (error)
    return <StateView state="error" title="Couldn’t load My Journey" description={error} />;
  if (!view || !draft) return <StateView state="loading" />;
  const number = (
    value: number,
    onChange: (n: number) => void,
    label: string,
    min: number,
    max: number,
  ) => (
    <Input
      type="number"
      min={min}
      max={max}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value)))))}
      className="w-28"
    />
  );
  const { use } = view;
  return (
    <div className="flex flex-col gap-5" data-testid="journey-console">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {(
          [
            [use.people, 'people use it'],
            [use.activeWeek, 'active this week'],
            [use.habits, 'habits'],
            [use.goals, 'goals'],
            [use.challenges, 'challenges'],
          ] as const
        ).map(([n, t]) => (
          <div
            key={t}
            className="flex flex-col-reverse rounded-2xl border border-border bg-surface p-4"
          >
            <dt className="text-meta text-text-muted">{t}</dt>
            <dd className="font-display text-h2 font-extrabold tabular-nums text-text">
              {n.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <Sprout className="size-5 text-accent" />
          <h2 className="flex-1 text-title font-semibold text-text">Limits</h2>
          <Button
            size="sm"
            disabled={busy || !online || JSON.stringify(draft) === JSON.stringify(view.policy)}
            data-testid="save-journey-policy"
            onClick={async () => {
              setBusy(true);
              try {
                await call('PUT', draft);
                toast({ title: 'Saved', tone: 'success' });
              } catch (e) {
                toast({ title: errorText(e), tone: 'danger' });
              }
              setBusy(false);
            }}
          >
            <Save /> Save
          </Button>
        </div>
        <p className="mt-1 text-meta text-text-muted">
          “My Journey Plus” in a plan gives the higher limits. Switch parts of My Journey on or off
          per plan or organization with the other My Journey features. Nobody loses anything when a
          limit goes down: they just can’t add more.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full max-w-2xl text-label font-normal text-text">
            <thead>
              <tr className="text-text-muted">
                <th className="py-2 text-start font-normal">For each person</th>
                <th className="py-2 text-start font-normal">Standard</th>
                <th className="py-2 text-start font-normal">Plus</th>
              </tr>
            </thead>
            <tbody>
              {LIMITS.map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="py-2 pe-3">{l.label}</td>
                  {(['standard', 'plus'] as const).map((k) => (
                    <td key={k} className="py-2 pe-3">
                      {number(
                        draft[k][l.id],
                        (n) => setDraft({ ...draft, [k]: { ...draft[k], [l.id]: n } }),
                        `${l.label}, ${k}`,
                        1,
                        l.id === 'people' ? 100 : l.id === 'storageMb' ? 100_000 : 10_000,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-label text-text">
          Streak protections a month
          <span className="text-meta font-normal text-text-muted">
            A person uses them by hand; protected days always say so.
          </span>
          {number(
            draft.protection,
            (protection) => setDraft({ ...draft, protection }),
            'Streak protections a month',
            0,
            31,
          )}
        </label>
        <label className="flex flex-col gap-1 text-label text-text">
          SampConnect SampCoins for a complete day
          <span className="text-meta font-normal text-text-muted">
            Once a day, when everything planned is done. 0 gives none.
          </span>
          {number(
            draft.dayPoints,
            (dayPoints) => setDraft({ ...draft, dayPoints }),
            'SampCoins for a complete day',
            0,
            50,
          )}
        </label>
      </div>
      <p className="text-meta text-text-muted">
        Only totals are counted here. Habits, goals, journals and files of people are private and
        can’t be opened from the Console or by a workspace.
      </p>
    </div>
  );
}
