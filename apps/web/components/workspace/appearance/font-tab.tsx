'use client';
import * as React from 'react';
import { Check, RotateCcw, Search } from 'lucide-react';
import {
  APP_FONTS,
  APP_FONT_GROUPS,
  DEFAULT_APP_FONT,
  appFont,
  findAppFonts,
  type AppFont,
  type AppFontGroup,
} from '@sampledge/contracts';
import { Button, appFontFamily, cn, loadAppFont, type AppearanceChoice } from '@sampledge/ui';
import { Block } from './controls';

/** Settings → Appearance → Font (docs/appearance.md → The font). */
export function FontTab({
  a,
  set,
}: {
  a: AppearanceChoice;
  set: (p: Partial<AppearanceChoice>) => void;
}) {
  const [group, setGroup] = React.useState<AppFontGroup | null>(null);
  const [words, setWords] = React.useState('');
  const chosen = appFont(a.font);
  const shown = findAppFonts(group, words);
  const pick = (id: string) => set({ font: id === DEFAULT_APP_FONT ? null : id });
  return (
    <Block
      title="Font"
      hint={`${APP_FONTS.length} fonts for the whole app, on all your devices. Only the one you pick is downloaded.`}
      action={
        <Button
          variant="ghost"
          disabled={chosen.id === DEFAULT_APP_FONT}
          onClick={() => pick(DEFAULT_APP_FONT)}
          data-testid="font-reset"
        >
          <RotateCcw className="size-4" aria-hidden /> Back to the device font
        </Button>
      }
    >
      <div
        className="mb-4 rounded-2xl border border-border bg-surface p-4"
        data-testid="font-sample"
        aria-label={`Sample in ${chosen.name}`}
        role="group"
      >
        <p className="text-meta text-text-muted">{chosen.name}</p>
        <p className="mt-1 text-h2 text-text">Good morning! 1,250 SampCoins</p>
        <div className="mt-3 flex flex-col gap-2 text-message">
          <span className="w-fit max-w-[85%] rounded-xl rounded-tl-sm border border-border bg-bubble-other px-3 py-2 text-bubble-other-fg">
            Hi! How was your day?
          </span>
          <span className="ml-auto w-fit max-w-[85%] rounded-xl rounded-tr-sm bg-bubble-own px-3 py-2 text-bubble-own-fg">
            Very good, thank you. <span lang="hi">कल मिलते हैं!</span>
          </span>
        </div>
      </div>
      <label className="relative mb-3 block">
        <Search
          className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
          aria-hidden
        />
        <input
          type="search"
          value={words}
          onChange={(e) => setWords(e.target.value)}
          placeholder="Find a font"
          aria-label="Find a font"
          data-testid="font-search"
          className="h-11 w-full rounded-full border border-input-border bg-input pe-4 ps-10 text-body text-text"
        />
      </label>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Kinds of fonts">
        {[{ id: null, name: 'All' }, ...APP_FONT_GROUPS].map((g) => (
          <button
            key={g.name}
            type="button"
            aria-pressed={group === g.id}
            onClick={() => setGroup(g.id)}
            className={cn(
              'min-h-10 rounded-full border px-4 text-label transition-colors',
              group === g.id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text hover:border-accent',
            )}
          >
            {g.name}
          </button>
        ))}
      </div>
      {shown.length ? (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Font"
          data-testid="font-list"
        >
          {shown.map((f) => (
            <FontCard key={f.id} f={f} on={f.id === chosen.id} onPick={() => pick(f.id)} />
          ))}
        </div>
      ) : (
        <p className="py-6 text-center text-body text-text-muted">No font has that name.</p>
      )}
    </Block>
  );
}

/** A font shown in its own letters, which are fetched once the card comes into view. */
function FontCard({ f, on, onPick }: { f: AppFont; on: boolean; onPick: () => void }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const o = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        loadAppFont(f.id);
        o.disconnect();
      },
      { rootMargin: '100px' },
    );
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, [f.id]);
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={on}
      data-testid={`font-${f.id}`}
      onClick={onPick}
      className={cn(
        'flex h-28 flex-col rounded-xl border-2 bg-surface p-3 text-start transition-colors hover:border-accent',
        on ? 'border-accent' : 'border-border',
      )}
    >
      <span className="flex w-full items-start gap-1">
        <span
          className="line-clamp-2 min-w-0 flex-1 text-[1.1875rem] leading-snug text-text"
          style={{ fontFamily: `${appFontFamily(f.id)}, sans-serif` }}
        >
          {f.name}
        </span>
        {on ? <Check className="mt-1 size-4 shrink-0 text-accent" aria-label="In use" /> : null}
      </span>
      <span
        className="mt-auto w-full truncate text-body text-text-muted"
        style={{ fontFamily: `${appFontFamily(f.id)}, sans-serif` }}
      >
        {f.hindi ? 'Hello, नमस्ते' : 'Hello, how are you?'}
      </span>
    </button>
  );
}
