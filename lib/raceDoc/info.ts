import { clean, fold } from './text';
import type { TWarn } from './types';

export interface ISpeedParts {
  walk?: number;
  fly?: number;
  swim?: number;
}

export interface IInfo {
  access?: 'convencional' | 'restrito' | 'exclusivo';
  rarity?: string;
  size?: string;
  height?: string;
  maturity?: string;
  longevity?: string;
  speed: ISpeedParts;
  facts: { label: string; value: string }[];
  apt?: string;
  origin?: string;
  /** "Sub-raças conhecidas/disponíveis/Sub-raças": the names the doc announces. */
  knownSubs?: string;
  /** "Evoluções conhecidas". */
  knownEvos?: string;
}

/** Rótulos que não viram fact (estrutura do documento, não conteúdo). */
const SKIP_LABELS = new Set(['classificacao', 'raca principal', 'linhagens']);
const SUB_LABELS = new Set([
  'sub-racas conhecidas',
  'sub-racas disponiveis',
  'sub-racas',
]);

/** "9 m — herdado" → undefined (herdado); "1,88 m — modificada" → "1,88 m". */
export function ownValue(
  value: string,
  keepSuffix?: RegExp
): string | undefined {
  const [main, ...rest] = value.split(' — ');
  const suffix = rest.join(' — ');
  if (suffix && /^(referencia )?herdad/.test(fold(suffix))) return undefined;
  if (suffix && keepSuffix?.test(suffix)) return value.trim();
  return main.trim();
}

export function speedKind(label: string, part: string): keyof ISpeedParts {
  if (/a[eé]re|voo/i.test(part)) return 'fly';
  if (/nata[cç]|aqu[aá]t/i.test(part)) return 'swim';
  if (/terrestre/i.test(part)) return 'walk';
  if (/a[eé]reo/i.test(label)) return 'fly';
  if (/nata[cç]|aqu[aá]t/i.test(label)) return 'swim';
  return 'walk';
}

export function readInfo(rows: string[][], warn: TWarn): IInfo {
  const info: IInfo = { speed: {}, facts: [] };
  const seen = new Set<string>();
  for (const [label, rawValue = ''] of rows) {
    const key = fold(label);
    const value = rawValue.trim();
    if (!value) continue;
    if (seen.has(key))
      warn(
        `A linha "${clean(label)}" aparece mais de uma vez na tabela de informações; vale a última.`
      );
    seen.add(key);
    if (SKIP_LABELS.has(key)) continue;
    if (SUB_LABELS.has(key)) {
      info.knownSubs = value;
    } else if (key === 'evolucoes conhecidas') {
      info.knownEvos = value;
    } else if (key === 'raca original') {
      info.origin = value;
    } else if (key === 'aptidoes raciais' || key === 'aptidoes') {
      info.apt = value;
    } else if (key === 'acesso') {
      const f = fold(value);
      const access = f.startsWith('convencional')
        ? 'convencional'
        : f.startsWith('restrito')
          ? 'restrito'
          : f.startsWith('exclusivo')
            ? 'exclusivo'
            : undefined;
      if (!access)
        warn(
          `Acesso não reconhecido: "${value}". Use Convencional, Restrito ou Exclusivo.`
        );
      info.access = access;
      if (access && f !== access) info.facts.push({ label: 'Acesso', value });
    } else if (key === 'raridade') {
      info.rarity = value;
    } else if (
      ['categoria de tamanho', 'tamanho', 'tamanho mecanico'].includes(key)
    ) {
      const own = ownValue(value, /quadrados/i);
      if (own === undefined) continue;
      if (/conforme/i.test(own))
        info.facts.push({ label: 'Tamanho', value: own });
      else info.size = own;
    } else if (key.startsWith('altura')) {
      const own = ownValue(value);
      if (own === undefined) continue;
      if (/conforme/i.test(own))
        info.facts.push({ label: 'Altura', value: own });
      else info.height = own;
    } else if (key.startsWith('maturidade')) {
      const own = ownValue(value);
      if (own !== undefined) info.maturity = own;
    } else if (key === 'longevidade') {
      const own = ownValue(value);
      if (own !== undefined) info.longevity = own;
    } else if (
      key.startsWith('deslocamento') &&
      key !== 'deslocamento e altura'
    ) {
      if (ownValue(value) === undefined) continue;
      // "Nenhum" is an absence, not a fact worth showing.
      if (/^nenhum/i.test(fold(value))) continue;
      // Digging/climbing speeds and per-sub-race values are not the walk/fly base.
      if (
        /escava|escala|trepa|conforme|sub-raca/.test(
          fold(`${label} ${value}`)
        ) ||
        /\p{L}:\s*\d+(?:[.,]\d+)?\s*m\b/u.test(value)
      ) {
        info.facts.push({ label: clean(label), value });
        continue;
      }
      const parts = value.split(/[/;]/).map((p) => ownValue(p.trim()) ?? '');
      let numeric = false;
      for (const part of parts) {
        const m = /(\d+(?:[.,]\d+)?)\s*m\b/.exec(part);
        if (!m) continue;
        numeric = true;
        info.speed[speedKind(label, part)] = Number(m[1].replace(',', '.'));
      }
      if (!numeric) info.facts.push({ label: clean(label), value });
    } else {
      info.facts.push({ label: clean(label), value });
    }
  }
  return info;
}

const meters = (n: number) => `${String(n).replace('.', ',')} metros`;

/** Texto no formato que `parseSpeed` lê, ou undefined quando não há valor. */
export function speedText(parts: ISpeedParts, fallbackWalk?: number) {
  const walk = parts.walk ?? fallbackWalk;
  if (walk === undefined && parts.fly === undefined && parts.swim === undefined)
    return undefined;
  const pieces: string[] = [];
  if (parts.fly === undefined && parts.swim === undefined) {
    return `Seu deslocamento base é de ${meters(walk as number)}.`;
  }
  if (walk !== undefined) pieces.push(`${meters(walk)} em terra`);
  if (parts.fly !== undefined) pieces.push(`${meters(parts.fly)} em voo`);
  if (parts.swim !== undefined) pieces.push(`${meters(parts.swim)} de natação`);
  return `Seu deslocamento base é de ${pieces.join(' e ')}.`;
}
