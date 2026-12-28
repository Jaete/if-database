// Regras PURAS que leem o texto das raças: bônus de atributo, idiomas e a regra
// de sub-raça. Sem banco, sem React: o servidor valida com elas e a tela de
// criação mostra o mesmo cálculo.
//
// O texto do fórum não é um formato, é prosa ("Seu valor de Constituição
// aumenta em +2 e sua força aumenta em 1."). O leitor abaixo cobre as frases
// que existem hoje; o que ele não alcançar a staff corrige no campo de
// correção da raça (`abilityBonusOverride` / `languagesOverride`).

import type { AttributeKey } from './stats';

const KEYS: readonly AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

export interface IBonusSpec {
  /** Bônus fixo por atributo. */
  fixed: Partial<Record<AttributeKey, number>>;
  /** Cada item é um "+N à escolha"; a dona aponta o atributo de cada um. */
  free: number[];
  /**
   * Raça gerenciada (raças 2.0): vale a regra nova de picks (teto +2 somando
   * fixo + à escolha). Sem isto, vale a regra antiga das raças legadas.
   */
  managed?: boolean;
  /**
   * Attributes each free bonus may go to, aligned with `free`; `null` = any.
   * Absent on pure and legacy races.
   */
  allowed?: (AttributeKey[] | null)[];
}

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const ATTR_WORDS: Record<AttributeKey, string[]> = {
  str: ['forca', 'for', 'str'],
  dex: ['destreza', 'dex', 'des'],
  con: ['constituicao', 'con'],
  int: ['inteligencia', 'int'],
  wis: ['sabedoria', 'sab', 'wis'],
  cha: ['carisma', 'car', 'cha'],
};
const ATTR_PATTERN = Object.values(ATTR_WORDS)
  .flat()
  .sort((a, b) => b.length - a.length)
  .join('|');

const attrOf = (word: string): AttributeKey | null => {
  const needle = fold(word);
  for (const key of KEYS) if (ATTR_WORDS[key].includes(needle)) return key;
  return null;
};

const COUNT: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
};
const countOf = (word: string) => COUNT[word] ?? (Number(word) || 0);

const emptySpec = (): IBonusSpec => ({ fixed: {}, free: [] });

/**
 * O incremento de atributo de uma raça ou sub-raça, em `{ fixed, free }`.
 *
 * Só atributos entram: "+1 no modificador de todos os testes de agilidade" da
 * Lapinara é bônus de teste e fica de fora, porque o padrão exige o NOME de um
 * atributo logo depois do "em".
 */
export function parseAbilityIncrease(text?: string | null): IBonusSpec {
  const spec = emptySpec();
  if (!text) return spec;
  let rest = fold(text);

  // Cada padrão consome o trecho que leu, para o seguinte não contá-lo de novo
  // ("bonus de +2 em dex" casaria também com "+2 em dex").
  const take = (re: RegExp, read: (m: RegExpExecArray) => void) => {
    rest = rest.replace(re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpExecArray;
      read(m);
      return ' '.repeat(String(args[0]).length);
    });
  };

  // "Dois de seus valores de habilidade aumentam em 1" /
  // "escolha dois valores de habilidade e adicione 1 ponto em cada".
  take(
    /\b(um|uma|dois|duas|tres|quatro|\d+)\s+(?:de\s+seus\s+)?valores?\s+de\s+(?:habilidade|atributo)s?(?:\s+(?:aumentam?|aumenta)\s+em\s+\+?(\d+))?(?:\s+e\s+adicione\s+(\d+))?/g,
    (m) => {
      const n = countOf(m[1]);
      const amount = Number(m[2] ?? m[3]) || 1;
      for (let i = 0; i < n; i += 1) spec.free.push(amount);
    }
  );
  take(
    new RegExp(
      `\\b(${ATTR_PATTERN})\\s+(?:aumenta|aumentam)\\s+(?:em\\s+)?\\+?(\\d+)`,
      'g'
    ),
    (m) => {
      const key = attrOf(m[1]);
      if (key) spec.fixed[key] = (spec.fixed[key] ?? 0) + Number(m[2]);
    }
  );
  take(
    new RegExp(
      `\\bbonus\\s+de\\s+\\+?(\\d+)\\s+(?:em|de)\\s+(${ATTR_PATTERN})\\b`,
      'g'
    ),
    (m) => {
      const key = attrOf(m[2]);
      if (key) spec.fixed[key] = (spec.fixed[key] ?? 0) + Number(m[1]);
    }
  );
  take(
    new RegExp(`\\+(\\d+)\\s+(?:em|de)\\s+(${ATTR_PATTERN})\\b`, 'g'),
    (m) => {
      const key = attrOf(m[2]);
      if (key) spec.fixed[key] = (spec.fixed[key] ?? 0) + Number(m[1]);
    }
  );
  return spec;
}

/**
 * A correção da staff, em notação curta: `CON+2, FOR+1, LIVRE+1, LIVRE+1`.
 * `NENHUM` é "sem bônus" explícito. Vazio devolve `null` (sem correção).
 */
export function parseBonusOverride(text?: string | null): IBonusSpec | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  const spec = emptySpec();
  if (fold(raw) === 'nenhum') return spec;
  for (const part of raw.split(/[,;\s]+/)) {
    const m = /^([A-Za-zçãõéêíóúÇ]+)\+(\d+)$/.exec(part.trim());
    if (!m) continue;
    const amount = Number(m[2]);
    if (fold(m[1]) === 'livre') spec.free.push(amount);
    else {
      const key = attrOf(m[1]);
      if (key) spec.fixed[key] = (spec.fixed[key] ?? 0) + amount;
    }
  }
  return spec;
}

/** Soma raça e sub-raça. */
export function addBonus(a: IBonusSpec, b: IBonusSpec): IBonusSpec {
  const fixed = { ...a.fixed };
  for (const key of KEYS) {
    if (b.fixed[key]) fixed[key] = (fixed[key] ?? 0) + (b.fixed[key] ?? 0);
  }
  return { fixed, free: [...a.free, ...b.free] };
}

interface IProfile {
  /** "Concede na criação": ver `parseCreationGrants`. */
  creationGrants?: string;
  abilityScoreIncrease?: string;
  abilityBonusOverride?: string;
  languages?: string;
  languagesOverride?: string;
}

/** O bônus de UM perfil: a correção da staff, quando existe, vale no lugar. */
export const bonusOf = (profile?: IProfile | null): IBonusSpec =>
  parseBonusOverride(profile?.abilityBonusOverride) ??
  parseAbilityIncrease(profile?.abilityScoreIncrease);

export interface IRaceRulesInput extends IProfile {
  name: string;
  slug: string;
  managed?: boolean;
  choiceRules?: { kind: string }[];
  baseOnlyTraits?: unknown[];
  /** Linhagens dracônicas: a raça que as tem exige a escolha de uma. */
  lineages?: { slug: string; name?: string }[];
  availability?: { sex?: 'M' | 'F'; note?: string };
  evolutions?: { slug: string; name?: string; access?: string }[];
  subraces: (IProfile & {
    name: string;
    slug: string;
    availability?: { sex?: 'M' | 'F'; note?: string };
  })[];
}

export const isMixed = (race: Pick<IRaceRulesInput, 'choiceRules'>) =>
  (race.choiceRules?.length ?? 0) > 0;

/** The two origins of a point-based mixed race, already resolved. */
export interface IBloodOrigins {
  origins: { race: IRaceRulesInput; subrace?: string; dominant: boolean }[];
}

/**
 * One point per origin, taken from its fixed attributes (none: any attribute;
 * one: that one; more: a pick between them), plus one free point. The dominant
 * origin comes first. An origin still missing its sub-race gives nothing.
 */
export function hybridBonus({ origins }: IBloodOrigins): IBonusSpec {
  const fixed: IBonusSpec['fixed'] = {};
  const free: number[] = [];
  const allowed: (AttributeKey[] | null)[] = [];
  const pick = (keys: AttributeKey[] | null) => {
    free.push(1);
    allowed.push(keys);
  };
  const ordered = [...origins].sort(
    (a, b) => Number(b.dominant) - Number(a.dominant)
  );
  for (const { race, subrace } of ordered) {
    const sub = race.subraces.find((s) => s.slug === subrace);
    if (!sub && race.subraces.length > 0) continue;
    const spec = addBonus(bonusOf(race), bonusOf(sub));
    const keys = KEYS.filter((key) => spec.fixed[key]);
    if (keys.length === 1) fixed[keys[0]] = (fixed[keys[0]] ?? 0) + 1;
    else pick(keys.length === 0 ? null : keys);
  }
  pick(null);
  return { fixed, free, allowed, managed: true };
}

/**
 * O bônus final de atributo da raça escolhida. Raça e sub-raça SOMAM (Elfos +2
 * DES, Elfos comuns +1 SAB; Yokais: dois +1 à escolha mais o fixo da
 * sub-raça).
 *
 * O Mestiço não tem bônus próprio: ele vem das duas origens (`hybridBonus`).
 * Sem elas, nada.
 */
export function raceBonus(
  race: IRaceRulesInput | undefined,
  subraceSlug?: string,
  blood?: IBloodOrigins
): IBonusSpec {
  if (!race) return emptySpec();
  if (isMixed(race)) return blood ? hybridBonus(blood) : emptySpec();
  const sub = subraceSlug
    ? race.subraces.find((s) => s.slug === subraceSlug)
    : undefined;
  return {
    ...addBonus(bonusOf(race), sub ? bonusOf(sub) : emptySpec()),
    ...(race.managed ? { managed: true } : {}),
  };
}

const NAME_OF: Record<AttributeKey, string> = {
  str: 'Força',
  dex: 'Destreza',
  con: 'Constituição',
  int: 'Inteligência',
  wis: 'Sabedoria',
  cha: 'Carisma',
};

/** O bônus em frases que o leitor de texto e as etiquetas da ficha entendem. */
export function describeBonus(spec: IBonusSpec): string[] {
  const out: string[] = [];
  for (const key of KEYS) {
    if (spec.fixed[key]) {
      out.push(`Seu valor de ${NAME_OF[key]} aumenta em +${spec.fixed[key]}.`);
    }
  }
  const open = spec.free.filter((_, i) => !spec.allowed?.[i]);
  if (open.length > 0) {
    const n = open.length;
    const word = ['', 'Um', 'Dois', 'Três', 'Quatro'][n] ?? String(n);
    out.push(`${word} de seus valores de habilidade aumentam em ${open[0]}.`);
  }
  // Worded so that no text reader takes the listed attributes as fixed.
  spec.free.forEach((amount, i) => {
    const keys = spec.allowed?.[i];
    if (keys) {
      out.push(
        `Mais ${amount} ponto à escolha entre ${keys.map((k) => NAME_OF[k]).join(' e ')}.`
      );
    }
  });
  return out;
}

// ── "Concede na criação" ─────────────────────────────────

export type GrantKind =
  | 'skills'
  | 'talents'
  | 'languages'
  | 'versatile'
  | 'fixedSkill';

export interface IGrantEntry {
  kind: GrantKind;
  n: number;
  /** A habilidade racial de onde vem ("Variedade Genética"). */
  label?: string;
  /**
   * Lista fechada da escolha: `pericias:1(Atletismo|Sobrevivência)` só aceita
   * essas perícias; em `versatil` entram também os tipos `ferramenta`,
   * `instrumento` e `idioma`. Ausente = qualquer uma.
   */
  only?: string[];
  /** `fixedSkill`: a perícia que a característica concede, sem escolha. */
  skill?: string;
  /**
   * `fixedSkill`: Especialização EXPRESSA da característica.
   *   - 'always': a característica dá Especialização (Afinidade Mística);
   *   - 'duplicate': dá Especialização se a perícia já vier de outra fonte
   *     independente (Sabedoria da Natureza).
   * Sem isto, a proficiência repetida conta uma vez só (raças 2.0).
   */
  expertise?: 'always' | 'duplicate';
}

export interface IGrantTotals {
  skills: number;
  talents: number;
  languages: number;
  versatile: number;
}

const GRANT_WORDS: Record<string, GrantKind> = {
  pericias: 'skills',
  pericia: 'skills',
  talentos: 'talents',
  talento: 'talents',
  idiomas: 'languages',
  idioma: 'languages',
  versatil: 'versatile',
  versateis: 'versatile',
};

/**
 * "pericias:1=Variedade Genética, talentos:1=Talentosos, idiomas:1,
 * versatil:1=Versatilidade Adaptativa" (campo editável na raça e na sub-raça).
 * Entradas que não se entendem são ignoradas. O que cada uma é:
 *   - pericias: perícias extras, de QUALQUER das 18;
 *   - talentos: talentos GERAIS extras, no nível 1;
 *   - idiomas: idiomas extras;
 *   - versatil: N escolhas entre perícia, kit de ferramenta, instrumento
 *     musical OU idioma.
 */
export function parseCreationGrants(text?: string | null): IGrantEntry[] {
  const out: IGrantEntry[] = [];
  for (const part of (text ?? '').split(',')) {
    // `fixa:Sobrevivência=Nome` (perícia fixa; `+expertise` ou `+duplicada`).
    const fixed =
      /^\s*fixa\s*:\s*([^=+]+?)\s*(?:\+\s*(expertise|duplicada))?\s*(?:=\s*(.+?))?\s*$/i.exec(
        part
      );
    if (fixed) {
      out.push({
        kind: 'fixedSkill',
        n: 1,
        skill: fixed[1].trim(),
        ...(fixed[2]
          ? {
              expertise:
                fold(fixed[2]) === 'expertise'
                  ? ('always' as const)
                  : ('duplicate' as const),
            }
          : {}),
        ...(fixed[3] ? { label: fixed[3] } : {}),
      });
      continue;
    }
    const m =
      /^\s*([A-Za-zÀ-ú]+)\s*:\s*(\d{1,2})\s*(?:\(([^)]*)\))?\s*(?:=\s*(.+?))?\s*$/.exec(
        part
      );
    if (!m) continue;
    const kind = GRANT_WORDS[fold(m[1])];
    const n = Number(m[2]);
    if (!kind || n <= 0) continue;
    const only = (m[3] ?? '')
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean);
    out.push({
      kind,
      n,
      ...(only.length > 0 && (kind === 'skills' || kind === 'versatile')
        ? { only }
        : {}),
      ...(m[4] ? { label: m[4] } : {}),
    });
  }
  return out;
}

export const sumGrants = (entries: IGrantEntry[]): IGrantTotals => {
  const totals: IGrantTotals = {
    skills: 0,
    talents: 0,
    languages: 0,
    versatile: 0,
  };
  // A perícia fixa não é escolha: não entra em nenhum total.
  for (const e of entries) if (e.kind !== 'fixedSkill') totals[e.kind] += e.n;
  return totals;
};

/**
 * O que a raça (e a sub-raça que vale) concede na criação. O Mestiço só tem o
 * próprio bloco, e não herda dos pais.
 */
export function racialGrants(
  race: IRaceRulesInput | undefined,
  subraceSlug?: string
): IGrantEntry[] {
  if (!race) return [];
  const sub =
    !isMixed(race) && subraceSlug
      ? race.subraces.find((s) => s.slug === subraceSlug)
      : undefined;
  return [
    ...parseCreationGrants(race.creationGrants),
    ...parseCreationGrants(sub?.creationGrants),
  ];
}

/** O teto do bônus racial (fixo + à escolha) em um mesmo atributo. */
export const RACIAL_ATTRIBUTE_CAP = 2;

/**
 * O total racial no atributo `key` se o bônus à escolha `index` for para ele:
 * o fixo, mais os outros bônus à escolha já postos ali, mais este.
 */
export function racialTotalIfPicked(
  spec: IBonusSpec,
  picks: readonly string[],
  index: number,
  key: AttributeKey
): number {
  let total = (spec.fixed[key] ?? 0) + (spec.free[index] ?? 0);
  spec.free.forEach((amount, i) => {
    if (i !== index && picks[i] === key) total += amount;
  });
  return total;
}

/** Whether the origin of the free bonus `index` lets it go to `key`. */
export const racialPickAllowed = (
  spec: IBonusSpec,
  index: number,
  key: AttributeKey
): boolean => spec.allowed?.[index]?.includes(key) ?? true;

/**
 * Se o bônus à escolha `index` não pode ir para `key` na regra da raça: teto
 * +2 nas gerenciadas; atributo já usado por outro "à escolha" nas legadas.
 */
export function racialPickBlocked(
  spec: IBonusSpec,
  picks: readonly string[],
  index: number,
  key: AttributeKey
): boolean {
  if (!racialPickAllowed(spec, index, key)) return true;
  if (spec.managed) {
    return racialTotalIfPicked(spec, picks, index, key) > RACIAL_ATTRIBUTE_CAP;
  }
  return picks.some((p, i) => i !== index && p === key);
}

/**
 * Raças gerenciadas: os "+N à escolha" podem repetir o atributo, desde que o
 * total racial (fixo + à escolha) em cada um não passe de +2. Raças legadas:
 * atributos distintos, como sempre foi. Devolve os picks válidos ou uma
 * mensagem do que falta.
 */
export function checkRacialPicks(
  spec: IBonusSpec,
  picks: readonly string[]
): { ok: boolean; complete: boolean; message?: string } {
  if (spec.free.length === 0) {
    return picks.length
      ? {
          ok: false,
          complete: true,
          message: 'Esta raça não tem bônus à escolha.',
        }
      : { ok: true, complete: true };
  }
  // Only the point-based heritage, whose points are placed row by row, lets a
  // point stay unplaced ('') between two placed ones.
  const open = (key: string) => !!spec.allowed && key === '';
  if (picks.some((p) => !open(p) && !KEYS.includes(p as AttributeKey))) {
    return { ok: false, complete: false, message: 'Atributo inválido.' };
  }
  if (picks.length > spec.free.length) {
    return { ok: false, complete: false, message: 'Bônus demais.' };
  }
  const barred = picks.findIndex(
    (key, i) => !open(key) && !racialPickAllowed(spec, i, key as AttributeKey)
  );
  if (barred >= 0) {
    const names = spec.allowed?.[barred]?.map((k) => NAME_OF[k]).join(' ou ');
    return {
      ok: false,
      complete: false,
      message: `Este ponto de ascendência só vai em ${names}.`,
    };
  }
  if (!spec.managed) {
    // Raças legadas: os "à escolha" vão em atributos distintos; o fixo pode
    // somar no mesmo atributo.
    if (new Set(picks).size !== picks.length) {
      return {
        ok: false,
        complete: false,
        message: 'Os bônus à escolha vão em atributos diferentes.',
      };
    }
    return { ok: true, complete: picks.length === spec.free.length };
  }
  const over = picks.findIndex(
    (key, i) =>
      !open(key) &&
      racialTotalIfPicked(spec, picks, i, key as AttributeKey) >
        RACIAL_ATTRIBUTE_CAP
  );
  if (over >= 0) {
    return {
      ok: false,
      complete: false,
      message: `O bônus racial em um atributo não pode passar de +${RACIAL_ATTRIBUTE_CAP}.`,
    };
  }
  return {
    ok: true,
    complete: picks.filter((key) => !open(key)).length === spec.free.length,
  };
}

/** O bônus por atributo depois das escolhas livres. */
export function resolveBonus(
  spec: IBonusSpec,
  picks: readonly string[]
): Record<AttributeKey, number> {
  const out = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  for (const key of KEYS) out[key] = spec.fixed[key] ?? 0;
  spec.free.forEach((amount, i) => {
    const key = picks[i] as AttributeKey | undefined;
    if (key && KEYS.includes(key) && racialPickAllowed(spec, i, key)) {
      out[key] += amount;
    }
  });
  return out;
}

// ── Sub-raça ─────────────────────────────────────────────

export type SubraceRule =
  | { mode: 'none' }
  /** Raça mista: nada de sub-raça, e sim origens. */
  | { mode: 'mixed' }
  /** Há uma variante "comum": é a padrão, e a sub-raça é opcional. */
  | { mode: 'auto'; commonSlug: string }
  /** Sem variante comum, mas com habilidades só da base: "<Raça> comum". */
  | { mode: 'optional'; label: string }
  | { mode: 'required' };

const singular = (name: string) =>
  /as$/i.test(name) ? name.slice(0, -1) : name;

export const isCommonName = (name: string) =>
  /\bcomuns?\s*$/i.test(name.trim());

/**
 * A regra de sub-raça. Genérica: nada aqui cita uma raça pelo nome.
 *   - sem sub-raças: nada a escolher;
 *   - com variante "comum/comuns": ela vale quando a dona não escolhe outra;
 *   - com habilidades só da raça base (Fadas) e sem variante comum: opcional, e
 *     a ausência aparece como "<Raça> comum";
 *   - nos demais casos, a sub-raça é obrigatória.
 */
export function subraceRule(race: IRaceRulesInput): SubraceRule {
  if (isMixed(race)) return { mode: 'mixed' };
  if (race.subraces.length === 0) return { mode: 'none' };
  const common = race.subraces.find((s) => isCommonName(s.name));
  if (common) return { mode: 'auto', commonSlug: common.slug };
  if ((race.baseOnlyTraits?.length ?? 0) > 0) {
    return { mode: 'optional', label: `${singular(race.name)} comum` };
  }
  return { mode: 'required' };
}

/** A sub-raça que vale: a escolhida, ou a variante comum quando é o caso. */
export function effectiveSubrace(
  race: IRaceRulesInput,
  chosen?: string
): string | undefined {
  const rule = subraceRule(race);
  if (chosen && race.subraces.some((s) => s.slug === chosen)) return chosen;
  return rule.mode === 'auto' ? rule.commonSlug : undefined;
}

/** `null` quando a regra de sub-raça está satisfeita. */
export function subraceIssue(
  race: IRaceRulesInput,
  chosen?: string
): string | null {
  const rule = subraceRule(race);
  if (rule.mode === 'required' && !chosen) {
    return `${race.name} exige uma sub-raça.`;
  }
  return null;
}

// ── Idiomas ──────────────────────────────────────────────

const titleCase = (name: string) =>
  name.trim().replace(/^./, (c) => c.toUpperCase());

/** "Você pode falar, ler e escrever Comum e Anão." → ['Comum', 'Anão']. */
export function parseLanguages(text?: string | null): string[] {
  if (!text) return [];
  // Só o que vem depois do último verbo de fala: "falar, ler e escrever X".
  const verb = /(?:escrever|falar|fala|falam|conhece|conhecem|sabe|sabem)\b/gi;
  let from = 0;
  for (let m = verb.exec(text); m; m = verb.exec(text)) {
    from = m.index + m[0].length;
  }
  const names = text
    .slice(from)
    .replace(/[.;:]+$/g, '')
    .split(/,|\be\b|\//i)
    .map((s) => titleCase(s.replace(/[.]/g, '')))
    .filter((s) => s.length > 0 && s.length <= 40);
  return [...new Set(names)];
}

const splitList = (text?: string | null) => [
  ...new Set((text ?? '').split(/[,;]+/).map(titleCase).filter(Boolean)),
];

/** Os idiomas de UM perfil de raça; vazio quando o texto não diz nada. */
export const profileLanguages = (profile?: IProfile | null): string[] => {
  const override = splitList(profile?.languagesOverride);
  return override.length > 0 ? override : parseLanguages(profile?.languages);
};

/**
 * Os idiomas travados da ficha. A sub-raça que diz os seus vale no lugar dos da
 * raça; sem nenhum, Comum. O Mestiço soma os das origens (`hybridLanguages`).
 */
export function raceLanguages(
  race: IRaceRulesInput | undefined,
  subraceSlug: string | undefined
): string[] {
  if (!race) return [];
  const sub = subraceSlug
    ? race.subraces.find((s) => s.slug === subraceSlug)
    : undefined;
  const own = profileLanguages(sub);
  if (own.length > 0) return own;
  const base = profileLanguages(race);
  return base.length > 0 ? base : ['Comum'];
}

// ── Deslocamento ─────────────────────────────────────────

export interface ISpeedSpec {
  walk?: number;
  fly?: number;
  swim?: number;
  climb?: number;
  burrow?: number;
  /** Frases extras sobre o deslocamento ("não é reduzido por armadura pesada"). */
  note?: string;
}

const METERS = /(\d+(?:[.,]\d+)?)\s*metros?/i;

/**
 * "Seu deslocamento base é de 6 metros em terra e 9 metros em voo." →
 * `{ walk: 6, fly: 9 }`. Cada trecho com "N metros" é classificado pelas
 * palavras dele (voo, natação, escalada, escavação; o resto é caminhada, e o
 * primeiro vale); trechos sem número que falam de deslocamento viram `note`.
 * Texto vazio ou sem número devolve `{}`.
 */
export function parseSpeed(text?: string | null): ISpeedSpec {
  const out: ISpeedSpec = {};
  const notes: string[] = [];
  const clauses = (text ?? '')
    .split(/[.;]|\be\b(?=\s*\d)/i)
    .map((c) => c.trim())
    .filter(Boolean);
  for (const clause of clauses) {
    const m = METERS.exec(clause);
    if (!m) {
      if (/deslocamento/i.test(clause)) notes.push(`${clause}.`);
      continue;
    }
    const meters = Number(m[1].replace(',', '.'));
    const f = fold(clause);
    const kind: keyof ISpeedSpec = /\bvo(o|ar)\b|voando/.test(f)
      ? 'fly'
      : /natacao|nadar/.test(f)
        ? 'swim'
        : /escalad/.test(f)
          ? 'climb'
          : /escav/.test(f)
            ? 'burrow'
            : 'walk';
    if (out[kind] === undefined) (out as Record<string, number>)[kind] = meters;
  }
  if (notes.length > 0) out.note = notes.join(' ');
  return out;
}

/** O texto de deslocamento que vale: o da sub-raça, se ela tiver o seu. */
export function effectiveSpeedText(
  race: (IRaceRulesInput & { speed?: string }) | undefined,
  subraceSlug?: string
): string | undefined {
  if (!race) return undefined;
  const sub = subraceSlug
    ? (race.subraces.find((s) => s.slug === subraceSlug) as
        | { speed?: string }
        | undefined)
    : undefined;
  return sub?.speed?.trim() || race.speed?.trim() || undefined;
}

type SpeedMode = Exclude<keyof ISpeedSpec, 'note'>;

const SPEED_GRANT =
  /deslocamento (?:de )?(terrestre|aereo|voo|aquatico|natacao|escalada|escavacao) de (\d+(?:[.,]\d+)?) ?m(?:etros?)?\b/g;

const GRANT_MODE: Record<string, SpeedMode> = {
  terrestre: 'walk',
  aereo: 'fly',
  voo: 'fly',
  aquatico: 'swim',
  natacao: 'swim',
  escalada: 'climb',
  escavacao: 'burrow',
};

/** "Deslocamento de escalada de 6 m" → `[['climb', 6]]`. */
export const speedGrants = (text?: string): [SpeedMode, number][] =>
  [...fold(text ?? '').matchAll(SPEED_GRANT)].map((m) => [
    GRANT_MODE[m[1]],
    Number(m[2].replace(',', '.')),
  ]);

interface ISpeedTrait {
  name: string;
  description?: string;
  options?: { name: string; description?: string }[];
}

/** What a sheet chose that may change its speed. */
export interface ISpeedChoice {
  subrace?: string;
  traitOptions?: {
    ref: { race: string; subrace?: string; name: string };
    option: string;
  }[];
}

/**
 * The speed of a race (or sub-race) plus what its traits say. A sub-race trait
 * only adds a mode the speed text leaves out. In a trait with options, the
 * chosen one sets its modes and takes away the ones the speed text carries on
 * account of another option ("Aviano Terrestre" does not fly). Until the choice
 * is made, the speed text stands.
 */
export function raceSpeed(
  race: (IRaceRulesInput & { speed?: string }) | undefined,
  subraceSlug?: string,
  traitOptions?: ISpeedChoice['traitOptions']
): ISpeedSpec {
  const out = parseSpeed(effectiveSpeedText(race, subraceSlug));
  const sub = subraceSlug
    ? race?.subraces.find((s) => s.slug === subraceSlug)
    : undefined;
  if (!race || !sub) return out;
  for (const trait of (sub as { traits?: ISpeedTrait[] }).traits ?? []) {
    if (!trait.options?.length) {
      for (const [mode, meters] of speedGrants(trait.description)) {
        if (mode !== 'walk') out[mode] ??= meters;
      }
      continue;
    }
    const picked = traitOptions?.find(
      ({ ref }) =>
        ref.race === race.slug &&
        ref.subrace === sub.slug &&
        ref.name === trait.name
    )?.option;
    const chosen = trait.options.find((o) => o.name === picked);
    if (!chosen) continue;
    for (const other of trait.options) {
      if (other === chosen) continue;
      for (const [mode, meters] of speedGrants(other.description)) {
        if (mode !== 'walk' && out[mode] === meters) delete out[mode];
      }
    }
    for (const [mode, meters] of speedGrants(chosen.description)) {
      out[mode] = meters;
    }
  }
  return out;
}

// ── Disponibilidade por sexo ─────────────────────────────

/**
 * Aviso (nunca bloqueio) quando o sexo do personagem não é o que a sub-raça
 * (ou a raça) reserva por regra geral: Leprechauns só masculinos, Lunélis só
 * femininas. O narrador libera exceções com boa história, então isto só vira
 * pendência RECOMENDADA. `null` = nada a avisar (inclusive sem sexo informado).
 */
export function sexIssue(
  race: IRaceRulesInput | undefined,
  subraceSlug: string | undefined,
  sex: 'M' | 'F' | string | undefined
): string | null {
  if (!race || (sex !== 'M' && sex !== 'F')) return null;
  const sub = subraceSlug
    ? race.subraces.find((s) => s.slug === subraceSlug)
    : undefined;
  const rule = sub?.availability?.sex
    ? sub
    : race.availability?.sex
      ? race
      : null;
  const wanted = rule?.availability?.sex;
  if (!rule || !wanted || wanted === sex) return null;
  return `${rule.name} é, por regra geral, disponível só para personagens ${
    wanted === 'M' ? 'masculinos' : 'femininas'
  }. O narrador decide se há exceção.`;
}
