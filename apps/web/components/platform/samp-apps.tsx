'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ImageUp, Pencil, Plus, Trash2, Volume2 } from 'lucide-react';
import {
  PARTNER_APP_LOGO_MAX_BYTES,
  PARTNER_APP_SOUNDS,
  appColors,
  isPartnerAppKey,
  type CreatePartnerAppInput,
  type PartnerAppSound,
  type PartnerAppView,
  type UpdatePartnerAppInput,
} from '@sampledge/contracts';
import { Button, Card, Field, Input, useToast } from '@sampledge/ui';
import { playUiSound, preloadUiSound } from '@/lib/notification-sounds';
import { PartnerAppMark } from '../samp-app-logo';
import { errorText } from './api';

type Req = <T>(method: string, path: string, body?: unknown) => Promise<T>;

const SOUNDS = Object.entries(PARTNER_APP_SOUNDS) as [PartnerAppSound, string][];
const bytesOf = (dataUrl: string) => ((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4;

/**
 * Any picture (PNG, JPEG, WebP or SVG) as a square PNG that web and phone can both draw: fitted in the middle, never
 * cut or stretched. Smaller when a detailed picture would not fit the limit.
 */
async function squareLogo(file: File): Promise<string> {
  const url = await new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = () => fail(new Error('This file could not be read.'));
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {
    throw new Error('This file is not a picture. Use a PNG, JPEG, WebP or SVG.');
  });
  // An SVG without a size of its own is drawn at the full size.
  const w = img.naturalWidth || 512;
  const h = img.naturalHeight || 512;
  for (const side of [512, 384, 256, 160]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const k = side / Math.max(w, h);
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (side - w * k) / 2, (side - h * k) / 2, w * k, h * k);
    const png = canvas.toDataURL('image/png');
    if (bytesOf(png) <= PARTNER_APP_LOGO_MAX_BYTES) return png;
  }
  throw new Error('This picture is too detailed for a logo. Use a simpler one.');
}

/**
 * The Samp apps (docs/app-chats.md → Adding an app). Each has its own separate chat in SampConnect, with the name,
 * logo, colour and sound chosen here. A new app needs no new version of SampConnect: add it, make its key below, and
 * its chat shows for the people it links.
 */
export function SampApps({
  apps,
  online,
  req,
  onChange,
}: {
  apps: PartnerAppView[];
  online: boolean;
  req: Req;
  onChange: (apps: PartnerAppView[]) => void;
}) {
  const { toast } = useToast();
  /** `new`, the key of the app being changed, or null. */
  const [open, setOpen] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const remove = async (a: PartnerAppView) => {
    try {
      onChange(await req<PartnerAppView[]>('DELETE', `/v1/platform/samp-apps/${a.key}`));
      toast({ title: `${a.name} removed.` });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setRemoving(null);
    }
  };
  const save = async (key: string | null, body: CreatePartnerAppInput | UpdatePartnerAppInput) => {
    onChange(
      key
        ? await req<PartnerAppView[]>('PATCH', `/v1/platform/samp-apps/${key}`, body)
        : await req<PartnerAppView[]>('POST', '/v1/platform/samp-apps', body),
    );
    setOpen(null);
    toast({
      title: key ? 'Saved. Everyone sees it now.' : 'App added. Make its key below to link it.',
    });
  };
  return (
    <section className="flex flex-col gap-4" aria-labelledby="samp-apps">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="samp-apps" className="text-lg font-semibold">
            Samp apps
          </h2>
          <p className="text-meta text-text-muted">
            Each app has its own separate chat between the people who use it, with this name, logo,
            colour and sound. Changes show on every device at once.
          </p>
        </div>
        {open !== 'new' ? (
          <Button disabled={!online} onClick={() => setOpen('new')} data-testid="samp-app-add">
            <Plus /> Add an app
          </Button>
        ) : null}
      </div>
      {open === 'new' ? (
        <SampAppEditor
          app={null}
          taken={apps.map((a) => a.key)}
          online={online}
          onCancel={() => setOpen(null)}
          onSave={(body) => save(null, body)}
        />
      ) : null}
      <ul className="flex flex-col gap-2">
        {apps.map((a) =>
          open === a.key ? (
            <li key={a.key}>
              <SampAppEditor
                app={a}
                taken={[]}
                online={online}
                onCancel={() => setOpen(null)}
                onSave={(body) => save(a.key, body)}
              />
            </li>
          ) : (
            <li key={a.key}>
              <Card
                className="flex flex-wrap items-center gap-3 p-3"
                data-testid={`samp-app-${a.key}`}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white shadow-sm">
                  <PartnerAppMark app={a} size={34} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{a.name}</span>
                  <span className="flex items-center gap-1.5 text-meta text-text-muted">
                    <span
                      aria-hidden
                      className="inline-block size-3 rounded-full"
                      style={{ background: a.colors[0] }}
                    />
                    {a.key} · {PARTNER_APP_SOUNDS[a.sound]} sound
                  </span>
                </span>
                {removing === a.key ? (
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    Remove {a.name}?
                    <Button variant="danger" size="sm" onClick={() => void remove(a)}>
                      Remove
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setRemoving(null)}>
                      Keep
                    </Button>
                  </span>
                ) : (
                  <span className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!online}
                      onClick={() => setOpen(a.key)}
                      aria-label={`Change ${a.name}`}
                    >
                      <Pencil /> Change
                    </Button>
                    {a.removable ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!online}
                        onClick={() => setRemoving(a.key)}
                        aria-label={`Remove ${a.name}`}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </span>
                )}
              </Card>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

const idFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, 24);

function SampAppEditor({
  app,
  taken,
  online,
  onCancel,
  onSave,
}: {
  app: PartnerAppView | null;
  taken: string[];
  online: boolean;
  onCancel: () => void;
  onSave: (body: CreatePartnerAppInput | UpdatePartnerAppInput) => Promise<void>;
}) {
  const reduced = useReducedMotion();
  const [name, setName] = React.useState(app?.name ?? '');
  const [typedId, setTypedId] = React.useState<string | null>(null);
  const [color, setColor] = React.useState(app?.colors[0] ?? '#0ea5e9');
  const [sound, setSound] = React.useState<PartnerAppSound>(app?.sound ?? 'app-glow');
  /** undefined = unchanged. */
  const [logo, setLogo] = React.useState<string | null | undefined>(undefined);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [played, setPlayed] = React.useState(0);
  const file = React.useRef<HTMLInputElement>(null);
  const uid = React.useId();

  const key = app?.key ?? typedId ?? idFrom(name);
  const badId =
    app || !key
      ? null
      : taken.includes(key)
        ? 'Another app already has this short id.'
        : isPartnerAppKey(key)
          ? null
          : 'Small letters and digits only, 3 to 24, starting with a letter.';
  // A built-in app keeps its hand-picked gradient until its colour changes.
  const colors = app && color === app.colors[0] ? app.colors : appColors(color);
  const preview = {
    key: key || 'app',
    name: name.trim() || 'App name',
    colors,
    sound,
    logo: logo === undefined ? (app?.logo ?? null) : logo,
  };
  const play = (id: PartnerAppSound) => {
    playUiSound(id, 80);
    setPlayed((n) => n + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(
        app
          ? {
              ...(name.trim() !== app.name ? { name: name.trim() } : {}),
              ...(color !== app.colors[0] ? { color } : {}),
              ...(sound !== app.sound ? { sound } : {}),
              ...(logo !== undefined ? { logo } : {}),
            }
          : { key, name: name.trim(), color, sound, logo: logo ?? null },
      );
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Card className="p-4" data-testid="samp-app-editor">
      <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        <h3 className="font-semibold">{app ? `Change ${app.name}` : 'Add an app'}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor={`${uid}-name`} hint="As people see it on the switch.">
            <Input
              id={`${uid}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="SampDesk"
              minLength={2}
              maxLength={24}
              required
            />
          </Field>
          {app ? null : (
            <Field
              label="Short id"
              htmlFor={`${uid}-key`}
              hint="Used by the app’s own team when it connects. It can’t change later."
              error={badId ?? undefined}
            >
              <Input
                id={`${uid}-key`}
                value={key}
                onChange={(e) => setTypedId(e.target.value)}
                placeholder="sampdesk"
                maxLength={24}
                required
              />
            </Field>
          )}
          <Field
            label="Logo"
            htmlFor={`${uid}-logo`}
            hint="PNG, JPEG, WebP or SVG. A square one looks best."
          >
            <div className="flex flex-wrap gap-2">
              <input
                ref={file}
                id={`${uid}-logo`}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setError(null);
                  squareLogo(f).then(setLogo, (x: Error) => setError(x.message));
                }}
              />
              <Button type="button" variant="secondary" onClick={() => file.current?.click()}>
                <ImageUp /> {preview.logo ? 'Change the logo' : 'Upload a logo'}
              </Button>
              {preview.logo ? (
                <Button type="button" variant="secondary" onClick={() => setLogo(null)}>
                  {app?.builtIn ? 'Use the official logo' : 'Remove it'}
                </Button>
              ) : null}
            </div>
          </Field>
          <Field
            label="Colour"
            htmlFor={`${uid}-color`}
            hint={
              colors[0] === color
                ? 'The chat takes this colour.'
                : 'Made a little darker in the chat, so white text stays readable.'
            }
          >
            <input
              id={`${uid}-color`}
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-20 cursor-pointer rounded border border-border bg-surface p-1"
            />
          </Field>
          <Field
            label="Sound"
            htmlFor={`${uid}-sound`}
            hint="Plays when somebody switches a chat to this app."
          >
            <div className="flex gap-2">
              <select
                id={`${uid}-sound`}
                value={sound}
                onChange={(e) => {
                  const next = e.target.value as PartnerAppSound;
                  setSound(next);
                  play(next);
                }}
                className="h-10 min-w-0 flex-1 rounded border border-border bg-surface px-2 text-sm text-text"
              >
                {SOUNDS.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                onPointerEnter={() => preloadUiSound(sound)}
                onClick={() => play(sound)}
              >
                <Volume2 /> Play
              </Button>
            </div>
          </Field>
          <Field label="Preview" htmlFor={`${uid}-preview`} hint="Tap it to see and hear a switch.">
            <button
              id={`${uid}-preview`}
              type="button"
              onClick={() => play(sound)}
              data-testid="samp-app-preview"
              className="flex h-10 w-fit max-w-full items-center gap-2 rounded-[14px] px-[5px] pr-3 text-label font-semibold text-white shadow-md"
              style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}
            >
              <motion.span
                key={played}
                className="grid size-[30px] shrink-0 place-items-center rounded-[9px] bg-white"
                initial={false}
                animate={
                  played && !reduced
                    ? { y: [0, -8, 1, 0], rotate: [0, -16, 9, 0], scale: [0.8, 1.28, 0.94, 1] }
                    : {}
                }
                transition={{ duration: 0.55 }}
              >
                <PartnerAppMark app={preview} size={26} />
              </motion.span>
              <span className="truncate">{preview.name}</span>
            </button>
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!online || busy || !name.trim() || !!badId}>
            {app ? 'Save' : 'Add the app'}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
