// Funções PURAS da página de raça 2.0: leitura de textos curtos do cadastro
// (aptidões, deslocamento, raridade) para a tela. Sem React, sem banco.

import type { IRaceProfile } from '@/db/races/race.d';
import type { AttributeKey } from './stats';
import { parseBonusOverride, parseSpeed } from './raceRules';

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Código de três letras e nome de cada atributo. */
export const ATTR_CODE: Record<AttributeKey, string> = {
  str: 'FOR',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};

export const ATTR_NAME: Record<string, string> = {
  FOR: 'Força',
  DES: 'Destreza',
  CON: 'Constituição',
  INT: 'Inteligência',
  SAB: 'Sabedoria',
  CAR: 'Carisma',
};

export interface IAptChip {
  /** Código do atributo; vazio no chip de ponto livre. */
  code?: string;
  value: string;
  free?: boolean;
}

/** "+1 DES e +1 SAB" vira dois chips; texto fora do padrão devolve `null`. */
export function aptPairs(text: string): IAptChip[] | null {
  const parts = text
    .split(/\s+e\s+|,\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const chips: IAptChip[] = [];
  for (const part of parts) {
    const m = /^([+-]\d+)\s+([A-ZÇ]{3})$/.exec(part);
    if (!m) return null;
    chips.push({ code: m[2], value: m[1] });
  }
  return chips.length ? chips : null;
}

/** Os chips de uma correção de aptidão ("DES+1, SAB+1, LIVRE+1"). */
export function overrideChips(override?: string): IAptChip[] {
  const spec = parseBonusOverride(override);
  if (!spec) return [];
  const chips: IAptChip[] = (Object.keys(ATTR_CODE) as AttributeKey[])
    .filter((k) => spec.fixed[k])
    .map((k) => ({ code: ATTR_CODE[k], value: `+${spec.fixed[k]}` }));
  for (const n of spec.free) chips.push({ value: `+${n}`, free: true });
  return chips;
}

const RARITY_LEVELS: Record<string, number> = {
  comum: 1,
  'presenca regional': 2,
  rara: 3,
  extraordinaria: 4,
  unica: 5,
};

/** 1 a 5 para as raridades da escala; `undefined` para texto livre. */
export function rarityLevel(text?: string): number | undefined {
  if (!text) return undefined;
  return RARITY_LEVELS[fold(text).trim()];
}

export const ACCESS_LABEL = {
  convencional: 'Convencional',
  restrito: 'Restrito',
  exclusivo: 'Exclusivo',
} as const;

/**
 * Quem detém o acesso exclusivo: o campo `exclusiveOf` do perfil e, nas raças
 * ainda sem ele, o texto "Exclusivo de Fulano" do fato "Acesso".
 */
export function exclusiveOf(
  profile: Pick<IRaceProfile, 'exclusiveOf' | 'facts'>
): string | undefined {
  const own = profile.exclusiveOf?.trim();
  if (own) return own;
  const fact = profile.facts?.find((f) => fold(f.label) === 'acesso');
  return /exclusivo de\s+(.+)$/i.exec(fact?.value ?? '')?.[1]?.trim();
}

/** Fatos da ficha sem os que a ficha já mostra em campo próprio. */
export function visibleFacts(
  facts: { label: string; value: string }[] | undefined,
  hidden: readonly string[] = []
) {
  const skip = ['acesso', ...hidden.map(fold)];
  return (facts ?? []).filter(
    (f) => !skip.some((label) => fold(f.label).startsWith(label))
  );
}

export interface ISpeedLabels {
  land?: string;
  air?: string;
  swim?: string;
}

const meters = (n?: number) =>
  n === undefined ? undefined : `${String(n).replace('.', ',')} m`;

export function speedLabels(text?: string): ISpeedLabels {
  if (!text) return {};
  const s = parseSpeed(text);
  return { land: meters(s.walk), air: meters(s.fly), swim: meters(s.swim) };
}

export type DescBlock =
  { type: 'p'; text: string } | { type: 'ul'; items: string[] };

/** Parágrafos por linha em branco; linhas "- " viram lista. */
export function descBlocks(text: string): DescBlock[] {
  const out: DescBlock[] = [];
  for (const raw of text.split(/\n\s*\n/)) {
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const head = lines.filter((l) => !l.startsWith('- ')).join(' ');
    const items = lines
      .filter((l) => l.startsWith('- '))
      .map((l) => l.slice(2));
    if (head) out.push({ type: 'p', text: head });
    if (items.length) out.push({ type: 'ul', items });
  }
  return out;
}

const foldWords = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * 'Aptidões Raciais' (e as evolutivas 'Aptidões Sublimes' e 'Aptidões
 * Estelares') é o pacote informativo de bônus de atributo da raça 2.0, gravado
 * como uma habilidade (por nome). Não é habilidade de personagem: fica fora da
 * Herança Híbrida, do Sangue Forte e da lista da ficha.
 */
export const isRacialAptitudeTrait = (trait: { name?: string }) =>
  ['aptidoes raciais', 'aptidoes sublimes', 'aptidoes estelares'].includes(
    foldWords(trait.name ?? '')
  );

/**
 * A habilidade manda escolher UMA opção na criação do personagem (Sopro
 * Ancestral, Herança Deformada). Exige opções E o rótulo "Criação do
 * personagem" em `meta.choice`: uma escolha por uso (Chamado da Constelação,
 * sem `meta.choice`) não é pendência de criação.
 */
export const isCreationChoiceTrait = (trait: {
  options?: unknown[];
  meta?: { choice?: string };
}) =>
  (trait.options?.length ?? 0) > 0 &&
  foldWords(trait.meta?.choice ?? '').includes('criacao');

/** Raça cuja tabela de aptidões lista as sub-raças. */
export const isSubraceTable = (head: string[]) =>
  /^sub-?ra[cç]a/i.test(head[0] ?? '');

/** Chips de aptidão no formato que `RaceChips` desenha. */
export const toAbilityChips = (chips: IAptChip[]) =>
  chips.map((c) =>
    c.code
      ? { label: `${c.code} ${c.value}`, kind: 'fixed' as const }
      : { label: `${c.value} livre`, kind: 'free' as const }
  );
