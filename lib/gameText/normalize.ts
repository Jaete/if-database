/**
 * Cleans pasted text before it is saved. Only characters and known BBCode
 * change; running it twice changes nothing more. `•` is kept: the parser
 * already reads it as a list.
 */
import { fromBbcode } from './bbcode';

export function normalize(raw: string): string {
  const text = raw
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    // Indentation tabs make a sublist; elsewhere a tab is just a space.
    .replace(/^[ \t]+/gm, (indent) => indent.replace(/\t/g, '  '))
    .replace(/\t/g, ' ');
  return fromBbcode(text);
}

const paragraphs = (value: string) =>
  value
    .split(/\n[ \t]*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n\n');

/**
 * What the server will store for a text of the screen, for the preview.
 * `asParagraphs` for the fields kept as a list of paragraphs.
 */
export const asSaved = (value: string, asParagraphs = false): string =>
  asParagraphs ? paragraphs(normalize(value)) : normalize(value).trim();
