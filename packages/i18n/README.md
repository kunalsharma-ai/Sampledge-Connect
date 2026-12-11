# @sampledge/i18n

SampConnect speaks 37 languages: English, 12 Indian languages (Hindi, Bengali, Marathi,
Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi, Odia, Assamese, Urdu) and 24 others
(Nepali, Arabic, Hebrew, Persian, Spanish, French, German, Portuguese, Italian, Dutch,
Russian, Ukrainian, Polish, Turkish, Chinese Simplified and Traditional, Japanese, Korean,
Indonesian, Malay, Thai, Vietnamese, Filipino, Swahili). The list lives in
`packages/contracts/src/language.ts`.

The person picks a language from the header (next to light/dark and the palettes), from
Settings, or on the sign-in page. It is saved to the account (`PUT /v1/me/language`),
reaches every device live (`language:changed`), queues offline, and works in both work and
personal accounts. Arabic, Urdu, Hebrew and Persian flip the layout right-to-left.

## Making text translatable (web and mobile)

The English text is the key. Wrap it, and it shows in English until a translation exists:

```tsx
import { useT } from '@sampledge/i18n/react';

function SendButton({ count, name }: { count: number; name: string }) {
  const t = useT();
  return (
    <>
      <Button>{t('Send')}</Button>
      <p>{t('Welcome back, {name}', { name })}</p>
      <p>{t('{count, plural, one {# file} other {# files}}', { count })}</p>
    </>
  );
}
```

- Outside components (helpers, toasts, notifications): `import { t } from '@sampledge/i18n'`.
- Labels in constant tables: keep the English in the table and translate where it renders,
  `t(item.label)`. Add the label to `dynamic-keys.json` (or wrap it with `msg('…')` in the
  table) so the extractor finds it.
- Whole sentences, not fragments: `t('{name} replied to you in {place}', { name, place })`,
  never `name + t('replied to you in') + place` – word order differs between languages.
- Links or bold text inside a sentence: `rich(t('I agree to the {terms}.'), { terms: <Link…/> })`
  (`rich` from `@sampledge/i18n/react`; call `t()` without vars so the markers stay).
- Don't translate names, the product name "SampConnect", or user content.
- Dates and numbers: `const { fmt } = useI18n();` then `fmt.date(d)`, `fmt.time(d)`,
  `fmt.relative(d)`, `fmt.number(n)`, `fmt.compact(n)`, `fmt.currency(n, 'INR')`,
  `fmt.list(names)`, `fmt.duration(seconds)`. Don't hard-code `'en-US'` in Intl calls.
- Right-to-left: on the web use logical Tailwind classes (`ms-*`, `me-*`, `ps-*`, `pe-*`,
  `start-*`, `end-*`, `text-start`, `border-e`) instead of left/right ones; mirror direction
  icons with `rtl:-scale-x-100`. On the phone use `marginStart`/`marginEnd`, `start`/`end`.

## Adding translations

```sh
pnpm --filter @sampledge/i18n extract   # updates src/keys.json and shows what's missing per language
```

Each language has `src/catalogs/<code>.ts`, an object from the English text to the
translation. Keep every `{placeholder}` and plural `#` exactly as in the English; the tests
check this. A missing entry falls back to English.
