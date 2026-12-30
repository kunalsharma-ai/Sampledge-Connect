'use client';
import * as React from 'react';
import { BadgeCheck, Check, Clock, Search, ShieldAlert, Star, X } from 'lucide-react';
import {
  ATTRIBUTE_GROUPS,
  ATTRIBUTE_GROUP_LABELS,
  MAX_SECONDARY_ATTRIBUTES,
  isSensitiveGroup,
  searchAttributes,
  type Attribute,
  type AttributeGroup,
  type MyRichProfile,
  type UpdateAttributes,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { useMyIdentity } from '@/lib/profile-identity';

/**
 * A few words that say who you are (docs/profiles.md → Attributes). The first one is the main one.
 * They make the headline until you write your own. Every tap is saved.
 */
export function AttributesEditor({
  online,
  onSaved,
}: {
  online: boolean;
  onSaved: (p: MyRichProfile) => void;
}) {
  const { data, error, setAttributes, askVerification } = useMyIdentity();
  const [q, setQ] = React.useState('');
  const [group, setGroup] = React.useState<AttributeGroup | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  /** A health or care attribute waits for a clear yes. */
  const [asking, setAsking] = React.useState<{ item: Attribute; next: UpdateAttributes } | null>(
    null,
  );
  const [proof, setProof] = React.useState<{ id: string; note: string } | null>(null);
  if (!data)
    return (
      <p className="text-label font-normal text-text-muted">{error ?? 'Loading attributes…'}</p>
    );
  const { attributes: mine, options } = data;
  const byId = new Map(options.attributes.map((a) => [a.id, a]));
  const chosen = [mine.primary, ...mine.secondary].flatMap((x) => {
    const a = x ? byId.get(x) : undefined;
    return a ? [a] : [];
  });
  const has = (id: string) => chosen.some((a) => a.id === id);
  const full = chosen.length > MAX_SECONDARY_ATTRIBUTES;
  const run = async (f: () => Promise<MyRichProfile>) => {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await f());
      setAsking(null);
      setProof(null);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = (list: string[], extra: Partial<UpdateAttributes> = {}) =>
    run(() => setAttributes({ primary: list[0] ?? null, secondary: list.slice(1), ...extra }));
  const ids = chosen.map((a) => a.id);
  const pick = (a: Attribute) => {
    if (has(a.id)) return void send(ids.filter((x) => x !== a.id));
    if (full) return;
    const list = [...ids, a.id];
    if (isSensitiveGroup(a.group) && !chosen.some((x) => isSensitiveGroup(x.group)))
      return setAsking({
        item: a,
        next: { primary: list[0]!, secondary: list.slice(1), sensitiveOk: true },
      });
    void send(list);
  };
  const found = searchAttributes(options.attributes, q).filter((a) => !group || a.group === group);
  const suggested = mine.suggested.flatMap((x) => (byId.has(x) && !has(x) ? [byId.get(x)!] : []));
  const chip = (a: Attribute) => {
    const on = has(a.id);
    return (
      <button
        key={a.id}
        type="button"
        aria-pressed={on}
        disabled={busy || !online || (!on && full)}
        onClick={() => pick(a)}
        data-testid={`attribute-${a.id}`}
        className={cn(
          'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors disabled:opacity-50',
          on
            ? 'border-accent bg-accent-soft font-medium text-text'
            : 'border-border text-text hover:border-accent',
        )}
      >
        {on ? <Check className="size-3.5 text-accent" aria-hidden /> : null}
        {a.label}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-4" data-testid="attributes-editor">
      {chosen.length ? (
        <ul className="flex flex-col gap-1.5" aria-label="Your attributes">
          {chosen.map((a, i) => {
            const v = mine.verification[a.id];
            return (
              <li
                key={a.id}
                data-testid={`mine-${a.id}`}
                className="rounded-2xl border border-border px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-label font-medium text-text">{a.label}</p>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-text-muted">
                      {i === 0 ? 'Main attribute' : null}
                      {a.credential ? (
                        v?.state === 'verified' ? (
                          <span className="inline-flex items-center gap-0.5 text-accent">
                            <BadgeCheck className="size-3.5" aria-hidden /> Checked
                          </span>
                        ) : v?.state === 'waiting' ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="size-3.5" aria-hidden /> Being checked
                          </span>
                        ) : (
                          <>
                            <span>Shown as “self-declared”</span>
                            {options.verificationOn ? (
                              <button
                                type="button"
                                onClick={() => setProof({ id: a.id, note: '' })}
                                className="font-medium text-accent hover:underline"
                              >
                                Ask for a check
                              </button>
                            ) : null}
                          </>
                        )
                      ) : null}
                    </p>
                  </div>
                  {i === 0 ? (
                    <Star className="size-4 shrink-0 fill-current text-accent" aria-hidden />
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !online}
                      onClick={() => void send([a.id, ...ids.filter((x) => x !== a.id)])}
                      aria-label={`Make ${a.label} your main attribute`}
                      title="Make it the main one"
                      className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted hover:bg-accent-soft hover:text-accent"
                    >
                      <Star className="size-4" aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || !online}
                    onClick={() => void send(ids.filter((x) => x !== a.id))}
                    aria-label={`Remove ${a.label}`}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                {v?.state === 'refused' ? (
                  <p className="mt-1 text-[12px] text-text-muted">
                    The last check was not confirmed{v.note ? `: ${v.note}` : '.'}
                  </p>
                ) : null}
                {proof?.id === a.id ? (
                  <div className="mt-2 flex flex-col gap-2">
                    <Input
                      autoFocus
                      aria-label={`How can we check ${a.label}?`}
                      placeholder="Register and number, employer or licence"
                      maxLength={500}
                      value={proof.note}
                      onChange={(e) => setProof({ id: a.id, note: e.target.value })}
                    />
                    <p className="text-[12px] text-text-muted">
                      Only the platform team reads this. It never shows on your profile.
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setProof(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={proof.note.trim().length < 3 || busy || !online}
                        onClick={() => void run(() => askVerification(a.id, proof.note))}
                      >
                        Send
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {asking ? (
        <div
          role="alertdialog"
          aria-label="Please confirm"
          className="rounded-2xl bg-warning/10 p-3.5"
        >
          <p className="flex gap-2 text-label font-normal text-text">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              “{asking.item.label}” tells people something about health or care. It will show on
              your profile to everyone who may see your attributes. You can remove it any time.
            </span>
          </p>
          <div className="mt-2.5 flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
              Leave it out
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(() => setAttributes(asking.next))}
              data-testid="attribute-sensitive-ok"
            >
              Yes, show it
            </Button>
          </div>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      ) : null}
      {suggested.length && !q ? (
        <div>
          <p className="mb-1.5 text-meta text-text-muted">Fits what you told us</p>
          <div className="flex flex-wrap gap-1.5">{suggested.map(chip)}</div>
        </div>
      ) : null}
      <div>
        <label className="relative block">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search attributes"
            placeholder="Search: Gamer, Sales Executive, Nurse…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="ps-9"
            data-testid="attribute-search"
          />
        </label>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Kind">
          {ATTRIBUTE_GROUPS.filter((g) => options.attributes.some((a) => a.group === g)).map(
            (g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(group === g ? null : g)}
                className={cn(
                  'h-9 shrink-0 rounded-full px-3 text-meta transition-colors',
                  group === g
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-sunken text-text-muted hover:text-text',
                )}
              >
                {ATTRIBUTE_GROUP_LABELS[g]}
              </button>
            ),
          )}
        </div>
        <div className="mt-2 flex max-h-56 flex-wrap content-start gap-1.5 overflow-y-auto">
          {found.map(chip)}
          {found.length ? null : (
            <p className="py-3 text-meta text-text-muted">
              Nothing fits “{q}”. Try a shorter or a more general word.
            </p>
          )}
        </div>
        <p className="mt-2 text-[12px] text-text-subtle">
          {chosen.length} of {MAX_SECONDARY_ATTRIBUTES + 1}. The first one is your main attribute.
        </p>
      </div>
      {chosen.length ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-label font-normal text-text">
          <input
            type="checkbox"
            className="size-4 accent-[var(--sc-color-accent)]"
            checked={mine.autoHeadline}
            disabled={busy || !online}
            onChange={(e) => void send(ids, { autoHeadline: e.target.checked })}
          />
          Make my headline from these and my country
        </label>
      ) : null}
    </div>
  );
}
