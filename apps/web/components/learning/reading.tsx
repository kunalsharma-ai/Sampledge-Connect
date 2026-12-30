'use client';
import * as React from 'react';
import {
  LEARN_NEWS_CATS,
  learnAgeName,
  learnBookLangName,
  learnGenreName,
  type LearnBookStart,
  type LearnBookQuery,
  type LearnGenre,
  type LearnNewsCat,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { useAsk } from './ask';

/**
 * What every page of the Knowledge Hub shares (docs/learning-hub.md → Knowledge Hub): how news and
 * books are set up for this person, the names the console gave, and the ways from page to page.
 */
export interface ReadingWays {
  story: (id: string) => void;
  book: (id: string) => void;
  read: (id: string, part?: number, at?: number, letter?: number) => void;
  news: (find?: {
    cat?: LearnNewsCat | 'breaking';
    q?: string;
    topic?: string;
    country?: string;
  }) => void;
  books: (find?: Partial<Pick<LearnBookQuery, 'genre' | 'q' | 'author' | 'lang' | 'region' | 'age' | 'form'>>) => void; // prettier-ignore
  collection: (id: string) => void;
  mine: (tab?: string) => void;
  /** To My Notes; missing where somebody doesn't have that section. */
  notes?: () => void;
}
interface Reading extends ReadingWays {
  start: ReturnType<typeof useAsk<LearnNewsStart>>;
  library: ReturnType<typeof useAsk<LearnBookStart>>;
  cat: (id: LearnNewsCat) => string;
  genre: (id: LearnGenre) => string;
  /** A language in its own letters and in English. */
  lang: (id: string) => readonly [own: string, english: string];
  age: (id: string) => string;
}
const ReadingContext = React.createContext<Reading | null>(null);
export function useReading(): Reading {
  const r = React.useContext(ReadingContext);
  if (!r) throw new Error('useReading needs ReadingRoot');
  return r;
}
export function ReadingRoot({ ways, children }: { ways: ReadingWays; children: React.ReactNode }) {
  const start = useAsk<LearnNewsStart>('news/start');
  const library = useAsk<LearnBookStart>('books/start');
  const value: Reading = {
    ...ways,
    start,
    library,
    cat: (id) => start.data?.cats.find((c) => c.id === id)?.name ?? LEARN_NEWS_CATS[id],
    genre: (id) => library.data?.genres.find((g) => g.id === id)?.name ?? learnGenreName(id),
    lang: (id) => {
      const l = library.data?.langs.find((x) => x.id === id);
      return l ? [l.own, l.name] : learnBookLangName(id);
    },
    age: (id) => library.data?.ages.find((a) => a.id === id)?.name ?? learnAgeName(id),
  };
  return <ReadingContext.Provider value={value}>{children}</ReadingContext.Provider>;
}
