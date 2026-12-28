// Regras PURAS da criação de ficha (nível 1): compra de pontos, arranjo padrão,
// rolagem 4d6, vida inicial, perícias, gil inicial, conjuração e o que falta
// para enviar. O servidor valida com elas e a tela usa as mesmas funções.
// Sem banco, sem React.

import { modifierOf, spellSaveDC, type AttributeKey } from './stats';
import { sourceKey, sourcesIssue, type ISkillSource } from './skills';
import {
  ATTRIBUTE_CAP,
  ATTRIBUTE_LABELS,
  normalizeFeaturePick,
  type IPlanFeaturePick,
  type IPlanGrant,
} from './levelUp';
import type { IHybridIssue } from './hybrid/rules';
import {
  type IGrantEntry,
  type IGrantTotals,
  checkRacialPicks,
  effectiveSubrace,
  raceBonus,
  resolveBonus,
  sexIssue,
  subraceIssue,
  type IRaceRulesInput,
  type IBloodOrigins,
  type IBonusSpec,
} from './raceRules';
import type { EvolutionBonus } from './crossEvolution';
import { MIXED_PAUSED_MESSAGE } from './hybrid/client';

export const ATTRIBUTES: readonly AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

export type AttributeMethod = 'pointBuy' | 'standardArray' | 'roll';
export type PlayerStatus =
  | 'blank'
  | 'draft'
  | 'submitted'
  | 'returned'
  | 'approved';

export type Base = Partial<Record<AttributeKey, number>>;

// ── Atributos ────────────────────────────────────────────

export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;
const COST: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};

/** Custo em pontos de um valor da compra; `null` fora de 8 a 15. */
export const pointCost = (value: number): number | null =>
  Number.isInteger(value) && value in COST ? COST[value] : null;

/** Pontos gastos; valor fora da faixa devolve `null`. */
export function pointsSpent(base: Base): number | null {
  let sum = 0;
  for (const key of ATTRIBUTES) {
    const cost = pointCost(base[key] ?? POINT_BUY_MIN);
    if (cost === null) return null;
    sum += cost;
  }
  return sum;
}

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

const sameMultiset = (a: number[], b: readonly number[]) =>
  a.length === b.length &&
  [...a]
    .sort((x, y) => x - y)
    .every((v, i) => v === [...b].sort((x, y) => x - y)[i]);

export interface IBaseCheck {
  ok: boolean;
  /** Tudo atribuído e nas regras do método. */
  complete: boolean;
  message?: string;
}

/**
 * Confere os valores base contra o método. Rascunho parcial é válido (a ficha
 * salva aos poucos); `complete` diz se dá para enviar.
 *
 * `rollSums` são os seis totais gravados no servidor: com `roll`, os valores
 * atribuídos só podem ser esses, cada um tantas vezes quanto saiu.
 */
export function checkBase(
  method: AttributeMethod | undefined,
  base: Base,
  rollSums?: readonly number[]
): IBaseCheck {
  if (!method) return { ok: true, complete: false };
  const given = ATTRIBUTES.filter((k) => base[k] !== undefined);
  if (given.some((k) => !Number.isInteger(base[k]))) {
    return { ok: false, complete: false, message: 'Valor inválido.' };
  }
  if (method === 'pointBuy') {
    const spent = pointsSpent(base);
    if (spent === null) {
      return {
        ok: false,
        complete: false,
        message: `Cada atributo vai de ${POINT_BUY_MIN} a ${POINT_BUY_MAX}.`,
      };
    }
    if (spent > POINT_BUY_BUDGET) {
      return {
        ok: false,
        complete: false,
        message: `Passou dos ${POINT_BUY_BUDGET} pontos.`,
      };
    }
    return {
      ok: true,
      complete: given.length === 6 && spent === POINT_BUY_BUDGET,
    };
  }
  const pool = method === 'roll' ? (rollSums ?? []) : STANDARD_ARRAY;
  if (method === 'roll' && pool.length !== 6) {
    return { ok: false, complete: false, message: 'Nada foi rolado ainda.' };
  }
  const values = given.map((k) => base[k] as number);
  const left = [...pool];
  for (const v of values) {
    const at = left.indexOf(v);
    if (at < 0) {
      return {
        ok: false,
        complete: false,
        message:
          method === 'roll'
            ? 'Só valem os seis totais rolados, cada um uma vez.'
            : 'Só valem 15, 14, 13, 12, 10 e 8, cada um uma vez.',
      };
    }
    left.splice(at, 1);
  }
  return {
    ok: true,
    complete: given.length === 6 && sameMultiset(values, pool),
  };
}

export type Rng = () => number;

const die = (sides: number, rand: Rng) => 1 + Math.floor(rand() * sides);

/** Seis linhas de 4d6 em ordem de rolagem, e o total (sem o menor) de cada. */
export function rollAttributeSets(rand: Rng): {
  sets: number[][];
  sums: number[];
} {
  const sets = Array.from({ length: 6 }, () =>
    Array.from({ length: 4 }, () => die(6, rand))
  );
  return { sets, sums: sets.map(dropLowestSum) };
}

export const dropLowestSum = (dice: number[]) =>
  dice.reduce((a, b) => a + b, 0) - Math.min(...dice);

/** Um dado do conjunto é o descartado (o primeiro menor), para riscar na tela. */
export const droppedIndex = (dice: number[]) => dice.indexOf(Math.min(...dice));

/** Os seis valores, da maior para a menor (as "pedras" da tela). */
export const sortedDesc = (values: readonly number[]) =>
  [...values].sort((a, b) => b - a);

// ── Totais ───────────────────────────────────────────────

export interface IAttrLine {
  base: number;
  race: number;
  /** Cross-race evolution bonus, apart from the racial one and its cap. */
  evolution: number;
  total: number;
  mod: number;
  /** The total was cut at `ATTRIBUTE_CAP`: no redistribution could fit. */
  capped?: boolean;
}

export function attributeTotals(
  base: Base,
  race: IRaceRulesInput | undefined,
  subrace: string | undefined,
  picks: readonly string[],
  blood?: IBloodOrigins,
  evolution: EvolutionBonus = {}
): Record<AttributeKey, IAttrLine> {
  const bonus = resolveBonus(raceBonus(race, subrace, blood), picks);
  const out = {} as Record<AttributeKey, IAttrLine>;
  for (const key of ATTRIBUTES) {
    const b = base[key] ?? 0;
    const extra = evolution[key] ?? 0;
    const total = b + bonus[key] + extra;
    out[key] = {
      base: b,
      race: bonus[key],
      evolution: extra,
      total,
      mod: modifierOf(total),
    };
  }
  return out;
}

// ── Teto de 20 na criação ────────────────────────────────

/** Every complete choice of the free racial bonuses. */
function racialPickOptions(spec: IBonusSpec): string[][] {
  let options: string[][] = [[]];
  for (let i = 0; i < spec.free.length; i += 1) {
    options = options.flatMap((picks) =>
      ATTRIBUTES.map((key) => [...picks, key])
    );
  }
  return options.filter((picks) => {
    const check = checkRacialPicks(spec, picks);
    return check.ok && check.complete;
  });
}

/**
 * Whether SOME assignment of the values and racial picks keeps every total at
 * 20 or less. Point buy and the standard array always can (15 at most); only a
 * very high 4d6 roll may not.
 */
export function canFitAttributeCap(args: {
  method?: AttributeMethod;
  rollSums?: readonly number[];
  race: IRaceRulesInput | undefined;
  subrace?: string;
  blood?: IBloodOrigins;
  evolution?: EvolutionBonus;
}): boolean {
  const { method, rollSums, race, subrace, blood, evolution = {} } = args;
  if (method !== 'roll' || rollSums?.length !== 6) return true;
  const spec = raceBonus(race, subrace, blood);
  const values = [...rollSums].sort((a, b) => a - b);
  const options = racialPickOptions(spec);
  return (options.length ? options : [[]]).some((picks) => {
    const bonus = resolveBonus(spec, picks);
    const room = ATTRIBUTES.map(
      (key) => ATTRIBUTE_CAP - bonus[key] - (evolution[key] ?? 0)
    ).sort((a, b) => a - b);
    return values.every((value, i) => value <= room[i]);
  });
}

/**
 * The limit of one attribute. A bonus the STAFF granted (`exempt`) is not held
 * to the player's cap: it rides on top of it.
 */
export const attributeCap = (
  key: AttributeKey,
  exempt: EvolutionBonus = {}
): number => ATTRIBUTE_CAP + (exempt[key] ?? 0);

/** The totals as the sheet stores them: cut only when nothing else fits. */
export function capAttributeTotals(
  totals: Record<AttributeKey, IAttrLine>,
  fits: boolean,
  exempt: EvolutionBonus = {}
): Record<AttributeKey, IAttrLine> {
  if (fits) return totals;
  const out = { ...totals };
  for (const key of ATTRIBUTES) {
    // `capped` would cut the staff's part again on every later recalculation.
    if (exempt[key] || out[key].total <= ATTRIBUTE_CAP) continue;
    out[key] = {
      ...out[key],
      total: ATTRIBUTE_CAP,
      mod: modifierOf(ATTRIBUTE_CAP),
      capped: true,
    };
  }
  return out;
}

// ── Vida do nível 1 ──────────────────────────────────────

/**
 * Regra geral de D&D, por decisão da mesa: no 1º nível a vida é o MÁXIMO do
 * dado de vida mais o modificador de CON final (com raça). Mínimo 1. O texto
 * `hpAtFirstLevel` da classe é só informativo.
 */
export const level1Hp = (hitDie: number, conTotal: number): number =>
  Math.max(1, hitDie + modifierOf(conTotal));

// ── Conjuração ───────────────────────────────────────────

/**
 * CD das magias e bônus de ataque saem da CLASSE (atributo de conjuração +
 * proficiência), por decisão da mesa. Os CDs que alguns textos de magia trazem
 * ficam superados pelo da classe até as magias serem revistas.
 */
export function castingNumbers(abilityTotal: number, proficiency: number) {
  const mod = modifierOf(abilityTotal);
  return {
    saveDC: spellSaveDC(mod, proficiency),
    attackBonus: mod + proficiency,
  };
}

/**
 * "Sugerir pela classe": a ordem dos atributos do mais importante ao menos.
 * Conjuração primeiro, depois as resistências da classe, depois CON e DES.
 */
export function suggestOrder(
  castingAbility: AttributeKey | undefined,
  savingThrows: readonly AttributeKey[]
): AttributeKey[] {
  const order: AttributeKey[] = [];
  const push = (key?: AttributeKey) => {
    if (key && !order.includes(key)) order.push(key);
  };
  push(castingAbility);
  savingThrows.forEach(push);
  push('con');
  push('dex');
  ATTRIBUTES.forEach(push);
  return order;
}

// ── Perícias ─────────────────────────────────────────────

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const NUMBERS: Record<string, number> = {
  uma: 1,
  um: 1,
  duas: 2,
  dois: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
};

/** Os nomes da ficha; o texto das classes usa sinônimos e erros de grafia. */
const SKILL_ALIASES: Record<string, string> = {
  arcana: 'Arcanismo',
  arcanismo: 'Arcanismo',
  intimidar: 'Intimidação',
  intimidacao: 'Intimidação',
  performance: 'Atuação',
  atuacao: 'Atuação',
  'adestrar animais': 'Lidar com Animais',
  'lidar com animais': 'Lidar com Animais',
};

/** Whether a text names the sheet skill, by its name or by a synonym. */
export const skillSpelledIn = (name: string, text: string) =>
  text.includes(name) ||
  Object.entries(SKILL_ALIASES).some(
    ([alias, skill]) => skill === name && fold(text).includes(alias)
  );

export interface ISkillChoice {
  /** Quantas escolher; `null` = frase ausente (escolha livre). */
  n: number | null;
  list: string[];
}

/**
 * "Escolha três entre Acrobacia, Atletismo e Furtividade" → `{ n: 3, list }`.
 * Sem a frase, `{ n: null, list: [] }` e a dona escolhe à vontade.
 */
export function parseSkillChoice(text?: string | null): ISkillChoice {
  const raw = (text ?? '').trim();
  if (!raw) return { n: null, list: [] };
  const m =
    /escolha\s+(uma?|duas?|dois|tr[eê]s|quatro|cinco|seis|\d+)\s+(?:entre|dentre|d[ao]s?)?\s*:?\s*(.*)$/i.exec(
      raw
    );
  if (!m) return { n: null, list: [] };
  const n = NUMBERS[fold(m[1])] ?? (Number(m[1]) || null);
  const list = m[2]
    .replace(/[.]+$/g, '')
    .split(/,|\be\b/i)
    .map((s) => s.trim().replace(/^e\s+/i, ''))
    .filter(Boolean)
    .map(
      (s) => SKILL_ALIASES[fold(s)] ?? s.replace(/^./, (c) => c.toUpperCase())
    );
  return { n, list: [...new Set(list)] };
}

// ── Gil inicial ──────────────────────────────────────────

export interface IGilFormula {
  count: number;
  sides: number;
  mult: number;
  add: number;
}

/** "4d6 × 10", "1d100", "2d100 + 50", "10d6". */
export function parseGilFormula(text?: string | null): IGilFormula | null {
  const m =
    /^\s*(\d+)\s*d\s*(\d+)\s*(?:[×x*]\s*(\d+))?\s*(?:\+\s*(\d+))?\s*(?:gil)?\s*$/i.exec(
      text ?? ''
    );
  if (!m) return null;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  if (count < 1 || count > 50 || sides < 2 || sides > 1000) return null;
  return { count, sides, mult: Number(m[3] ?? 1), add: Number(m[4] ?? 0) };
}

export function gilOf(formula: IGilFormula, dice: number[]): number {
  return dice.reduce((a, b) => a + b, 0) * formula.mult + formula.add;
}

export function rollGil(formula: IGilFormula, rand: Rng) {
  const dice = Array.from({ length: formula.count }, () =>
    die(formula.sides, rand)
  );
  return { dice, total: gilOf(formula, dice) };
}

// ── O que falta para enviar ──────────────────────────────

export type CreationStep =
  | 'identidade'
  | 'origem'
  | 'raca'
  | 'classe'
  | 'atributos'
  | 'nivel1'
  | 'pericias'
  | 'magias'
  | 'equipamento'
  | 'historia';

export type WizardStepId = CreationStep | 'tecnicas' | 'revisao';

export interface IIssue {
  step: CreationStep;
  /** Wizard page of a `nivel1` issue that has one of its own (class 2.0). */
  part?: 'tecnicas';
  kind: 'required' | 'recommended';
  message: string;
}

export interface ICreationInput {
  name?: string;
  race?: IRaceRulesInput;
  raceChoice?: {
    subrace?: string;
    /** Linhagem da raça (draconatos). */
    lineage?: string;
    /** Evolução da staff: dispensa a sub-raça obrigatória. */
    evolution?: string;
  };
  /** Sexo do personagem; só a disponibilidade por sexo (aviso) o lê. */
  sex?: string;
  /**
   * Habilidades raciais que mandam escolher uma opção NA CRIAÇÃO e ainda não
   * têm escolha (mensagens de `raceChoiceIssues` no passo 'opcoes').
   */
  pendingTraitOptions?: string[];
  /** The mixed race's two origins: the attribute bonus comes from both. */
  blood?: IBloodOrigins;
  /** Only for a sheet that rolls its origin. */
  origin?: {
    /** There is a city (rolled, or set by the staff). */
    city: boolean;
    /** An evolution was offered and not answered. */
    offerPending: boolean;
  };
  /** Bonus of the accepted (or granted) cross-race evolution. */
  evolutionBonus?: EvolutionBonus;
  /** The evolution came from the staff: its bonus does not count to the cap. */
  evolutionByStaff?: boolean;
  /** Mixed race only: what the heritage evaluation found. */
  hybridIssues?: readonly IHybridIssue[];
  /** O que a raça concede na criação, e o que a dona escolheu. */
  grantTotals?: IGrantTotals;
  grants?: ICreationGrantPicks;
  klass?: {
    skills: ISkillChoice;
    /** Concessões do nível 1 que são escolha (uma opção por concessão). */
    featureChoiceCount: number;
    /** Características do nível 1 que mandam escolher algo (Armeiro). */
    featurePicks?: IPlanFeaturePick[];
    /** Concessões `oneOf` do nível 1 (Estilo do Atirador). */
    grantPicks?: IPlanGrant[];
    cantripsKnown: number;
    preparedLimit: number;
    caster: boolean;
  };
  method?: AttributeMethod;
  base: Base;
  rollSums?: readonly number[];
  racialPicks: string[];
  featureChoices: string[];
  /** As respostas às características com escolha (mesmo formato do selo). */
  featurePicks?: ILevel1FeaturePick[];
  /** As respostas às concessões de talento com escolha. */
  grantPicks?: ILevel1GrantPick[];
  /** As perícias da CLASSE escolhidas (as raciais ficam em `grants`). */
  skills: string[];
  /** Truques e magias preparadas escolhidos. */
  cantrips: number;
  prepared: number;
  soft: {
    equipment?: boolean;
    history?: boolean;
    portrait?: boolean;
    extraLanguage?: boolean;
  };
}

/** Rascunho da escolha de uma característica (`player.featurePicks` sem o nível). */
export interface ILevel1FeaturePick {
  /** `IPlanFeaturePick.feature` (a `featureKey` do nome). */
  feature: string;
  value: string;
}

/** Rascunho da escolha de uma concessão (`player.grantPicks` sem o nível). */
export interface ILevel1GrantPick {
  /** `IPlanGrant.id`. */
  grant: string;
  name: string;
}

export interface ILevel1PicksCheck {
  ok: boolean;
  message?: string;
  /** Respostas limpas (valor aparado, sem repetição), prontas para gravar. */
  featurePicks: ILevel1FeaturePick[];
  grantPicks: ILevel1GrantPick[];
}

/**
 * Confere o rascunho das escolhas do nível 1 contra o que a classe pede. É
 * rascunho: pode faltar resposta, mas o que veio tem de ser válido. Lista
 * fechada recusa valor fora dela; com `freeText`, vale uma opção ou um texto
 * até `FREE_TEXT_MAX`. Opção travada por pré-requisito só a staff escolhe (como
 * na subida de nível). Puro: o servidor revalida com esta mesma função.
 */
export function checkLevel1Picks(
  klass: Pick<
    NonNullable<ICreationInput['klass']>,
    'featurePicks' | 'grantPicks'
  >,
  featurePicks: unknown,
  grantPicks: unknown,
  isStaff = false
): ILevel1PicksCheck {
  const bad = (message: string): ILevel1PicksCheck => ({
    ok: false,
    message,
    featurePicks: [],
    grantPicks: [],
  });
  const records = (raw: unknown) =>
    (Array.isArray(raw) ? raw : []).filter(
      (r): r is Record<string, unknown> =>
        typeof r === 'object' && r !== null && !Array.isArray(r)
    );

  const features: ILevel1FeaturePick[] = [];
  for (const raw of records(featurePicks)) {
    const item = (klass.featurePicks ?? []).find(
      (p) => p.feature === raw.feature
    );
    if (!item)
      return bad('Esta classe não pede essa escolha de característica.');
    if (features.some((f) => f.feature === item.feature)) {
      return bad(`"${item.name}": escolha repetida.`);
    }
    const value = normalizeFeaturePick(item, raw.value);
    if (value === null) {
      return bad(`Escolha válida em "${item.name}" (${item.label}).`);
    }
    features.push({ feature: item.feature, value });
  }

  const grants: ILevel1GrantPick[] = [];
  for (const raw of records(grantPicks)) {
    const grant = (klass.grantPicks ?? []).find((g) => g.id === raw.grant);
    if (!grant) return bad('Esta classe não pede essa escolha de talento.');
    const name = typeof raw.name === 'string' ? raw.name : '';
    const option = grant.options.find((o) => o.name === name);
    const mine = grants.filter((g) => g.grant === grant.id);
    if (
      !option ||
      mine.some((g) => g.name === name) ||
      !(option.ok || isStaff)
    ) {
      return bad(
        `"${grant.origin}": escolha inválida ou repetida${name ? ` ("${name}")` : ''}.`
      );
    }
    if (mine.length >= grant.need) {
      return bad(`"${grant.origin}": escolha só ${grant.need}.`);
    }
    grants.push({ grant: grant.id, name });
  }
  return { ok: true, featurePicks: features, grantPicks: grants };
}

/** Os mesmos critérios no cliente e no servidor. */
export function creationIssues(input: ICreationInput): IIssue[] {
  const out: IIssue[] = [];
  const need = (step: CreationStep, message: string) =>
    out.push({ step, kind: 'required', message });
  const soft = (step: CreationStep, message: string) =>
    out.push({ step, kind: 'recommended', message });

  if (!input.name?.trim()) need('identidade', 'Falta o nome do personagem.');
  if (input.origin) {
    if (input.sex !== 'M' && input.sex !== 'F') {
      need('identidade', 'Falta escolher o sexo do personagem.');
    }
    if (!input.origin.city) {
      need('origem', 'Falta rolar a cidade de origem.');
    }
    if (input.origin.offerPending) {
      need('origem', 'Falta aceitar ou recusar a evolução oferecida.');
    }
  }

  const race = input.race;
  if (!race) need('raca', 'Falta escolher a raça.');
  else {
    const mixed = (race.choiceRules?.length ?? 0) > 0;
    if (mixed && input.hybridIssues) {
      // Point-based heritage: the evaluation says what is missing or wrong.
      for (const issue of input.hybridIssues) {
        const add =
          issue.level === 'block' || issue.level === 'incomplete' ? need : soft;
        add('raca', issue.message);
      }
    } else if (mixed) {
      // A mixed race with no point budget cannot be built: never submittable.
      need('raca', MIXED_PAUSED_MESSAGE);
    } else {
      // Quem tem evolução (concedida pela staff) não precisa de sub-raça.
      const issue = input.raceChoice?.evolution
        ? null
        : subraceIssue(race, input.raceChoice?.subrace);
      if (issue) need('raca', issue);
      if (
        (race.lineages?.length ?? 0) > 0 &&
        !race.lineages?.some((l) => l.slug === input.raceChoice?.lineage)
      ) {
        need('raca', 'Falta escolher a linhagem dracônica.');
      }
    }
    for (const message of input.pendingTraitOptions ?? []) {
      need('raca', message);
    }
    const sub = effectiveSubrace(race, input.raceChoice?.subrace);
    // Regra geral, não proibição: o narrador libera exceções (aviso apenas).
    const sex = sexIssue(race, sub, input.sex);
    if (sex) soft('raca', sex);
    const picks = checkRacialPicks(
      raceBonus(race, sub, input.blood),
      input.racialPicks
    );
    if (!picks.ok || !picks.complete) {
      need(
        'atributos',
        picks.message ?? 'Faltam os bônus de atributo à escolha da raça.'
      );
    }
  }

  if (!input.klass) need('classe', 'Falta escolher a classe.');

  const base = checkBase(input.method, input.base, input.rollSums);
  if (!input.method) need('atributos', 'Falta escolher o método de atributos.');
  else if (!base.ok) need('atributos', base.message ?? 'Atributos inválidos.');
  else if (!base.complete) need('atributos', 'Faltam atribuir os valores.');
  else if (race) {
    const sub = effectiveSubrace(race, input.raceChoice?.subrace);
    const totals = attributeTotals(
      input.base,
      race,
      sub,
      input.racialPicks,
      input.blood,
      input.evolutionBonus
    );
    const exempt = input.evolutionByStaff ? input.evolutionBonus : {};
    const over = ATTRIBUTES.filter(
      (key) => totals[key].total > attributeCap(key, exempt)
    );
    const fits = () =>
      canFitAttributeCap({
        method: input.method,
        rollSums: input.rollSums,
        race,
        subrace: sub,
        blood: input.blood,
        evolution: input.evolutionByStaff ? {} : input.evolutionBonus,
      });
    if (over.length > 0 && fits()) {
      for (const key of over) {
        need(
          'atributos',
          `${ATTRIBUTE_LABELS[key][1]} passa de ${attributeCap(key, exempt)} (${totals[key].total}): redistribua os atributos.`
        );
      }
    }
  }

  const k = input.klass;
  if (k) {
    if (input.featureChoices.filter(Boolean).length < k.featureChoiceCount) {
      need('nivel1', 'Falta uma escolha de característica do nível 1.');
    }
    for (const item of k.featurePicks ?? []) {
      const answer = (input.featurePicks ?? []).find(
        (p) => p.feature === item.feature
      );
      if (normalizeFeaturePick(item, answer?.value) === null) {
        need('nivel1', `Falta escolher: ${item.name} (${item.label}).`);
      }
    }
    for (const grant of k.grantPicks ?? []) {
      const got = new Set(
        (input.grantPicks ?? [])
          .filter(
            (p) =>
              p.grant === grant.id &&
              grant.options.some((o) => o.name === p.name)
          )
          .map((p) => p.name)
      );
      if (got.size < grant.need) {
        need(
          'nivel1',
          `Falta escolher o talento de ${grant.origin} (${got.size} de ${grant.need}).`
        );
      }
    }
    const n = k.skills.n;
    if (n !== null ? input.skills.length !== n : input.skills.length === 0) {
      need(
        'pericias',
        n !== null
          ? `Escolha ${n} perícia${n === 1 ? '' : 's'} (${input.skills.length} de ${n}).`
          : 'Escolha as perícias.'
      );
    }
    if (k.caster) {
      if (input.cantrips < k.cantripsKnown) {
        need(
          'magias',
          `Faltam truques (${input.cantrips} de ${k.cantripsKnown}).`
        );
      }
      if (input.prepared < k.preparedLimit) {
        need(
          'magias',
          `Faltam magias preparadas (${input.prepared} de ${k.preparedLimit}).`
        );
      }
    }
  }

  // ── O que a raça concede na criação ──
  if (input.grantTotals) {
    const t = input.grantTotals;
    const g = input.grants ?? emptyGrantPicks();
    if (g.skills.length < t.skills) {
      need(
        'pericias',
        `Falta escolher ${t.skills - g.skills.length} perícia(s) racial(is).`
      );
    }
    if (g.versatile.filter((v) => v.value.trim()).length < t.versatile) {
      need(
        'pericias',
        'Falta a escolha versátil da raça (perícia, ferramenta, instrumento ou idioma).'
      );
    }
    if (g.languages.filter((l) => l.trim()).length < t.languages) {
      need('pericias', 'Falta escolher o idioma extra concedido pela raça.');
    }
    if (g.talents.length < t.talents) {
      need('nivel1', 'Falta escolher o talento racial.');
    }
    // O que passa do total (a raça trocou e a escolha ficou) não vale: a
    // derivação a ignora, mas a dona precisa saber.
    if (g.talents.length > t.talents) {
      soft('nivel1', 'Talento racial que esta raça não concede.');
    }
    if (g.skills.length > t.skills) {
      soft('pericias', 'Perícia racial que esta raça não concede.');
    }
    if (g.languages.filter((l) => l.trim()).length > t.languages) {
      soft('pericias', 'Idioma racial que esta raça não concede.');
    }
    if (g.versatile.length > t.versatile) {
      soft('pericias', 'Escolha versátil que esta raça não concede.');
    }
  }

  if (!input.soft.extraLanguage)
    soft('pericias', 'Sem idioma extra escolhido.');
  if (!input.soft.equipment) soft('equipamento', 'Sem equipamento descrito.');
  if (!input.soft.history) soft('historia', 'Sem história nem aparência.');
  if (!input.soft.portrait) soft('historia', 'Sem retrato.');
  return out;
}

// ── Perícias → atributo ──────────────────────────────────

/** O atributo que governa cada perícia da ficha (a lista é fixa no sistema). */
export const SKILL_ATTR: Record<string, AttributeKey> = {
  Atletismo: 'str',
  Acrobacia: 'dex',
  Furtividade: 'dex',
  Prestidigitação: 'dex',
  Arcanismo: 'int',
  História: 'int',
  Investigação: 'int',
  Natureza: 'int',
  Religião: 'int',
  Intuição: 'wis',
  Medicina: 'wis',
  Percepção: 'wis',
  Sobrevivência: 'wis',
  'Lidar com Animais': 'wis',
  Atuação: 'cha',
  Enganação: 'cha',
  Intimidação: 'cha',
  Persuasão: 'cha',
};

/** Resistências da classe ("Destreza, Carisma", "for, carisma") → atributos. */
export function parseSavingThrows(text?: string | null): AttributeKey[] {
  const out: AttributeKey[] = [];
  for (const part of (text ?? '').split(/,|\be\b/i)) {
    const word = fold(part);
    const hit = (
      [
        ['str', /^(for|forca)/],
        ['dex', /^(des|dex|destreza)/],
        ['con', /^(con|constituicao)/],
        ['int', /^(int|inteligencia)/],
        ['wis', /^(sab|sabedoria)/],
        ['cha', /^(car|carisma)/],
      ] as [AttributeKey, RegExp][]
    ).find(([, re]) => re.test(word));
    if (hit && !out.includes(hit[0])) out.push(hit[0]);
  }
  return out;
}

// ── Escolhas das concessões raciais ──────────────────────

export const SKILL_NAMES: readonly string[] = Object.keys(SKILL_ATTR);

export const VERSATILE_KINDS = [
  'skill',
  'tool',
  'instrument',
  'language',
] as const;
export type VersatileKind = (typeof VERSATILE_KINDS)[number];

export interface IVersatilePick {
  kind: VersatileKind;
  value: string;
}

/** O que a dona escolheu nas concessões da raça. */
export interface ICreationGrantPicks {
  /** Perícias extras, de qualquer das 18. */
  skills: string[];
  /** Chaves de talentos GERAIS. */
  talents: string[];
  languages: string[];
  versatile: IVersatilePick[];
}

export const emptyGrantPicks = (): ICreationGrantPicks => ({
  skills: [],
  talents: [],
  languages: [],
  versatile: [],
});

const MAX_FREE_TEXT = 60;

/**
 * Confere as escolhas contra o que a raça concede: contagem, perícias das 18 e
 * sem repetir (nem com as da classe), textos curtos. Rascunho parcial vale
 * (`complete` diz se cobre tudo). Talentos, que dependem do catálogo, o
 * servidor confere à parte.
 */
/** O nome canônico da perícia (sem acento nem caixa na entrada). */
const canonSkill = (name: string) =>
  SKILL_NAMES.find((n) => fold(n) === fold(name)) ?? name;

/**
 * As fontes de proficiência de cada perícia: as escolhas da classe e CADA
 * concessão da raça como fonte própria ("Versatilidade Adaptativa" e "Variedade
 * Genética" são fontes diferentes). Repetir dentro da MESMA fonte é erro.
 *
 * Raça legada: a mesma perícia por duas fontes vira especialização.
 * Raça 2.0 (`managed`): a proficiência repetida conta UMA vez (a primeira
 * fonte), sem especialização nem troca. Só uma característica que a concede
 * expressamente (`fixedSkill` com `expertise`) acrescenta a segunda aplicação:
 * 'always' dá Especialização (Afinidade Mística); 'duplicate' dá se a perícia
 * já vem de outra fonte independente (Sabedoria da Natureza).
 */
export function skillSources(
  classSkills: readonly string[],
  entries: readonly IGrantEntry[],
  picks: Pick<ICreationGrantPicks, 'skills' | 'versatile'>,
  options: { managed?: boolean } = {}
): Map<string, ISkillSource[]> {
  const map = new Map<string, ISkillSource[]>();
  const add = (name: string, source: ISkillSource) =>
    map.set(name, [...(map.get(name) ?? []), source]);
  for (const name of classSkills) add(name, { source: 'class' });

  const expertise: [string, ISkillSource][] = [];
  const duplicate: [string, string, ISkillSource][] = [];
  let skillAt = 0;
  let versatileAt = 0;
  entries.forEach((entry, i) => {
    const source = (kind: string): ISkillSource => ({
      source: 'race',
      grant: `${kind}:${i}`,
      label: entry.label ?? 'raça',
    });
    if (entry.kind === 'fixedSkill' && entry.skill) {
      const name = canonSkill(entry.skill);
      const own = source('fixed');
      add(name, own);
      const extra: ISkillSource = { ...own, grant: `fixed:${i}:expertise` };
      if (entry.expertise === 'always') expertise.push([name, extra]);
      else if (entry.expertise === 'duplicate')
        duplicate.push([name, sourceKey(own), extra]);
    } else if (entry.kind === 'skills') {
      for (const name of picks.skills.slice(skillAt, skillAt + entry.n)) {
        add(name, source('skills'));
      }
      skillAt += entry.n;
    } else if (entry.kind === 'versatile') {
      for (const pick of picks.versatile.slice(
        versatileAt,
        versatileAt + entry.n
      )) {
        if (pick.kind === 'skill' && pick.value) {
          add(pick.value, source('versatile'));
        }
      }
      versatileAt += entry.n;
    }
  });

  if (!options.managed) {
    for (const [name, extra] of expertise) add(name, extra);
    for (const [name, own, extra] of duplicate) {
      if ((map.get(name) ?? []).some((x) => sourceKey(x) !== own)) {
        add(name, extra);
      }
    }
    return map;
  }

  // Raça 2.0: fontes diferentes colapsam na primeira (a repetição dentro da
  // MESMA fonte fica para o `sourcesIssue` recusar).
  const independent = new Map(
    [...map].map(([name, sources]) => [
      name,
      new Set(sources.map(sourceKey)).size,
    ])
  );
  for (const [name, sources] of map) {
    const first = sourceKey(sources[0]);
    map.set(
      name,
      sources.filter((x) => sourceKey(x) === first)
    );
  }
  for (const [name, extra] of expertise) add(name, extra);
  for (const [name, , extra] of duplicate) {
    // Só com OUTRA fonte além da própria característica.
    if ((independent.get(name) ?? 0) > 1) add(name, extra);
  }
  return map;
}

/** A primeira mensagem de erro das fontes (repetida na lista ou acima do teto). */
export function skillSourcesIssue(map: Map<string, ISkillSource[]>) {
  for (const [name, sources] of map) {
    const issue = sourcesIssue(name, sources);
    if (issue) return issue;
  }
  return null;
}

/**
 * Confere as escolhas contra o que a raça concede: contagem, perícias das 18,
 * textos curtos e as fontes de proficiência (ver `skillSources`). Rascunho
 * parcial vale (`complete` diz se cobre tudo). Talentos, que dependem do
 * catálogo, o servidor confere à parte.
 */
export function checkGrantPicks(
  totals: IGrantTotals,
  picks: ICreationGrantPicks,
  classSkills: readonly string[],
  lockedLanguages: readonly string[] = [],
  entries?: readonly IGrantEntry[],
  options: { managed?: boolean } = {}
): { ok: boolean; complete: boolean; message?: string; warnings: string[] } {
  const bad = (message: string) => ({
    ok: false,
    complete: false,
    message,
    warnings: [],
  });
  if (picks.skills.length > totals.skills)
    return bad('Perícias raciais demais.');
  if (picks.talents.length > totals.talents)
    return bad('Talentos raciais demais.');
  if (picks.languages.length > totals.languages)
    return bad('Idiomas raciais demais.');
  if (picks.versatile.length > totals.versatile)
    return bad('Escolhas versáteis demais.');

  for (const name of picks.skills) {
    if (!SKILL_NAMES.includes(name))
      return bad(`"${name}" não é uma das perícias.`);
  }
  for (const v of picks.versatile) {
    if (!VERSATILE_KINDS.includes(v.kind))
      return bad('Tipo de escolha inválido.');
    if (v.value.length > MAX_FREE_TEXT) return bad('Texto longo demais.');
    if (v.kind === 'skill' && v.value && !SKILL_NAMES.includes(v.value)) {
      return bad(`"${v.value}" não é uma das perícias.`);
    }
  }
  const list: readonly IGrantEntry[] =
    entries ??
    (
      [
        ['skills', totals.skills],
        ['versatile', totals.versatile],
      ] as const
    )
      .filter(([, n]) => n > 0)
      .map(([kind, n]) => ({ kind, n }));

  // Listas fechadas ("só Atletismo, Sobrevivência ou Intimidação").
  let skillAt = 0;
  let versatileAt = 0;
  for (const entry of list) {
    const only = (entry.only ?? []).map(fold);
    if (entry.kind === 'skills') {
      const mine = picks.skills.slice(skillAt, skillAt + entry.n);
      skillAt += entry.n;
      const out = mine.find(
        (name) => only.length && !only.includes(fold(name))
      );
      if (out) {
        return bad(
          `"${out}" não está na lista de ${entry.label ?? 'perícias da raça'} (${(entry.only ?? []).join(', ')}).`
        );
      }
    } else if (entry.kind === 'versatile') {
      const mine = picks.versatile.slice(versatileAt, versatileAt + entry.n);
      versatileAt += entry.n;
      if (only.length === 0) continue;
      const kinds: Record<string, string> = {
        skill: '',
        tool: 'ferramenta',
        instrument: 'instrumento',
        language: 'idioma',
      };
      for (const v of mine) {
        const ok =
          v.kind === 'skill'
            ? !v.value || only.includes(fold(v.value))
            : only.includes(kinds[v.kind]);
        if (!ok) {
          return bad(
            `Esta escolha de ${entry.label ?? 'a raça'} aceita só: ${(entry.only ?? []).join(', ')}.`
          );
        }
      }
    }
  }

  const sourceIssue = skillSourcesIssue(
    skillSources(classSkills, list, picks, options)
  );
  if (sourceIssue) return bad(sourceIssue);

  // Raça 2.0: escolher perícia que já se tem não é erro (a repetição conta
  // uma vez, sem especialização), mas desperdiça a escolha.
  const warnings: string[] = [];
  if (options.managed) {
    const owned = new Set(classSkills.map(fold));
    for (const entry of list) {
      if (entry.kind === 'fixedSkill' && entry.skill)
        owned.add(fold(entry.skill));
    }
    for (const name of [
      ...picks.skills,
      ...picks.versatile.filter((v) => v.kind === 'skill').map((v) => v.value),
    ]) {
      if (!name) continue;
      if (owned.has(fold(name))) {
        warnings.push(
          `Você já tem proficiência em ${name}: prefira uma perícia que ainda não possua.`
        );
      }
      owned.add(fold(name));
    }
  }
  const langs = new Set(lockedLanguages.map(fold));
  const allLangs = [
    ...picks.languages,
    ...picks.versatile.filter((v) => v.kind === 'language').map((v) => v.value),
  ].filter(Boolean);
  for (const l of allLangs) {
    if (l.length > 40) return bad('Nome de idioma longo demais.');
    if (langs.has(fold(l))) return bad(`"${l}" já é um idioma da ficha.`);
    langs.add(fold(l));
  }
  if (new Set(picks.talents).size !== picks.talents.length) {
    return bad('Talento repetido.');
  }
  return {
    ok: true,
    warnings,
    complete:
      picks.skills.length === totals.skills &&
      picks.talents.length === totals.talents &&
      picks.languages.filter(Boolean).length === totals.languages &&
      picks.versatile.filter((v) => v.value.trim()).length === totals.versatile,
  };
}
