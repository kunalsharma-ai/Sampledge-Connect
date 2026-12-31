'use client';
import * as React from 'react';
import { Heart, Star } from 'lucide-react';
import { AnswerFeedbackSchema, type PublicFeedback } from '@sampledge/contracts';
import { Button, Field, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { ApiFailure, apiRequest } from '@/lib/api';

const FACES = ['Very bad', 'Bad', 'All right', 'Good', 'Very good'];

/** One question and a few words (docs/loyalty.md → Feedback). `path` is a personal link or the open page. */
export function FeedbackPage({ path }: { path: string }) {
  const [f, setF] = React.useState<PublicFeedback | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [score, setScore] = React.useState<number | null>(null);
  const [comment, setComment] = React.useState('');
  const [who, setWho] = React.useState({ name: '', email: '' });
  const [done, setDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [bad, setBad] = React.useState<string | null>(null);
  React.useEffect(() => {
    apiRequest<PublicFeedback>('GET', path).then(
      (x) => {
        setF(x);
        setScore(x.score);
        setComment(x.comment);
        setDone(x.score !== null);
      },
      (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e)),
    );
  }, [path]);
  if (!f)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error === 'gone' ? 'This page was not found' : undefined}
          description={
            error === 'gone' ? 'Check that you have the whole link.' : (error ?? undefined)
          }
        />
      </div>
    );
  const csat = f.question === 'csat';
  const send = async () => {
    if (score === null) return setBad('Choose a number first');
    const ok = AnswerFeedbackSchema.safeParse({ score, comment, ...(f.asksName ? who : {}) });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    setBusy(true);
    setBad(null);
    try {
      setF(await apiRequest<PublicFeedback>('POST', path, { body: ok.data }));
      setDone(true);
    } catch (e) {
      setBad(pageError(e));
    }
    setBusy(false);
  };
  return (
    <ShopShell kind="Feedback" name={f.business.name} logo={f.business.logo} color={f.color}>
      <div
        className="mx-auto max-w-xl rounded-3xl border border-border bg-surface p-6 sm:p-8"
        data-testid="feedback-page"
      >
        {done ? (
          <div className="text-center" role="status">
            <Heart className="mx-auto size-10 text-[var(--shop)]" />
            <h1 className="mt-3 text-h2 text-text">Thank you</h1>
            <p className="mt-1 whitespace-pre-wrap text-body text-text-muted">
              {f.thanks || `${f.business.name} reads every answer.`}
            </p>
            {f.canAnswer && !f.asksName ? (
              <Button variant="ghost" className="mt-4" onClick={() => setDone(false)}>
                Change my answer
              </Button>
            ) : null}
          </div>
        ) : !f.canAnswer ? (
          <StateView
            state="empty"
            title="This can’t be answered any more"
            description="Please write to the business instead."
          />
        ) : (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div>
              <h1 className="text-h2 text-text">
                {csat ? 'How satisfied were you?' : `Would you recommend ${f.business.name}?`}
              </h1>
              {f.what && !f.asksName ? (
                <p className="mt-1 text-label text-text-muted">{f.what}</p>
              ) : null}
              {f.intro ? (
                <p className="mt-2 whitespace-pre-wrap text-body text-text">{f.intro}</p>
              ) : null}
            </div>
            <fieldset>
              <legend className="sr-only">
                {csat ? 'From 1, very bad, to 5, very good' : 'From 0, never, to 10, certainly'}
              </legend>
              <div className={cn('flex flex-wrap', csat ? 'justify-center gap-2' : 'gap-1.5')}>
                {(csat ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((x) => (
                  <label key={x} className="cursor-pointer">
                    <input
                      type="radio"
                      name="score"
                      className="peer sr-only"
                      checked={score === x}
                      aria-label={csat ? `${x} of 5, ${FACES[x - 1]}` : `${x} of 10`}
                      onChange={() => setScore(x)}
                    />
                    <span
                      className={cn(
                        'grid place-items-center rounded-xl peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--shop)]',
                        csat
                          ? 'size-12'
                          : cn(
                              'size-11 border text-label font-semibold',
                              score === x
                                ? 'border-transparent bg-[var(--shop)] text-[var(--shop-on)]'
                                : 'border-border text-text',
                            ),
                      )}
                    >
                      {csat ? (
                        <Star
                          className={cn(
                            'size-9',
                            score !== null && x <= score
                              ? 'fill-[var(--shop)] text-[var(--shop)]'
                              : 'text-border-strong',
                          )}
                        />
                      ) : (
                        x
                      )}
                    </span>
                  </label>
                ))}
              </div>
              <p
                className={cn(
                  'mt-2 text-meta text-text-subtle',
                  csat ? 'text-center' : 'flex justify-between',
                )}
              >
                {csat ? (
                  score ? (
                    FACES[score - 1]
                  ) : (
                    'Choose 1 to 5 stars'
                  )
                ) : (
                  <>
                    <span>Never</span>
                    <span>Certainly</span>
                  </>
                )}
              </p>
            </fieldset>
            <Field label="Tell us more" htmlFor="f-comment" hint="Optional">
              <Textarea
                id="f-comment"
                rows={4}
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </Field>
            {f.asksName ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" htmlFor="f-name" hint="Optional">
                  <Input
                    id="f-name"
                    autoComplete="name"
                    maxLength={120}
                    value={who.name}
                    onChange={(e) => setWho({ ...who, name: e.target.value })}
                  />
                </Field>
                <Field label="Email" htmlFor="f-email" hint="Optional, if you want an answer">
                  <Input
                    id="f-email"
                    type="email"
                    autoComplete="email"
                    value={who.email}
                    onChange={(e) => setWho({ ...who, email: e.target.value })}
                  />
                </Field>
              </div>
            ) : null}
            {bad ? (
              <p role="alert" className="text-label text-danger">
                {bad}
              </p>
            ) : null}
            <ShopButton type="submit" disabled={busy} className="w-full">
              Send
            </ShopButton>
          </form>
        )}
      </div>
    </ShopShell>
  );
}
