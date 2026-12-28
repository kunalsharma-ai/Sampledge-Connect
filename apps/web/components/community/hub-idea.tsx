'use client';
import * as React from 'react';
import { MessageSquareReply, ThumbsUp } from 'lucide-react';
import { HUB_IDEA_STATES, type HubIdeaState, type HubPost } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Textarea, cn } from '@sampledge/ui';
import { useHubActions, type HubFocus } from '@/lib/community-hub';
import { selectClass } from '../workspace/work-ui';
import { Field } from './hub-channel-form';
import { count, useRun } from './hub-ui';

/** On an idea's card: its votes, what came of it, and the answer. */
export function IdeaBlock({
  post,
  go,
  onChange,
}: {
  post: HubPost;
  go: (f: HubFocus) => void;
  onChange: (id: string, p: HubPost) => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const [busy, setBusy] = React.useState(false);
  const [answering, setAnswering] = React.useState(false);
  const i = post.idea;
  if (!i) return null;
  const votes = (
    <>
      <ThumbsUp className="size-4" aria-hidden /> {count(i.votes, 'vote')}
    </>
  );
  const look = 'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-label';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {i.canVote ? (
          <button
            type="button"
            aria-pressed={i.voted}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await run(
                act
                  .engage(post.postId, { vote: i.voted ? [] : [0] })
                  .then((p) => p && onChange(p.postId, p)),
                'Couldn’t vote',
              );
              setBusy(false);
            }}
            className={cn(
              look,
              i.voted
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text hover:border-accent',
            )}
          >
            {votes}
          </button>
        ) : (
          <span className={cn(look, 'border-transparent bg-surface-raised text-text')}>
            {votes}
          </span>
        )}
        {i.state === 'new' ? null : (
          <span className="inline-flex h-9 items-center rounded-full bg-accent-soft px-3.5 text-label text-text">
            {HUB_IDEA_STATES.find((s) => s.id === i.state)!.label}
          </span>
        )}
        {i.canAnswer ? (
          <Button size="sm" variant="ghost" onClick={() => setAnswering(true)}>
            <MessageSquareReply /> {i.answer || i.state !== 'new' ? 'Change the answer' : 'Answer'}
          </Button>
        ) : null}
      </div>
      {i.answer ? (
        <p className="rounded-xl bg-surface-raised px-3 py-2 text-label font-normal text-text">
          {i.answer}
        </p>
      ) : null}
      {i.campaign ? (
        <button
          type="button"
          onClick={() => go({ view: 'campaign', campaignId: i.campaignId })}
          className="min-h-6 text-left text-meta text-text-muted hover:underline"
        >
          For the campaign “{i.campaign}”
        </button>
      ) : null}
      {answering ? (
        <AnswerDialog post={post} onClose={() => setAnswering(false)} onChange={onChange} />
      ) : null}
    </div>
  );
}

function AnswerDialog({
  post,
  onClose,
  onChange,
}: {
  post: HubPost;
  onClose: () => void;
  onChange: (id: string, p: HubPost) => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const [state, setState] = React.useState<HubIdeaState>(post.idea!.state);
  const [answer, setAnswer] = React.useState(post.idea!.answer);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Answer this idea" description={`${post.author.name} is told.`}>
        <div className="space-y-3">
          <Field label="What happens with it">
            <select
              className={selectClass}
              value={state}
              onChange={(e) => setState(e.target.value as HubIdeaState)}
            >
              {HUB_IDEA_STATES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Your answer (optional)">
            <Textarea
              rows={3}
              maxLength={500}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await run(
                act.answerIdea(post.postId, { state, answer }).then((p) => onChange(p.postId, p)),
                'Couldn’t save the answer',
                'Saved',
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
