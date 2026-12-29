import type { ISummonDocWarning } from './types';

/**
 * Warnings with the same section and message share one entry. Nothing is cut:
 * a warning is the only place left for the text it quotes.
 */
export function createReport() {
  const found = new Map<string, ISummonDocWarning & { lines: string[] }>();

  const add = (section: string, message: string, text?: string) => {
    const key = `${section}\n${message}`;
    let warning = found.get(key);
    if (!warning) {
      warning = { section, message, lines: [] };
      found.set(key, warning);
    }
    if (text) warning.lines.push(text);
  };

  const list = (): ISummonDocWarning[] =>
    [...found.values()].map(({ lines, ...warning }) => ({
      ...warning,
      ...(lines.length ? { text: lines.join('\n') } : {}),
    }));

  return { add, list };
}

export type TReport = ReturnType<typeof createReport>;
