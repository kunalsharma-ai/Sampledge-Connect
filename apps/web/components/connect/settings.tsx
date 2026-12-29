'use client';
import * as React from 'react';
import type { MyNetworkProfile, NetworkPrivacy } from '@sampledge/contracts';
import { Button, StateView, useToast } from '@sampledge/ui';
import { useConnect } from '@/lib/connect';
import { useNet, useNetwork } from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { errorText } from '../network/ui';
import { Switch } from '../network/profile';

const SWITCHES = [
  ['discoverableByName', 'Found by name', 'People can find you by your name and Connect ID.'],
  [
    'discoverableInSearch',
    'Listed in Network',
    'You are shown under Everyone, and found by details you show to all.',
  ],
  ['showInSuggestions', 'Suggested to others', 'You can appear under People you may know.'],
] as const satisfies readonly (readonly [keyof NetworkPrivacy, string, string])[];

/** Settings → Your Connect: who finds you, and the way out. */
export function ConnectSettings() {
  const connect = useConnect()!;
  const net = useNetwork();
  const { toast } = useToast();
  const { data, loading } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const [ask, setAsk] = React.useState(false);
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
  if (!data)
    return (
      <StateView
        state={loading ? 'loading' : 'error'}
        title={loading ? 'Loading your settings' : 'This could not load'}
      />
    );
  return (
    <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-20 sm:p-6 md:pb-6">
      <div className="mx-auto flex max-w-2xl flex-col gap-5">
        <section className="rounded-3xl border border-border bg-surface p-5">
          <h1 className="font-display text-h3 text-text">Your SampConnect</h1>
          <p className="mt-1 break-words text-label font-normal text-text-muted">
            {data.displayName} · @{data.handle}. You open SampConnect from your dashboard, so there
            is no password here. Your name, photo and city start as they are there; change them in
            your profile. Your e-mail and phone number are never shown.
          </p>
        </section>
        <section className="rounded-3xl border border-border bg-surface p-5">
          <h2 className="text-label font-semibold text-text">Who finds you</h2>
          <ul className="mt-2 divide-y divide-border">
            {SWITCHES.map(([key, label, hint]) => (
              <li key={key} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text">{label}</span>
                  <span className="block text-meta text-text-muted">{hint}</span>
                </span>
                <Switch
                  label={label}
                  checked={data.privacy[key] !== false}
                  onChange={(on: boolean) =>
                    void net
                      .act({
                        method: 'PATCH',
                        path: '/v1/network/me',
                        body: { privacy: { [key]: on } },
                        label,
                        scopes: ['profile'],
                      })
                      .catch(fail)
                  }
                />
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-3xl border border-border bg-surface p-5">
          <h2 className="text-label font-semibold text-text">Leave SampConnect</h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            You disappear from the Network at once, and nobody can write to you. Your connections
            and chats are kept in case you come back. Your dashboard account does not change.
          </p>
          <Button variant="danger" className="mt-3" onClick={() => setAsk(true)}>
            Leave SampConnect
          </Button>
        </section>
      </div>
      <ConfirmDialog
        open={ask}
        title="Leave SampConnect?"
        description="You can join again at any time from your dashboard."
        confirm="Leave"
        cancel="Stay"
        tone="danger"
        onConfirm={() => connect.leave().catch((e: unknown) => void fail(e))}
        onClose={() => setAsk(false)}
      />
    </main>
  );
}
