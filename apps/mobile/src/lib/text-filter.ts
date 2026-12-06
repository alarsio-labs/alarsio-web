import { useMemo, useState } from 'react';

/** A list shorter than this fits on one screen, so it shows no search box. */
export const SEARCH_MIN = 6;

const EMPTY: never[] = [];

/** Keeps items where every word typed appears in one of their fields. Case does not matter. */
export function filterByText<T>(items: readonly T[], query: string, fields: (item: T) => (string | null | undefined)[]): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const text = fields(item).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export interface TextFilter<T> {
  query: string;
  setQuery: (query: string) => void;
  shown: T[];
  /** False for a short list: the screen hides the search box. */
  searchable: boolean;
  noMatch: boolean;
}

/** `fields` must be a stable function (declare it outside the component). */
export function useTextFilter<T>(items: readonly T[] | undefined, fields: (item: T) => (string | null | undefined)[]): TextFilter<T> {
  const [query, setQuery] = useState('');
  const all = items ?? EMPTY;
  const shown = useMemo(() => filterByText(all, query, fields), [all, query, fields]);
  return { query, setQuery, shown, searchable: all.length >= SEARCH_MIN, noMatch: all.length > 0 && shown.length === 0 };
}
