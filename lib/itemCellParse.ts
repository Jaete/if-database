/**
 * Leitura de células de tabelas de itens do fórum (preço, tier, disponibilidade).
 * Puro: o importador (`services/itemTopic.service`) e a inferência de colunas
 * (`lib/itemColumnInfer`) leem a célula pelas mesmas regras.
 */

export type ItemTier = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export const EMPTY_CELL = /^[-–—\s]*$/;

export function parsePrice(raw: string): number | null {
  const text = raw.replace(/gil/gi, '').trim();
  if (EMPTY_CELL.test(text)) return null;
  // "." e "," são separadores de milhar ("6,600", "13.500").
  const digits = text.replace(/[.,\s]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) : null;
}

export function parseAvailability(raw: string): number | null {
  const m = raw.match(/(\d+)\s*%/);
  return m ? Number(m[1]) : null;
}

export const NUMERIC_TIERS: ItemTier[] = [
  'F',
  'E',
  'D',
  'C',
  'B',
  'A',
  'S',
  'S',
];

/**
 * Letras F…S ficam como estão. Rank numérico (loja de itens) vira letra, onde
 * menor é pior: 1→F … 6→A, 7→S, 8→S. O número original vai em `tierRaw`.
 */
export function parseTier(
  raw: string
): { tier: ItemTier | null; tierRaw: number | null } | null {
  const text = raw.trim();
  if (EMPTY_CELL.test(text)) return { tier: null, tierRaw: null };
  if (/^(?:SSS|SS|[FEDCBAS])$/i.test(text)) {
    return { tier: text.toUpperCase() as ItemTier, tierRaw: null };
  }
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    const tier = NUMERIC_TIERS[n - 1];
    return tier ? { tier, tierRaw: n } : null;
  }
  return null;
}
