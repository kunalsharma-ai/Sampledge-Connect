'use client';
import * as React from 'react';
import { BookOpenText, Check, CircleHelp, Compass } from 'lucide-react';
import {
  LEARN_PATHS,
  isLearnSubject,
  learnNextLesson,
  learnPathDone,
  type LearnLesson,
  type LearnPath,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { Cheer, LearnPage, Press, Reveal, Ring, Section, Tint, useCategory, useKit } from './kit';
import { ModuleTile } from './learn-ui';
import { useMine } from './me';
import { CertificateButton } from './subjects';

/** Learning Paths (docs/learning-hub.md → Paths): a trail of steps that remembers the place. */
export const pathPart = (p: LearnPath, done: string[] | undefined) =>
  p.lessons.filter((l) => done?.includes(l.id)).length / p.lessons.length;

export function PathCard({ path: p, onOpen }: { path: LearnPath; onOpen: () => void }) {
  const { me } = useMine();
  const c = useCategory(p.look);
  const part = pathPart(p, me.paths[p.id]);
  const n = Math.round(part * p.lessons.length);
  return (
    <Tint palette={c.palette} className="flex h-full">
      <Press tilt onClick={onOpen} className="p-5" data-testid={`learn-path-${p.id}`}>
        <span aria-hidden className="lh-line absolute inset-x-0 top-0 h-1.5" />
        <span className="flex items-center justify-between gap-3">
          <ModuleTile id={p.look} className="size-14" />
          <Ring part={part} size={56} label={`${n} of ${p.lessons.length} steps done`}>
            {part === 1 ? (
              <Check aria-hidden className="lh-text size-6" />
            ) : (
              `${n}/${p.lessons.length}`
            )}
          </Ring>
        </span>
        <span className="mt-4 block text-h3 text-text">
          {isLearnSubject(p.id) ? c.label : p.label}
        </span>
        <span className="mt-1 block text-label font-normal text-text-muted">{p.text}</span>
      </Press>
    </Tint>
  );
}

export function PathsPage({
  onBack,
  onPath,
}: {
  onBack: () => void;
  onPath: (id: string) => void;
}) {
  const { call } = useMine();
  const { categories } = useKit();
  const on = new Set(categories.filter((c) => c.on).map((c) => c.id));
  const parts = [
    ['A journey through each subject', 'Six steps: a quick session, two readings, something to try, one infographic and a quiz', LEARN_PATHS.filter((p) => isLearnSubject(p.id) && on.has(p.id))],
    ['Across the hub', 'Made of its maps, collections and quizzes', LEARN_PATHS.filter((p) => !isLearnSubject(p.id))],
  ] as const; // prettier-ignore
  return (
    <LearnPage
      category="paths"
      onBack={onBack}
      text="Short courses made of the hub’s own pages and quizzes. Go at your own pace; your place is remembered."
    >
      {call ? null : (
        <p className="lh-soft rounded-2xl p-4 text-label text-text">
          Without an account your steps stay on this device, and quiz steps can’t be ticked off.
        </p>
      )}
      {parts.map(([title, text, list]) => (
        <Section key={title} title={title} text={text}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {list.map((p, i) => (
              <Reveal as="li" key={p.id} i={i % 4}>
                <PathCard path={p} onOpen={() => onPath(p.id)} />
              </Reveal>
            ))}
          </ul>
        </Section>
      ))}
      <p className="text-meta font-normal text-text-subtle">
        Journeys are for your own learning. The certificate at the end says that you finished one;
        it is not an accredited qualification.
      </p>
    </LearnPage>
  );
}

const iconOf = (l: LearnLesson) =>
  'quiz' in l.open ? CircleHelp : 'topic' in l.open ? BookOpenText : Compass;
export function PathPage({
  id,
  onBack,
  onStep,
}: {
  id: string;
  onBack: () => void;
  onStep: (path: LearnPath, lesson: LearnLesson) => void;
}) {
  const p = LEARN_PATHS.find((x) => x.id === id) ?? LEARN_PATHS[0]!;
  const { me, call } = useMine();
  const done = me.paths[p.id];
  const next = learnNextLesson(p, done);
  const all = learnPathDone(p, done);
  const c = useCategory(p.look);
  const part = pathPart(p, done);
  return (
    <LearnPage
      category={p.look}
      title={p.label}
      text={p.text}
      onBack={onBack}
      art={
        <div className="flex items-center justify-center gap-5 rounded-3xl bg-white/12 p-6">
          <span className="text-display tabular-nums text-white">{Math.round(part * 100)}%</span>
          <span className="block h-3 flex-1 rounded-full bg-white/20">
            <span
              className="block h-full rounded-full bg-[var(--lh-bright)] transition-[width] duration-1000"
              style={{ width: `${part * 100}%` }}
            />
          </span>
        </div>
      }
      tools={
        next ? (
          <Button
            onClick={() => onStep(p, next)}
            className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
          >
            {part ? 'Go on' : 'Start'}: {next.label}
          </Button>
        ) : undefined
      }
    >
      {all ? (
        <div className="lh-card relative overflow-hidden p-6 text-center">
          <Cheer palette={c.palette} />
          <h2 className="text-h2 text-text">You walked the whole journey</h2>
          <p className="mt-1 text-body text-text-muted">
            Every step stays open, so you can come back to any of them.
          </p>
          {call && me.finished[p.id] ? (
            <div className="mt-4">
              <CertificateButton id={p.id} />
            </div>
          ) : null}
        </div>
      ) : null}
      <ol className="relative space-y-4 pl-16" data-testid="learn-steps">
        <span
          aria-hidden
          className="absolute bottom-6 left-[1.6rem] top-6 w-1 rounded-full bg-border"
        />
        <span
          aria-hidden
          className="lh-line absolute left-[1.6rem] top-6 w-1 rounded-full transition-[height] duration-1000"
          style={{ height: `calc((100% - 3rem) * ${part})` }}
        />
        {p.lessons.map((l, i) => {
          const did = done?.includes(l.id);
          const Icon = iconOf(l);
          return (
            <Reveal as="li" key={l.id} i={i} from="left" className="relative">
              <span
                aria-hidden
                className={cn(
                  'absolute -left-16 top-1/2 flex size-14 -translate-y-1/2 items-center justify-center rounded-full border-4 border-bg',
                  did ? 'lh-fill' : 'bg-surface-raised text-text-muted',
                  l === next && 'ring-2 ring-[var(--lh-accent)]',
                )}
              >
                {did ? <Check className="lh-pop size-6" /> : <Icon className="size-6" />}
              </span>
              <Press onClick={() => onStep(p, l)} className="p-4">
                <span className="block text-body font-semibold text-text">
                  {i + 1}. {l.label}
                  {did ? <span className="sr-only"> (done)</span> : null}
                </span>
                <span className="block text-label font-normal text-text-muted">{l.text}</span>
              </Press>
            </Reveal>
          );
        })}
      </ol>
      <p className="text-meta font-normal text-text-subtle">
        This journey is for your own learning. Its certificate is not an accredited qualification.
      </p>
    </LearnPage>
  );
}
