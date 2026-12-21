'use client';
import * as React from 'react';
import { Languages, RotateCcw, Search, X } from 'lucide-react';
import {
  DEFAULT_TRANSLATION_PREFS,
  TRANSLATION_LANGUAGES,
  baseTag,
  translationLanguageName,
  type TranslationPrefs,
} from '@sampledge/contracts';
import { Button, Switch, cn } from '@sampledge/ui';
import { useI18n, useT } from '@sampledge/i18n/react';
import { useTranslationPrefs, useTranslationStatus, useTranslationSync } from '@/lib/translation';

/**
 * Settings → Translation (docs/translation.md): the language messages are translated into,
 * suggestions on/off, manual or automatic, and the languages you never want translated. Yours
 * only (not the organization's), saved to your account and synced to every device.
 */
export function TranslationSettings() {
  const t = useT();
  const save = useTranslationSync();
  const prefs = useTranslationPrefs();
  const status = useTranslationStatus();
  const appLanguage = useI18n().language;
  const [q, setQ] = React.useState('');
  const [adding, setAdding] = React.useState('');
  const set = (p: Partial<TranslationPrefs>) => save({ ...prefs, ...p });
  const isDefault = JSON.stringify(prefs) === JSON.stringify(DEFAULT_TRANSLATION_PREFS);
  const needle = q.trim().toLowerCase();
  const languages = TRANSLATION_LANGUAGES.filter(
    (l) => !needle || `${l.name} ${l.native} ${l.code}`.toLowerCase().includes(needle),
  );
  const addable = TRANSLATION_LANGUAGES.filter(
    (l) => !l.code.includes('-') || l.code.startsWith('zh'),
  ).filter((l) => !prefs.never.includes(baseTag(l.code)));

  return (
    <div className="mt-5 flex flex-col gap-4" data-testid="translation-settings">
      <section className="rounded-2xl border border-border bg-[linear-gradient(135deg,color-mix(in_srgb,var(--sc-color-accent)_14%,transparent),transparent_60%)] p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-md">
            <Languages className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-label text-text">{t('Translate messages')}</p>
            <p className="text-meta text-text-subtle">
              {t(
                'Messages in other languages show “Translate” under them. A translation is only for you: it never changes the message or sends anything to anyone.',
              )}
            </p>
            {status && !status.available ? (
              <p
                className="mt-2 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted"
                data-testid="translation-unavailable"
              >
                {status.reason}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-label text-text">{t('Translate into')}</h2>
        <p className="text-meta text-text-subtle">
          {prefs.language
            ? t('Messages are translated into {language}.', {
                language: translationLanguageName(prefs.language),
              })
            : t('Following your app language ({language}).', {
                language: translationLanguageName(appLanguage),
              })}
        </p>
        <label className="mt-3 flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-sunken px-2.5 text-meta text-text-muted focus-within:border-accent">
          <Search className="size-4 shrink-0" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Search languages')}
            aria-label={t('Search languages')}
            className="min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-text-subtle"
          />
        </label>
        <div
          role="radiogroup"
          aria-label={t('Translate into')}
          className="mt-3 grid max-h-64 grid-cols-1 gap-1 overflow-y-auto pr-1 sm:grid-cols-2"
        >
          {!needle ? (
            <LangOption
              selected={prefs.language === null}
              onSelect={() => set({ language: null })}
              title={t('Same as my app language')}
              sub={translationLanguageName(appLanguage)}
              testId="translation-lang-app"
            />
          ) : null}
          {languages.map((l) => (
            <LangOption
              key={l.code}
              selected={prefs.language === l.code}
              onSelect={() => set({ language: l.code })}
              title={l.name}
              sub={l.native}
              testId={`translation-lang-${l.code}`}
            />
          ))}
        </div>
      </section>

      <section className="divide-y divide-border rounded-2xl border border-border bg-surface">
        <Row
          title={t('Suggest translations')}
          sub={t(
            'Show “Hindi · Translate · Never translate Hindi” under messages in other languages. Off: Translate stays in each message’s menu.',
          )}
        >
          <Switch
            checked={prefs.suggest}
            onChange={(v) => set({ suggest: v })}
            label={t('Suggest translations')}
            data-testid="translation-suggest"
          />
        </Row>
        <div className="p-4">
          <p className="text-label text-text">{t('Show translations')}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup">
            {(
              [
                ['manual', 'When I press Translate', 'Nothing is translated until you ask.'],
                [
                  'auto',
                  'Automatically',
                  'Messages in other languages are translated as they arrive. Show original is always one tap away.',
                ],
              ] as const
            ).map(([id, title, sub]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={prefs.show === id}
                disabled={id === 'auto' && !prefs.suggest}
                onClick={() => set({ show: id })}
                data-testid={`translation-show-${id}`}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors disabled:opacity-50',
                  prefs.show === id
                    ? 'border-accent bg-accent/10'
                    : 'border-border hover:border-accent/50',
                )}
              >
                <span className="block text-label text-text">{t(title)}</span>
                <span className="block text-meta text-text-subtle">{t(sub)}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-label text-text">{t('Never translate')}</h2>
        <p className="text-meta text-text-subtle">
          {t(
            'No suggestions or automatic translations for these languages, in every chat. You can still translate one message from its menu.',
          )}
        </p>
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="translation-never-list">
          {prefs.never.length ? (
            prefs.never.map((code) => (
              <li
                key={code}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-sunken py-1 pl-3 pr-1 text-meta text-text"
              >
                {translationLanguageName(code)}
                <button
                  type="button"
                  onClick={() => set({ never: prefs.never.filter((n) => n !== code) })}
                  aria-label={t('Translate {language} again', {
                    language: translationLanguageName(code),
                  })}
                  className="flex size-6 items-center justify-center rounded-full text-text-subtle hover:bg-surface-raised hover:text-text"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))
          ) : (
            <li className="text-meta text-text-subtle">{t('None yet.')}</li>
          )}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            aria-label={t('Add a language')}
            data-testid="translation-never-add"
            className="h-9 rounded-lg border border-border bg-surface-sunken px-2 text-meta text-text"
          >
            <option value="">{t('Add a language…')}</option>
            {addable.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="secondary"
            disabled={!adding}
            onClick={() => {
              set({ never: [...new Set([...prefs.never, baseTag(adding)])] });
              setAdding('');
            }}
          >
            {t('Add')}
          </Button>
        </div>
      </section>

      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          disabled={isDefault}
          onClick={() => save(DEFAULT_TRANSLATION_PREFS)}
          data-testid="translation-reset"
        >
          <RotateCcw className="size-4" aria-hidden />
          {t('Restore default translation settings')}
        </Button>
      </div>
    </div>
  );
}

function LangOption({
  selected,
  onSelect,
  title,
  sub,
  testId,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  sub: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      data-testid={testId}
      className={cn(
        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors',
        selected ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-surface-sunken',
      )}
    >
      <span className="min-w-0">
        <span className="block truncate text-label text-text">{title}</span>
        <span className="block truncate text-meta text-text-subtle">{sub}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          'size-4 shrink-0 rounded-full border-2',
          selected
            ? 'border-accent bg-accent shadow-[inset_0_0_0_2px_var(--sc-color-surface)]'
            : 'border-border',
        )}
      />
    </button>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{title}</p>
        <p className="text-meta text-text-subtle">{sub}</p>
      </div>
      {children}
    </div>
  );
}
