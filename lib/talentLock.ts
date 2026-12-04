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

/**
 * As chaves pelas quais um nome de talento é citado: ele inteiro e, em
 * "Pontaria: Saque Rápido", só "Saque Rápido" (como os pré-requisitos o citam).
 */
export const talentNameKeys = (name: string): string[] => {
  const keys = [talentNameKey(name)];
  if (name.includes(':')) keys.push(talentNameKey(name.split(':').pop()!));
  return keys.filter(Boolean);
};

/**
 * Os talentos que a ficha possui para fins de pré-requisito: os escolhidos mais
 * os CONCEDIDOS (um só conjunto, para toda trava e todo "já possui"). O que a
 * origem manda "tratar como se tivesse" também conta; "ganha os benefícios de
 * X" nunca chega aqui, porque não é concessão.
 */
export const ownedTalentNames = (
  talents: readonly { name: string }[],
  granted: readonly { name: string }[] = []
): string[] => [
  ...new Set([...talents.map((t) => t.name), ...granted.map((g) => g.name)]),
];

/**
 * A concessão que já entrega ESTE talento (o "já possui"). "Tratado como se
 * tivesse" fica de fora: só vale para pré-requisito, e a jogadora ainda pode
 * pegar o talento de verdade.
 */
export function grantedOwning<
  G extends { key?: string; name: string; treatAs?: boolean },
>(granted: readonly G[], option: { key: string; name: string }): G | undefined {
  const keys = talentNameKeys(option.name);
  return granted.find(
    (g) =>
      !g.treatAs &&
      (g.key === option.key ||
        talentNameKeys(g.name).some((k) => keys.includes(k)))
  );
}

export interface IKnownTalentNames {
  byFirst: Map<string, { tokens: string[]; name: string; exact: boolean }[]>;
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
      const exact = variant === name;
      const tokens = nameTokens(variant);
      const key = `${tokens.join(' ')}|${name}`;
      if (tokens.length === 0 || seen.has(key)) continue;
      seen.add(key);
      const list = byFirst.get(tokens[0]) ?? [];
      list.push({ tokens, name, exact });
      byFirst.set(tokens[0], list);
    }
  }
  for (const list of byFirst.values()) {
    // Mesmo tamanho: o nome inteiro vence a variante depois do ":" (assim o
    // talento geral "Saque Rápido" não depende da ordem do catálogo).
    list.sort(
      (a, b) =>
        b.tokens.length - a.tokens.length || Number(b.exact) - Number(a.exact)
    );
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

/**
 * Se o pedaço COMEÇA com uma frase-chave ("poder de fúria Golpe Poderoso"),
 * troca essa frase por "talento": o resto do motor lê o pedaço como "talento
 * Golpe Poderoso". Só vale no começo: "característica de classe Dança Mística"
 * cita o nome de um item sem ser requisito dele.
 */
function rewriteKeyword(text: string, keywords: readonly string[]): string {
  const words = text.trim().split(/\s+/);
  const sorted = keywords
    .map((k) => nameTokens(k))
    .filter((k) => k.length > 0)
    .sort((a, b) => b.length - a.length);
  const tokens = nameTokens(text);
  for (const kt of sorted) {
    if (kt.length > tokens.length || !kt.every((t, i) => tokens[i] === t)) {
      continue;
    }
    let seen = 0;
    let i = 0;
    while (i < words.length && seen < kt.length) {
      seen += nameTokens(words[i]).length;
      i += 1;
    }
    return `talento ${words.slice(i).join(' ')}`.trim();
  }
  return text;
}

function classifyPiece(
  original: string,
  known: IKnownTalentNames,
  keywords: readonly string[] = []
): Piece {
  const text = keywords.length ? rewriteKeyword(original, keywords) : original;
  const tokens = nameTokens(text);
  if (tokens.length === 0) return { kind: 'other', text: original };
  const hasKeyword = tokens.includes('talento');
  if (hasKeyword && OTHER_ORIGIN.test(fold(stripParens(text)))) {
    return { kind: 'other', text: original };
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
    return { kind: 'other', text: original };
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
  classNames: string | readonly string[] = [],
  keywords: readonly string[] = []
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
      .map((p) => classifyPiece(p, known, keywords));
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

// "talento de artilharia Passo do X" → "Passo do X": o nome que o pré-requisito
// cita e que o catálogo não conhece.
const guessName = (piece: string) =>
  piece
    .replace(/^.*?\btalentos?\b/i, '')
    .replace(/\s+antes de\b.*$/i, '')
    .trim()
    .replace(/^ou\s+\S+(?:\s+de\s+classe)?\s+/i, '')
    .replace(/^(?:de|do|da)\s+\S+\s+(?=\S+\s+\S)/i, '')
    .replace(/^(?:avançados?|temporal|de\s+\S+)\s+(?=\S)/i, '')
    // "Furtivo Aprimorado de nível 3": o nível é do pré-requisito, não do nome.
    .replace(/\s+de\s+n[ií]vel\s+\d+\s*$/i, '')
    .trim();

/**
 * Palavras soltas que NÃO são nome de talento: as categorias reais da coleção
 * `talents` (Metacanto, Talento de Combate, Talentos Gerais…), adjetivos que o
 * texto usa para classificar ("talento crítico") e as palavras dos nomes de
 * classe ("talento de Mago Branco" deixa "Branco" para trás). Sem acento, em
 * minúsculas, no singular (`nameTokens`).
 */
const NOT_A_TALENT_WORD = new Set(
  [
    // categorias
    'metacanto metamagia metamagico metamagica tecnologia trabalho equipe',
    // "gerai" é "gerais" já singularizado por `nameTokens`.
    'combate estilo reserva geral gerai critico',
    // classes
    'espadachim arqueiro mago branco monge negro druida cavaleiro trevas',
    'guerreiro tempo dragoon berserker dancarino atirador clerigo geomante',
    'ilusionista bardo ladrao invocador necromante paladino',
  ]
    .join(' ')
    .split(' ')
);

/**
 * Os nomes que um pedaço "talento …" sem nome conhecido exige. Vazio quando é
 * regra de CATEGORIA ("três talentos de metacanto", "talento de técnica de arma
 * de nível 3"): sem nome, não trava, só informa.
 */
export function unresolvedTalentNames(
  piece: string,
  // Palavras a mais que não são nome (ex.: a classe da ficha).
  extraWords: readonly string[] = []
): string[] {
  const name = guessName(piece).trim();
  if (!/^[A-ZÀ-Þ]/.test(name)) return [];
  const extra = new Set(extraWords.flatMap(nameTokens));
  return name
    .split(/\s+ou\s+/)
    .map((n) => n.trim())
    .filter((n) => {
      const tokens = nameTokens(n);
      if (tokens.length === 0) return false;
      return !(
        tokens.length === 1 &&
        (NOT_A_TALENT_WORD.has(tokens[0]) || extra.has(tokens[0]))
      );
    });
}

export interface ILockContext {
  /** O nível que a ficha terá ao pegar o talento. */
  level: number;
  /** O nome da classe, para escrever "Atirador 4". */
  className?: string;
  known: IKnownTalentNames;
  /** Os nomes dos talentos que a ficha já tem. */
  owned: readonly string[];
  /**
   * Frases que, no COMEÇO de um pedaço, valem por "talento" ("poder de fúria
   * Golpe Poderoso"): as listas de escolha da classe citam itens assim.
   */
  keywords?: readonly string[];
  /** O substantivo de um nome no motivo ("poder de fúria"); sem ele, "talento". */
  nounOf?: (name: string) => string;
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
  const parsed = parseTalentRequirement(
    option.prerequisites,
    ctx.known,
    ctx.className,
    ctx.keywords
  );
  const { groups } = parsed;
  const owned = new Set(ctx.owned.flatMap(talentNameKeys));
  const self = option.name ? talentNameKeys(option.name) : [];
  const has = (n: string) => talentNameKeys(n).some((k) => owned.has(k));
  const isSelf = (n: string) => talentNameKeys(n).some((k) => self.includes(k));
  const { nounOf } = ctx;
  const push = (names: string[]) => {
    if (nounOf) {
      const each = (n: string) => `${nounOf(n)} ${n}`;
      reasons.push(
        names.length === 1
          ? each(names[0])
          : `um destes: ${names.map(each).join(' ou ')}`
      );
      return;
    }
    reasons.push(
      names.length === 1
        ? `talento ${names[0]}`
        : `um destes talentos: ${names.join(' ou ')}`
    );
  };
  for (const group of groups) {
    // Um talento não se exige a si mesmo (o nome se repete em outra lista).
    if (group.some(isSelf)) continue;
    if (group.some(has)) continue;
    push(group);
  }
  // Nome que o catálogo não conhece TRAVA também: o talento concedido pode ser
  // criado depois, e a ficha que o tem destrava na hora. Regra de categoria
  // (sem nome) segue só informando.
  for (const piece of parsed.unresolved) {
    const names = unresolvedTalentNames(
      piece,
      ctx.className ? [ctx.className] : []
    );
    if (names.length === 0 || names.some(isSelf) || names.some(has)) continue;
    push(names);
  }
  return reasons;
}
