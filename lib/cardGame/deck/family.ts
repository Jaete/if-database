// Monster types come from the bestiary with mixed casing, typos and notes in
// parentheses; this is only how the deck builder shows and searches them.
const TYPOS: Record<string, string> = { monstrosidade: 'monstruosidade' };

export const displayFamily = (raw: string): string => {
  const base = raw
    .replace(/\(.*?\)/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pt-BR');
  const fixed = TYPOS[base] ?? base;
  return fixed.charAt(0).toLocaleUpperCase('pt-BR') + fixed.slice(1);
};
