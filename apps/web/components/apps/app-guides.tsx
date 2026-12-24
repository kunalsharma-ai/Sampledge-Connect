'use client';
import * as React from 'react';
import { ChevronDown, FileDown, Plug } from 'lucide-react';
import {
  APP_DETAIL_FROM_LABELS,
  APP_GUIDES,
  APP_GUIDE_SUPPORT_LABELS,
  SEEDED_APPLICATIONS,
  type AppGuide,
  type ApplicationsAdmin,
} from '@sampledge/contracts';
import { Badge, Button, cn, useToast } from '@sampledge/ui';
import { useAppsApi } from '@/lib/apps';
import { AppLogo } from './app-logo';
import { SUPPORT_TONE } from './app-wizard';

/**
 * Settings → My Applications → Details needed: what each app asks for, where to get it, and what
 * its team still has to build. The same facts drive "Add application" and the PDF checklist.
 */
export function AppGuides({
  data,
  onSetUp,
}: {
  data: ApplicationsAdmin;
  onSetUp: (appId: string | null) => void;
}) {
  const [open, setOpen] = React.useState<string>('sampforce');
  return (
    <div className="grid gap-3" data-testid="app-guides">
      {APP_GUIDES.map((g) => (
        <GuideCard
          key={g.key}
          g={g}
          open={open === g.key}
          onToggle={() => setOpen(open === g.key ? '' : g.key)}
          onSetUp={() =>
            onSetUp(data.apps.find((a) => (a.seedKey ?? a.identifier) === g.key)?.id ?? null)
          }
        />
      ))}
    </div>
  );
}

function GuideCard({
  g,
  open,
  onToggle,
  onSetUp,
}: {
  g: AppGuide;
  open: boolean;
  onToggle: () => void;
  onSetUp: () => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await api.checklist(g.key);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const h = 'mb-2 font-display text-h3 text-text';
  return (
    <section className="rounded-2xl border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-4 text-left"
        >
          <AppLogo
            name={g.name}
            logo={SEEDED_APPLICATIONS.find((s) => s.seedKey === g.key)?.logo ?? null}
            size={44}
          />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-h3 text-text">{g.name}</span>
            <Badge tone={SUPPORT_TONE[g.support]}>{APP_GUIDE_SUPPORT_LABELS[g.support]}</Badge>
          </span>
          <ChevronDown
            className={cn('size-5 shrink-0 text-text-subtle transition', open && 'rotate-180')}
            aria-hidden
          />
        </button>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" loading={busy} onClick={() => void download()}>
            <FileDown /> Checklist (PDF)
          </Button>
          <Button size="sm" onClick={onSetUp}>
            <Plug /> Set up
          </Button>
        </div>
      </div>
      {open ? (
        <div className="grid gap-5 border-t border-border p-4">
          <p className="text-label font-normal text-text-muted">{g.summary}</p>
          <div>
            <h3 className={h}>Details needed</h3>
            <ul className="grid gap-2 md:grid-cols-2">
              {g.details.map((d) => (
                <li key={d.detail} className="rounded-xl bg-surface-raised p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-label text-text">{d.detail}</span>
                    <Badge tone={d.from === 'app_team' ? 'warning' : 'neutral'}>
                      {APP_DETAIL_FROM_LABELS[d.from]}
                    </Badge>
                    {!d.required ? (
                      <span className="text-meta text-text-subtle">Optional</span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-meta text-text-muted">{d.purpose}</p>
                  <p className="text-meta text-text-subtle">{d.where}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h3 className={h}>Steps</h3>
              <ol className="grid list-decimal gap-1.5 pl-5 text-meta text-text-muted">
                {g.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className={h}>What the team must build</h3>
              {g.teamMustBuild.length ? (
                <ul className="grid list-disc gap-1.5 pl-5 text-meta text-text-muted">
                  {g.teamMustBuild.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-meta text-text-muted">
                  Nothing. It works with the app as it is today.
                </p>
              )}
              <h3 className={cn(h, 'mt-4')}>Accounts</h3>
              <p className="text-meta text-text-muted">{g.account}</p>
            </div>
          </div>
          <div>
            <h3 className={h}>If something goes wrong</h3>
            <dl className="grid gap-2 text-meta">
              {g.troubleshooting.map((t) => (
                <div key={t.problem}>
                  <dt className="text-text">{t.problem}</dt>
                  <dd className="text-text-muted">{t.fix}</dd>
                </div>
              ))}
            </dl>
          </div>
          {g.checkedOn ? (
            <p className="text-meta text-text-subtle">
              Checked against {g.name}’s own code on {g.checkedOn}.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
