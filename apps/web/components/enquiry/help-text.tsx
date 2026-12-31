import * as React from 'react';
import { helpBlocks } from '@sampledge/contracts';

const URL_RE = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g;

/** Text as written, with web addresses that can be pressed. Nothing in it is ever run as HTML. */
export function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((x, i) =>
        i % 2 ? (
          <a
            key={i}
            href={x}
            target="_blank"
            rel="noreferrer noopener"
            className="break-all text-accent underline"
          >
            {x}
          </a>
        ) : (
          x
        ),
      )}
    </>
  );
}

/** A help article (docs/support-tickets.md → Help). */
export function HelpText({ body }: { body: string }) {
  return (
    <div className="space-y-3 text-body text-text">
      {helpBlocks(body).map((b, i) =>
        b.kind === 'heading' ? (
          <h3 key={i} className="pt-2 text-h3 text-text">
            {b.text}
          </h3>
        ) : b.kind === 'list' ? (
          <ul key={i} className="list-disc space-y-1 ps-5">
            {b.items.map((x, n) => (
              <li key={n}>
                <Linked text={x} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-wrap">
            <Linked text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}
