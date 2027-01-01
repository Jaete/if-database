import { createContext, type ReactNode } from 'react';

/** Turns a run of plain text into nodes; `rest` renders what it leaves. */
export type TTextLink = (
  text: string,
  rest: (text: string) => ReactNode
) => ReactNode;

/** Set by a page to link words in every game text under it. */
export const TextLinkContext = createContext<TTextLink | null>(null);
