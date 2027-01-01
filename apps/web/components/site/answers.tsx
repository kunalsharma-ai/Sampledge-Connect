'use client';
import type { HelpFaq } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';

/** Questions that open to their answer. Closed answers are in the page, so search engines and "find in page" see them. */
export function Answers({ items }: { items: readonly HelpFaq[] }) {
  const t = useT();
  return (
    <div className="sc-list !mt-6">
      <ul className="!grid-cols-1">
        {items.map((f) => (
          <li key={f.id} id={`q-${f.id}`} className="scroll-mt-20">
            <details>
              <summary>
                <b>{t(f.question)}</b>
              </summary>
              <p>{t(f.answer)}</p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
