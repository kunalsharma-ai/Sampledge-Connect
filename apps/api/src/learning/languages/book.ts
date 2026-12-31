import {
  LU_LEVELS,
  luId,
  type LuData,
  type LuGrammarView,
  type LuHear,
  type LuKind,
  type LuLanguage,
  type LuLevel,
  type LuReadingView,
  type LuSentenceView,
  type LuTalkView,
  type LuTexts,
  type LuWordView,
} from '@sampledge/contracts';

/**
 * Everything members can see, as it was published, and how it reads for somebody who speaks `base`.
 * Pure: the service fills it from the database (docs/language-universe.md → What members see).
 */
export interface Live<K extends LuKind = LuKind> {
  id: string;
  lang: string;
  kind: K;
  key: string;
  level: LuLevel;
  data: LuData<K>;
  /** Shown before somebody checked it. */
  beta?: boolean;
}
export interface Lesson {
  key: string;
  id: string;
  unit: number;
  data: LuData<'lesson'>;
}
export interface Course {
  lang: string;
  level: LuLevel;
  data: LuData<'course'>;
  units: { title: LuTexts; lessons: Lesson[] }[];
  /** In the order they are learned. */
  lessons: Lesson[];
  bases: string[];
  /** Something in it was not checked yet. */
  beta: boolean;
}

export const tell = (t: LuTexts | undefined, base: string) => t?.[base] ?? t?.en ?? '';

export class Book {
  private readonly all = new Map<string, Live>();
  private readonly courses = new Map<string, Course>();

  constructor(
    entries: Live[],
    readonly languages: LuLanguage[],
    private readonly voices: Map<string, LuHear>,
  ) {
    for (const e of entries) this.all.set(e.id, e);
    for (const e of entries)
      if (e.kind === 'course') {
        const c = this.course(e as Live<'course'>);
        if (c.lessons.length) this.courses.set(`${e.lang}:${e.level}`, c);
      }
  }

  get<K extends LuKind>(lang: string, kind: K, key: string): Live<K> | undefined {
    return this.all.get(luId(lang, kind, key)) as Live<K> | undefined;
  }
  byId = (id: string) => this.all.get(id);
  of<K extends LuKind>(lang: string, kind: K): Live<K>[] {
    return [...this.all.values()].filter((e) => e.lang === lang && e.kind === kind) as Live<K>[];
  }
  language = (code: string) => this.languages.find((l) => l.code === code);
  courseOf = (lang: string, level: LuLevel) => this.courses.get(`${lang}:${level}`);
  levels = (lang: string) =>
    (Object.keys(LU_LEVELS) as LuLevel[]).filter((l) => this.courses.has(`${lang}:${l}`));
  open = () => [...new Set([...this.courses.values()].map((c) => c.lang))];
  beta = (lang: string) => this.coursesWith(lang).some((c) => c.beta);
  /** Every language the meanings of a whole course exist in. */
  bases = (lang: string) => [
    ...new Set(this.levels(lang).flatMap((l) => this.courseOf(lang, l)!.bases)),
  ];
  coursesWith = (lang: string) => this.levels(lang).map((l) => this.courseOf(lang, l)!);
  lesson(lang: string, key: string): { course: Course; lesson: Lesson; at: number } | null {
    for (const course of this.coursesWith(lang)) {
      const at = course.lessons.findIndex((l) => l.key === key);
      if (at >= 0) return { course, lesson: course.lessons[at]!, at };
    }
    return null;
  }

  /** Only lessons that are out and complete; a unit without any is left away. */
  private course(e: Live<'course'>): Course {
    const has = (kind: LuKind, key: string | null) => !key || !!this.get(e.lang, kind, key);
    const units = e.data.units
      .map((u, unit) => ({
        title: u.title,
        lessons: u.lessons.flatMap((key): Lesson[] => {
          const l = this.get(e.lang, 'lesson', key);
          const whole =
            l &&
            l.data.words.every((k) => has('word', k)) &&
            l.data.sentences.every((k) => has('sentence', k)) &&
            has('grammar', l.data.grammar) &&
            has('talk', l.data.talk) &&
            has('reading', l.data.reading);
          return whole ? [{ key, id: l.id, unit, data: l.data }] : [];
        }),
      }))
      .filter((u) => u.lessons.length);
    const lessons = units.flatMap((u) => u.lessons);
    const bases = this.languages
      .map((l) => l.code)
      .filter(
        (b) =>
          b !== e.lang &&
          lessons.every(({ data }) =>
            [
              ...data.words.map((k) => this.get(e.lang, 'word', k)!),
              ...data.sentences.map((k) => this.get(e.lang, 'sentence', k)!),
            ].every((x) => !!this.meaningIn(x, b)),
          ),
      );
    const beta = [...this.all.values()].some((x) => x.beta && x.lang === e.lang && x.level === e.level); // prettier-ignore
    return { lang: e.lang, level: e.level, data: e.data, units, lessons, bases, beta };
  }

  /** Written for this language, or taken from the entry with the same meaning in it. */
  private meaningIn(e: Live<'word' | 'sentence'>, base: string): string {
    return e.data.mean[base] ?? this.get(base, e.kind, e.key)?.data.text ?? '';
  }
  mean = (e: Live<'word' | 'sentence'>, base: string) =>
    this.meaningIn(e, base) || this.meaningIn(e, 'en');

  hear = (id: string) => this.voices.get(id) ?? null;

  word(e: Live<'word'>, base: string): LuWordView {
    const d = e.data;
    return {
      id: e.id,
      text: d.text,
      mean: this.mean(e, base),
      type: d.type,
      topic: d.topic,
      ...(d.gender ? { gender: d.gender } : {}),
      tone: d.tone,
      ipa: d.ipa,
      sound: tell(d.sound, base),
      when: tell(d.when, base),
      example: d.example ? { text: d.example.text, mean: tell(d.example.mean, base) } : null,
      hear: this.hear(e.id),
    };
  }
  sentence(e: Live<'sentence'>, base: string): LuSentenceView {
    const d = e.data;
    return { id: e.id, text: d.text, mean: this.mean(e, base), sound: tell(d.sound, base), tone: d.tone, hear: this.hear(e.id) }; // prettier-ignore
  }
  grammar(e: Live<'grammar'>, base: string): LuGrammarView {
    const d = e.data;
    return {
      id: e.id,
      title: tell(d.title, base),
      text: tell(d.text, base),
      parts: d.parts.map((p) => ({
        title: tell(p.title, base),
        text: tell(p.text, base),
        examples: p.examples.map((x) => ({ text: x.text, mean: tell(x.mean, base) })),
      })),
      watch: tell(d.watch, base),
      english: base !== 'en' && !d.text[base],
    };
  }
  reading(e: Live<'reading'>, base: string): LuReadingView {
    return {
      id: e.id,
      title: tell(e.data.title, base),
      lines: e.data.lines.map((l) => ({ ...(l.who ? { who: l.who } : {}), text: l.text, mean: tell(l.mean, base) })), // prettier-ignore
    };
  }
  talk(e: Live<'talk'>, base: string): LuTalkView {
    const d = e.data;
    return {
      id: e.id,
      title: tell(d.title, base),
      scene: tell(d.scene, base),
      art: d.art,
      roles: d.roles,
      // The right line stands first or second by its place, not always on top.
      lines: d.lines.map((l, i) => ({
        who: l.who,
        text: l.text,
        mean: tell(l.mean, base),
        opts: (i * 7 + l.text.length) % 2 ? [l.not, l.text] : [l.text, l.not],
      })),
    };
  }
}
