/**
 * The 18 subjects of My Learning Hub (docs/learning-hub.md → Subjects): checks what is written in
 * scripts/learning/subjects and makes one file per subject, an index of all facts and readings for
 * the first page. The questions go into the quiz bank (build-bank.mjs, run after this one).
 */
import fs from 'node:fs';
import path from 'node:path';
import { LEARN_SUBJECTS } from '../../packages/contracts/dist/index.js';
import { SUBJECTS } from './subjects/index.mjs';

const out = path.join(process.cwd(), 'apps/web/public/learn/data/subjects');
fs.mkdirSync(out, { recursive: true });
const wrong = [];
const need = (ok, what) => ok || wrong.push(what);
const index = { facts: [], reads: [] };
let bytes = 0;
const save = (name, v) => {
  const t = JSON.stringify(v);
  bytes += t.length;
  fs.writeFileSync(path.join(out, `${name}.json`), t);
};
need(
  SUBJECTS.map((s) => s.id).join() === LEARN_SUBJECTS.map((s) => s.id).join(),
  'The subjects differ from LEARN_SUBJECTS',
);
for (const s of SUBJECTS) {
  const src = (keys, what) => {
    const list = (keys ?? '').split(' ').filter(Boolean);
    need(list.length, `${s.id}: no source for “${what}”`);
    return list.map((k) => {
      need(s.sources[k]?.[1]?.startsWith('https://'), `${s.id}: unknown source ${k}`);
      return s.sources[k];
    });
  };
  const facts = s.facts.map(([title, text, keys], i) => ({
    id: `${s.id}:${i + 1}`,
    title,
    text,
    src: src(keys, title),
  }));
  const reads = s.reads.map((r) => ({ ...r, id: `${s.id}:${r.id}`, s: undefined, src: src(r.s, r.title) })); // prettier-ignore
  const chart = { ...s.chart, s: undefined, src: src(s.chart.s, s.chart.title) };
  need(facts.length >= 6, `${s.id}: too few facts`);
  need(reads.length >= 2 && s.terms.length >= 6, `${s.id}: too few readings or cards`);
  need(s.quiz.length >= 12, `${s.id}: too few questions`);
  for (const [ask, right, bad, why] of s.quiz)
    need(ask && why && bad.length === 3 && new Set([right, ...bad]).size === 4, `${s.id}: ${ask}`);
  need(new Set(s.quiz.map((q) => q[0])).size === s.quiz.length, `${s.id}: a question twice`);
  save(s.id, { id: s.id, facts, reads, terms: s.terms, chart, lab: s.lab });
  index.facts.push(...facts.map((f) => ({ ...f, subject: s.id })));
  index.reads.push(...reads.map((r) => ({ id: r.id, subject: s.id, title: r.title, lead: r.lead, min: r.min }))); // prettier-ignore
}
if (wrong.length) throw new Error(wrong.join('\n'));
save('index', index);
console.log(SUBJECTS.length, 'subjects,', index.facts.length, 'facts,', index.reads.length, 'readings,', SUBJECTS.reduce((n, s) => n + s.quiz.length, 0), 'questions,', Math.round(bytes / 1024), 'KB'); // prettier-ignore
