import { optionRequiredLevel } from './talentRequirement';
import { requiredLevel } from './talentPrerequisite';

/**
 * Pré-requisito de talento: quem o trava e por quê. Puro (sem banco, sem
 * React), usado pelo servidor e pela ficha.
 *
 * Um talento com pré-requisito não cumprido APARECE, mas não se escolhe. Só
 * travam o nível (de classe ou de personagem) e o talento exigido: atributo,
 * perícia, BBA, graduação e nível de conjurador a ficha não confere, então o
 * texto só informa.
 */

const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const singular = (w: string) =>
  w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w;

const stripParens = (s: string) => s.replace(/\([^)]*\)/g, ' ');

/** Palavras sem acento, caixa nem plural; "(Terra)" não conta. */
export const nameTokens = (s: string): string[] =>
  fold(stripParens(s))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(singular);

/** A chave de comparação de um nome de talento. */
export const talentNameKey = (s: string): string => nameTokens(s).join(' ');

export interface IKnownTalentNames {
  byFirst: Map<string, { tokens: string[]; name: string }[]>;
}

/** Os nomes de talento que o pré-requisito pode citar. */
export function buildKnownTalentNames(
  names: readonly string[]
): IKnownTalentNames {
  const byFirst: IKnownTalentNames['byFirst'] = new Map();
  const seen = new Set<string>();
  for (const name of names) {
    // "Pontaria: Saque Rápido" (lista: talento) também é citado só por
    // "Saque Rápido" nos pré-requisitos.
    const variants = [
      name,
      ...(name.includes(':') ? [name.split(':').pop()!] : []),
    ];
    for (const variant of variants) {
      const tokens = nameTokens(variant);
      const key = `${tokens.join(' ')}|${name}`;
      if (tokens.length === 0 || seen.has(key)) continue;
      seen.add(key);
      const list = byFirst.get(tokens[0]) ?? [];
      list.push({ tokens, name });
      byFirst.set(tokens[0], list);
    }
  }
  for (const list of byFirst.values()) {
    list.sort((a, b) => b.tokens.length - a.tokens.length);
  }
  return { byFirst };
}

interface IMatch {
  name: string;
  start: number;
  end: number;
}

const findMatches = (tokens: string[], known: IKnownTalentNames): IMatch[] => {
  const matches: IMatch[] = [];
  let i = 0;
  while (i < tokens.length) {
    const hit = known.byFirst
      .get(tokens[i])
      ?.find((c) => c.tokens.every((t, k) => tokens[i + k] === t));
    if (hit) {
      matches.push({ name: hit.name, start: i, end: i + hit.tokens.length });
      i += hit.tokens.length;
    } else i += 1;
  }
  return matches;
};

export interface IParsedTalentRequirement {
  /** E entre os grupos; dentro de um grupo, "ou". Só nomes que existem. */
  groups: string[][];
  /** Pedaços que citam "talento" mas nenhum nome conhecido: só informam. */
  unresolved: string[];
  /** Pedaços de nível ("Atirador 4"). */
  level: string[];
  /** Atributo, perícia, característica de classe e afins: só informam. */
  other: string[];
}

type Piece =
  | { kind: 'talent'; groups: string[][]; bare: boolean; orJoined: boolean }
  | { kind: 'unresolved' | 'other'; text: string };

// "Talento ou característica X", "magia ou talento Y": o talento é uma das
// origens possíveis, e a ficha não sabe das outras.
const OTHER_ORIGIN =
  /\b(?:caracteristica|habilidade|magia|recurso)\b.*\bou\b|\bou\s+(?:caracteristica|habilidade|magia|recurso)\b/;

function classifyPiece(text: string, known: IKnownTalentNames): Piece {
  const tokens = nameTokens(text);
  if (tokens.length === 0) return { kind: 'other', text };
  const hasKeyword = tokens.includes('talento');
  if (hasKeyword && OTHER_ORIGIN.test(fold(stripParens(text)))) {
    return { kind: 'other', text };
  }
  const matches = findMatches(tokens, known);
  if (matches.length === 0) {
    return { kind: hasKeyword ? 'unresolved' : 'other', text };
  }
  const covered = new Set<number>();
  for (const m of matches) {
    for (let k = m.start; k < m.end; k++) covered.add(k);
  }
  // Sem a palavra "talento", só vale a frase que é inteira nomes de talento.
  if (
    !hasKeyword &&
    !tokens.every((t, k) => covered.has(k) || t === 'ou' || t === 'e')
  ) {
    return { kind: 'other', text };
  }
  const groups: string[][] = [[matches[0].name]];
  let orJoined = false;
  for (let i = 1; i < matches.length; i++) {
    const between = tokens.slice(matches[i - 1].end, matches[i].start);
    if (between.includes('ou')) {
      groups[groups.length - 1].push(matches[i].name);
      orJoined = true;
    } else groups.push([matches[i].name]);
  }
  return { kind: 'talent', groups, bare: !hasKeyword, orJoined };
}

/**
 * Lê o texto de um pré-requisito e separa: talentos exigidos (resolvidos contra
 * `known`), nível e o resto. `classNames` = o nome da classe e seus apelidos,
 * para reconhecer "Atirador 4" como nível.
 *
 * "talentos X e Y" pede os dois; "X ou Y" pede um; "A, B ou C" (só nomes) pede
 * um dos três.
 */
export function parseTalentRequirement(
  text: string | undefined,
  known: IKnownTalentNames,
  classNames: string | readonly string[] = []
): IParsedTalentRequirement {
  const out: IParsedTalentRequirement = {
    groups: [],
    unresolved: [],
    level: [],
    other: [],
  };
  if (!text?.trim()) return out;
  const blocks = text.split(/;|\.(?=\s|$)/);
  for (const block of blocks) {
    const pieces = block
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => classifyPiece(p, known));
    const allBare =
      pieces.length > 1 &&
      pieces.every((p) => p.kind === 'talent' && p.bare) &&
      (pieces[pieces.length - 1] as { orJoined: boolean }).orJoined;
    if (allBare) {
      out.groups.push(
        pieces.flatMap((p) => (p.kind === 'talent' ? p.groups.flat() : []))
      );
      continue;
    }
    for (const piece of pieces) {
      if (piece.kind === 'talent') out.groups.push(...piece.groups);
      else if (piece.kind === 'unresolved') out.unresolved.push(piece.text);
      else if (requiredLevel(piece.text, classNames) > 0) {
        out.level.push(piece.text);
      } else out.other.push(piece.text);
    }
  }
  return out;
}

export interface ILockContext {
  /** O nível que a ficha terá ao pegar o talento. */
  level: number;
  /** O nome da classe, para escrever "Atirador 4". */
  className?: string;
  known: IKnownTalentNames;
  /** Os nomes dos talentos que a ficha já tem. */
  owned: readonly string[];
}

interface ILockable {
  name?: string;
  prerequisites?: string;
  requiredLevel?: number;
}

/**
 * Por que o talento está travado, em fragmentos curtos ("Atirador 4",
 * "talento Saque Rápido"). Vazio = livre. Quem exibe põe o "Requer".
 */
export function talentLockReasons(
  option: ILockable,
  ctx: ILockContext
): string[] {
  const reasons: string[] = [];
  const need = optionRequiredLevel(option, ctx.className);
  if (need > ctx.level) {
    const generic = requiredLevel(option.prerequisites);
    reasons.push(
      generic === need || !ctx.className
        ? `nível ${need}`
        : `${ctx.className} ${need}`
    );
  }
  const { groups } = parseTalentRequirement(
    option.prerequisites,
    ctx.known,
    ctx.className
  );
  const owned = new Set(ctx.owned.map(talentNameKey));
  const self = option.name ? talentNameKey(option.name) : '';
  for (const group of groups) {
    // Um talento não se exige a si mesmo (o nome se repete em outra lista).
    if (group.some((n) => talentNameKey(n) === self)) continue;
    if (group.some((n) => owned.has(talentNameKey(n)))) continue;
    reasons.push(
      group.length === 1
        ? `talento ${group[0]}`
        : `um destes talentos: ${group.join(' ou ')}`
    );
  }
  return reasons;
}
