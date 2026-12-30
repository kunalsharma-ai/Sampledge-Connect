'use client';
import * as React from 'react';
import {
  LEARN_GENRES,
  LEARN_NEWS_CATS,
  type LearnBookStart,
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
  story: (id: string, letter?: number) => void;
  book: (id: string) => void;
  read: (id: string, part?: number, at?: number, letter?: number) => void;
  news: (find?: { cat?: LearnNewsCat; q?: string; topic?: string; country?: string }) => void;
  books: (find?: { genre?: LearnGenre; q?: string; author?: string }) => void;
  collection: (id: string) => void;
  mine: (tab?: string) => void;
}
interface Reading extends ReadingWays {
  start: ReturnType<typeof useAsk<LearnNewsStart>>;
  library: ReturnType<typeof useAsk<LearnBookStart>>;
  cat: (id: LearnNewsCat) => string;
  genre: (id: LearnGenre) => string;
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
    genre: (id) => library.data?.genres.find((g) => g.id === id)?.name ?? LEARN_GENRES[id],
  };
  return <ReadingContext.Provider value={value}>{children}</ReadingContext.Provider>;
}
