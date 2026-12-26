'use client';
import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { formatColor, parseColor, type ColorTextFormat } from '@sampledge/design-tokens';

/** One colour of an icon: picked, or typed as HEX, RGB or HSL. Empty = worked out by itself. */
export function IconColorField({
  label,
  value,
  format,
  onChange,
  testId,
}: {
  label: string;
  value: string | null | undefined;
  format: ColorTextFormat;
  onChange: (hex: string | null) => void;
  testId?: string;
}) {
  const t = useT();
  const shown = value ? formatColor(value, format) : '';
  const [text, setText] = React.useState(shown);
  React.useEffect(() => setText(shown), [shown]);
  const wrong = !!text.trim() && !parseColor(text);
  const done = () => {
    const c = parseColor(text);
    if (c && c !== value?.toUpperCase()) onChange(c);
    else setText(shown);
  };
  return (
    <div className="flex items-center gap-2" data-testid={testId}>
      <label className="relative size-8 shrink-0 overflow-hidden rounded-lg border border-border">
        <span
          aria-hidden
          className={cn('absolute inset-0', !value && 'bg-surface-sunken')}
          style={value ? { background: value } : undefined}
        />
        <input
          type="color"
          value={value ?? '#2563EB'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={label}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-meta text-text-muted">{label}</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => e.key === 'Enter' && done()}
          placeholder={t('Automatic') as string}
          aria-label={`${label} (${format.toUpperCase()})`}
          aria-invalid={wrong}
          spellCheck={false}
          className={cn(
            'w-full bg-transparent text-meta text-text outline-none placeholder:text-text-subtle',
            wrong && 'text-danger',
          )}
        />
      </span>
      {value ? (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`${t('Automatic')}: ${label}`}
          className="shrink-0 rounded p-1 text-text-subtle hover:text-text"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
