'use client';
import * as React from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { CardBrand } from '@sampledge/contracts';
import { Button, Input, Switch, useToast } from '@sampledge/ui';
import { cardPicture } from '@/lib/cards';
import { prepareStickerImage, useCardBrand, useCreativePrefs } from '@/lib/creative';

/**
 * The company strip at the foot of a card. In an organization it is the real name, logo and
 * colour, for the people its rules allow (the server fills it in again when it is sent). In a
 * personal account you set your own once, and it is remembered on all your devices.
 */
export function BrandField({
  value,
  onChange,
  upload,
  offline,
}: {
  value: CardBrand | undefined;
  onChange: (b: CardBrand | undefined) => void;
  upload: (file: Blob, name: string) => Promise<string>;
  offline: boolean;
}) {
  const { org, own } = useCardBrand(true);
  const { prefs, update } = useCreativePrefs();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  if (!org && !own) return null;
  const set = (part: Partial<CardBrand>) => {
    const next = { ...value!, ...part };
    if (!next.logo) delete next.logo;
    onChange(next);
    update((p) => ({ ...p, brand: next }));
  };
  const start = (): CardBrand => {
    const kept = prefs.brand;
    if (org) return { ...org, sign: kept?.sign ?? '' };
    return kept && !kept.org
      ? kept
      : { org: false, name: '', color: '#12825c', sign: kept?.sign ?? '' };
  };
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-label font-semibold text-text">
          {org ? `Add ${org.name}` : 'Add your business'}
          <span className="block text-meta font-normal text-text-muted">
            {org
              ? 'Its logo, name and colour at the foot of the card.'
              : 'Your logo and name at the foot of the card.'}
          </span>
        </span>
        <Switch
          checked={!!value}
          onChange={(on) => onChange(on ? start() : undefined)}
          label={org ? `Add ${org.name} to the card` : 'Add your business to the card'}
          data-testid="card-brand"
        />
      </div>
      {value ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {own ? (
            <>
              <Input
                aria-label="Business name"
                placeholder="Business name"
                maxLength={60}
                value={value.name}
                onChange={(e) => set({ name: e.target.value })}
              />
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Colour of the strip"
                  value={value.color}
                  onChange={(e) => set({ color: e.target.value })}
                  className="h-10 w-12 rounded-lg border border-border bg-surface p-1"
                />
                <input
                  ref={file}
                  type="file"
                  hidden
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setBusy(true);
                    try {
                      set({
                        logo: await upload(await prepareStickerImage(f, false, 400), 'logo.webp'),
                      });
                    } catch (err) {
                      toast({
                        title: 'Can’t use that logo',
                        description: (err as Error).message,
                        tone: 'danger',
                      });
                    }
                    setBusy(false);
                  }}
                />
                {value.logo ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cardPicture(value.logo)}
                      alt="Your logo"
                      className="h-8 max-w-24 object-contain"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Remove the logo"
                      onClick={() => set({ logo: undefined })}
                    >
                      <X />
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    disabled={offline || busy}
                    onClick={() => file.current?.click()}
                  >
                    <ImagePlus /> Logo
                  </Button>
                )}
              </div>
            </>
          ) : null}
          <Input
            aria-label="Signature"
            placeholder="Signature: name, role"
            maxLength={80}
            value={value.sign}
            data-testid="card-sign"
            onChange={(e) => set({ sign: e.target.value })}
            className="sm:col-span-2"
          />
        </div>
      ) : null}
    </fieldset>
  );
}
