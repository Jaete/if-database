// Tipos e regras PURAS da subida de nível: o servidor valida com elas e a tela
// de subida usa os mesmos tipos. Sem banco, sem React.

import type { IClassViewPower, IClassViewImage } from './classView/types';
import type { TRetrainPick } from './classRules/retrain';
import type {
  IOptionState,
  ISheetChoice,
  ISheetTechnique,
} from './classRules/types';
import { FREE_TEXT_MAX } from './catalogPicks';
import { modifierOf, type AttributeKey } from './stats';

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

/** Rótulos de tela dos atributos, na ordem da ficha. */
export const ATTRIBUTE_LABELS: Record<AttributeKey, [string, string]> = {
  str: ['FOR', 'Força'],
  dex: ['DES', 'Destreza'],
  con: ['CON', 'Constituição'],
  int: ['INT', 'Inteligência'],
  wis: ['SAB', 'Sabedoria'],
  cha: ['CAR', 'Carisma'],
};

export const ATTRIBUTE_CAP = 20;
export const NOVELTY_DAYS = 7;

// ── O que a ficha guarda ─────────────────────────────────

export type HpMode = 'fixed' | 'roll' | 'manual';

/** As escolhas de um nível, como o dono as manda e como ficam seladas. */
export interface ISealChoices {
  /** Uma opção por concessão com escolha, na ordem do plano. */
  features: string[];
  archetypeSlug?: string;
  archetypeFeatures: string[];
  /** Um por vaga de talento só da classe neste nível. */
  classTalentKeys: string[];
  branch?:
    | { use: 'archetype'; feature: string }
    | { use: 'talent'; talentKey: string };
  milestone?:
    | { use: 'attribute'; points: Partial<Record<AttributeKey, number>> }
    | { use: 'talent'; talentKey: string };
  spellIds: string[];
  /** Itens das listas de escolha da classe (opcional: selos antigos não têm). */
  catalogPicks?: { catalog: string; item: string }[];
  /**
   * Talentos escolhidos no lugar de um item de lista (`IClassCatalog.orTalent`).
   * Entram na ficha como talentos comuns. Opcional: selos antigos não têm.
   */
  catalogTalents?: { catalog: string; talentKey: string }[];
  /**
   * A resposta a cada concessão de talento com escolha (`oneOf`) do nível;
   * `grant` é o `IPendingGrant.id`. Opcional: selos antigos não têm.
   */
  grantPicks?: { grant: string; name: string }[];
  /**
   * A resposta a cada característica de classe que manda escolher algo que não
   * é talento (`IClassFeature.choice`); `feature` é a `featureKey`. Opcional:
   * selos antigos não têm.
   */
  featurePicks?: { feature: string; value: string }[];
  /** Truques novos do nível (opcional: selos antigos não têm). */
  cantripIds?: string[];
  hp: { mode: HpMode; manual?: number };
  /** Class 2.0: the choices of the level; the fields above stay empty. */
  kit?: IKitSealChoices;
}

// ── Class 2.0 (`edition === 2`) ──────────────────────────

export type TRollMode = 'fixed' | 'roll';

/** What the client sends to seal a level of a class 2.0. */
export interface IKitSealChoices {
  /** New picks, one per open technique slot. */
  techniques?: TRetrainPick[];
  /** Only when the archetype is taken in this seal. */
  archetypeId?: string;
  /** Full technique list over the slots already filled; with `archetypeId`. */
  retrain?: TRetrainPick[];
  choices?: ISheetChoice[];
  /** Attribute points of the level (4, 8, 12, 16, 20). */
  attributes?: Partial<Record<AttributeKey, number>>;
  /** General talents of the level. */
  talentKeys?: string[];
  hp: { mode: TRollMode };
  /** Only for a class with an energy die. */
  energy?: { mode: TRollMode };
  /** Only with a Mana archetype, above its first eligible level. */
  mana?: { mode: TRollMode };
}

/** What one seal (and a late archetype at that level) changed. */
export interface IKitUndo {
  added: ISheetTechnique[];
  removed: ISheetTechnique[];
  choices: ISheetChoice[];
  archetype?: {
    id: string;
    chosenAtBefore?: number;
    retrainClosedBefore?: boolean;
  };
}

export interface ILevelLock {
  level: number;
  status: 'sealed' | 'reopened';
  sealedAt: string;
  byUsername: string;
  byForumUserId: number;
  choices: ISealChoices;
  /** Os nomes dos itens escolhidos, para o marco ler sem catálogo. */
  summary: string;
  hp: {
    mode: HpMode;
    /** Vida somada neste nível; em `manual`, a diferença para a anterior. */
    gain: number;
    base: number;
    conMod: number;
    rollId?: string;
    rolledAt?: string;
  };
  /** Class 2.0 energy pool (Chi): its own die and roll. */
  energy?: {
    mode: TRollMode;
    base: number;
    /** Die the level used or rolled; absent = the class die. */
    die?: number;
    /**
     * What the level added on `die`, retroactive attribute aside. The move to
     * the die of the current archetype is derived, not stored.
     */
    levelGain: number;
    /** The attribute in `levelGain`, when it is not CON. */
    attribute?: AttributeKey;
    rollId?: string;
    rolledAt?: string;
  };
  /**
   * Class 2.0 Mana, same shape as `energy`. Kept when the reserve is lost, and
   * written for a level that had a stored roll but no Mana archetype.
   */
  mana?: ILevelLock['energy'];
  /** O que o selo mudou, para a reabertura poder desfazer exatamente isso. */
  undo: {
    proficiencyBefore?: number;
    archetypeSlugBefore?: string | null;
    talentKeys: string[];
    attributePoints: Partial<Record<AttributeKey, number>>;
    spellIds: string[];
    archetypeFeatures: string[];
    kit?: IKitUndo;
  };
  reopened?: {
    byUsername: string;
    at: string;
    reason: string;
  };
  editedBy?: { byUsername: string; at: string };
}

/**
 * O que a ficha guarda de uma escolha de característica. `feature` é a
 * `featureKey` do nome (dobra acento e caixa): sobrevive a reimportação da
 * classe e a variação de grafia.
 */
export interface IFeaturePick {
  feature: string;
  value: string;
  level: number;
}

export interface IFeatureChoiceRecord {
  level: number;
  name: string;
}

export interface INovelty {
  key: string;
  section: 'status' | 'talentos' | 'magias' | 'cronica' | 'habilidades';
  label: string;
  at: string;
}

// ── O plano de um nível ──────────────────────────────────

export interface IPlanOption {
  name: string;
  description: string;
  requiresPrerequisite?: boolean;
}

export interface IPlanTalent {
  key: string;
  name: string;
  scope: 'general' | 'class';
  description: string;
  prerequisites: string;
  ok: boolean;
  missing: string[];
  stackable: boolean;
}

export interface IPlanSpell {
  id: string;
  name: string;
  circle: number;
  school: string;
  castingTime: string;
  range: string;
  duration: string;
  description: string;
}

/** Um item de lista de escolha, com o pré-requisito já conferido. */
export interface IPlanCatalogOption extends IPlanOption {
  /** O pré-requisito em texto ('' = nenhum). */
  requirement: string;
  /** Livre para escolher (a staff escolhe mesmo travado). */
  ok: boolean;
  /** Por que está travado ("Berserker 8", "poder de fúria Golpe Poderoso"). */
  missing: string[];
}

export interface IPlanCatalog {
  slug: string;
  name: string;
  description: string;
  /** Quantos a jogadora escolhe: limitado pelos itens livres (nunca fica presa). */
  need: number;
  /** Quantos a staff escolhe: conta também os itens travados. */
  needStaff: number;
  options: IPlanCatalogOption[];
  /** Só vale para quem tem este arquétipo (slug). */
  requiresArchetype?: string;
  /** Só vale para quem tem esta habilidade de arquétipo (nome). */
  requiresFeature?: string;
  /** A lista aceita um item de texto livre com este rótulo. */
  freeTextLabel?: string;
  /** Cada vaga aceita um talento no lugar de um item (da classe ou qualquer). */
  orTalent?: 'class' | 'any';
  /** O que a ficha já escolheu nesta lista (os de texto livre não se repetem). */
  taken: string[];
}

export interface IPlanGrantOption {
  name: string;
  description: string;
  /** O nome não existe no catálogo de talentos (ainda): escolhe-se pelo nome. */
  offCatalog?: boolean;
  /** Pré-requisito não cumprido: aparece travado, com o motivo em `missing`. */
  ok: boolean;
  missing: string[];
}

/** Uma concessão de talento com escolha (`oneOf`) que abre neste nível. */
export interface IPlanGrant {
  /** `IPendingGrant.id`: estável, é a chave da escolha gravada. */
  id: string;
  /** A origem da concessão ("Estilo do Atirador"). */
  origin: string;
  /** Quantos talentos a concessão dá. */
  need: number;
  ignorePrerequisites?: boolean;
  /** "é tratado como se tivesse": conta como possuir, sem ocupar vaga. */
  treatAs?: boolean;
  note?: string;
  options: IPlanGrantOption[];
}

/** Uma característica ganha neste nível que manda escolher algo (`choice`). */
export interface IPlanFeaturePick {
  /** `featureKey` da característica: é a chave da escolha gravada. */
  feature: string;
  /** Nome da característica ("Armeiro"). */
  name: string;
  description: string;
  /** Rótulo do passo e da linha na ficha ("Arma inicial"). */
  label: string;
  options: string[];
  freeText: boolean;
}

/** A vaga "Habilidade de Arquétipo ou Talento" deste nível. */
export interface IPlanBranch {
  /** O texto da concessão, como está na tabela. */
  text: string;
  talentScope: 'any' | 'class';
  archetype: {
    ok: boolean;
    reason?: string;
    slug: string | null;
    name: string;
    features: IPlanOption[];
  };
}

export interface ILevelPlan {
  level: number;
  /** Nível alcançado por XP (o plano é do `level` selado + 1). */
  earned: number;
  className: string;
  playerName: string;
  proficiency: { from: number | null; to: number | null };
  autoFeatures: IPlanOption[];
  featureChoices: { raw: string; options: IPlanOption[] }[];
  archetype: null | {
    pickSlug: boolean;
    currentSlug: string | null;
    archetypes: {
      slug: string;
      name: string;
      description: string;
      features: IPlanOption[];
    }[];
    featureSlots: number;
    taken: string[];
  };
  classTalentSlots: number;
  /** A vaga de ramo (arquétipo ou talento) do nível; `null` = não há. */
  branch: IPlanBranch | null;
  /** O arquétipo que a ficha já tem (as listas podem exigir um). */
  archetypeSlug: string | null;
  /** As habilidades de arquétipo que a ficha já tem ANTES deste nível. */
  archetypeFeaturesOwned: string[];
  /**
   * As listas de escolha da classe com escolhas neste nível ("Técnicas de
   * Investida"): `need` itens, fora os já escolhidos antes.
   */
  catalogPicks: IPlanCatalog[];
  /**
   * As concessões de talento com escolha (`oneOf`) que abrem neste nível: as
   * características que dão "um destes talentos" (Estilo do Atirador).
   */
  grantPicks: IPlanGrant[];
  /**
   * As características ganhas neste nível que mandam escolher algo que não é
   * talento (Armeiro: a arma inicial).
   */
  featurePicks: IPlanFeaturePick[];
  milestone: { text: string } | null;
  talentOptions: IPlanTalent[];
  attributes: Record<AttributeKey, { total: number; base: number }>;
  spells: {
    slots: number[];
    prevSlots: number[];
    adds: { circle: number; add: number }[];
    maxCircle: number;
    need: number;
    /**
     * Quantas magias ainda cabem entre as PREPARADAS: o limite é o total de
     * espaços de todos os círculos, não um por círculo.
     */
    room: number;
    options: IPlanSpell[];
  };
  cantrips: {
    /** Quantos truques o nível ensina (aumento de `cantripsKnown`). */
    need: number;
    /** Quantos ainda cabem no limite da classe. */
    capacity: number;
    options: IPlanSpell[];
  };
  hp: {
    mode: 'dice' | 'manual';
    /** Sem dado: o teto do ganho que o dono pode informar (o admin não tem). */
    manualMax: number;
    die: number | null;
    fixed: number | null;
    formula: string;
    conMod: number;
    current: number;
    roll: null | {
      rollId: string;
      result: number;
      die: number;
      at: string;
      byUsername: string;
    };
  };
  /** Escolhas gravadas do nível, quando ele já foi selado (edição do admin). */
  sealed: ILevelLock | null;
}

export interface IKitPlanChoice {
  setId: string;
  name: string;
  /** Set of an archetype: asked together with it. */
  archetypeId?: string;
  due: number;
  missing: number;
  chosen: string[];
  options: IOptionState[];
  /** The answer is written, not picked. */
  freeText: boolean;
  /** Ability that asks for the choice. */
  powerId?: string;
  /** Set this one lives within: see `narrowChoice`. */
  within?: {
    setId: string;
    name: string;
    held?: string;
    names: Record<string, string>;
  };
  /** Name of the parent set still to be chosen. */
  waiting?: string;
}

export interface IKitTechniqueState {
  powerId: string;
  eligible: boolean;
  reasons: string[];
  notes: string[];
  /** Internal option the technique asks for. */
  options?: IOptionState[];
  /** Set the options come from: a level choice may draw from it too. */
  optionSet?: { id: string; name: string };
  freeText: boolean;
  /** Archetype of an exclusive technique. */
  archetypeId?: string;
  archetypeName?: string;
}

export interface IKitArchetypeOption {
  id: string;
  name: string;
  eligible: boolean;
  reasons: string[];
  notes: string[];
  choices: IKitPlanChoice[];
  abilities: IClassViewPower[];
  /** Exclusive techniques it opens. */
  techniques: IClassViewPower[];
  image?: IClassViewImage;
  roles: string[];
  quote?: string;
  description: string[];
  /** Maximum HP before and after taking it, when it moves. */
  hpMax?: { from: number; to: number };
  /** The Hit Die it changes, on every level. */
  hitDie?: { from: number; to: number };
  /** Maximum Chi before and after taking it, when it moves. */
  chiMax?: { from: number; to: number };
  /** The Chi die it changes, from `fromLevel` on. */
  chiDie?: {
    from: number;
    to: number;
    fromLevel: number;
    /** Set when it also swaps the class's attribute (`from`) for another. */
    swap?: { attribute: AttributeKey; mod: number; from: AttributeKey };
  };
  /** It casts: by circle (index 0 = cantrips), the level each one opens at. */
  casting?: { opensAt: number[] };
  /** The Mana reserve it gives; `from` 0 = the sheet has none today. */
  mana?: {
    from: number;
    to: number;
    die: number;
    attribute: AttributeKey;
    mod: number;
    fromLevel: number;
  };
}

/** What a class 2.0 sheet may pick, in a level-up or for a pending. */
export interface IKitPicksView {
  /** Archetype of the sheet, or the one being previewed. */
  archetypeId: string | null;
  techniques: {
    /** Open slots, one entry each. */
    openSlots: number[];
    /** Race without Chi: a slot nothing can fill may be left open. */
    noChi?: boolean;
    /** What the sheet holds, to rebuild on retraining. */
    current: ISheetTechnique[];
    /** Every visible technique, locked or not. */
    powers: IClassViewPower[];
    bySlot: Record<number, IKitTechniqueState[]>;
    /** `bySlot` as judged by the retraining, while it is open. */
    retrainBySlot?: Record<number, IKitTechniqueState[]>;
  };
  choices: IKitPlanChoice[];
  /** `null` when there is no archetype to choose. */
  archetype: null | {
    retrain: boolean;
    options: IKitArchetypeOption[];
  };
}

export interface IKitPlanPool {
  die: number;
  fixed: number;
  conMod: number;
  /** Maximum on the sheet now. */
  max: number;
  roll: ILevelPlan['hp']['roll'];
  /** A roll on another die is converted to this one (Chi). */
  converts?: boolean;
  /**
   * The attribute an archetype uses instead of the class's (`earlier`) from
   * `fromLevel` on; `conMod` is then its modifier, and `earlierMod` the class
   * one's, for the levels before.
   */
  swap?: {
    attribute: AttributeKey;
    fromLevel: number;
    earlier: AttributeKey;
    earlierMod: number;
  };
  /** The attribute that feeds the pool, when it is not CON. */
  attribute?: AttributeKey;
  /** What the previewed archetype adds to the levels already concluded. */
  retro?: number;
}

export interface IKitPlanMana {
  label: string;
  attribute: AttributeKey;
  fromLevel: number;
  first: boolean;
}

export interface IKitLevelPlan extends IKitPicksView {
  edition: 2;
  level: number;
  earned: number;
  className: string;
  playerName: string;
  proficiency: { from: number | null; to: number | null };
  /** Abilities the level grants on its own. */
  autoFeatures: IClassViewPower[];
  universal: null | {
    attributePoints: number;
    generalTalents: number;
    talentOptions: IPlanTalent[];
  };
  attributes: Record<AttributeKey, { total: number; base: number }>;
  hp: IKitPlanPool;
  energy: null | (IKitPlanPool & { label: string });
  /**
   * `null` without a Mana archetype (sheet or preview) or below its first
   * level. `conMod` is the modifier of `attribute`, not of CON. `first`: the
   * level gives `die + conMod` with no roll and no choice. `retro` is what the
   * levels already concluded add when the archetype is only previewed.
   */
  mana: null | (IKitPlanPool & IKitPlanMana);
  sealed: ILevelLock | null;
}

// ── Contas puras ─────────────────────────────────────────

/**
 * Lê o dado de vida da classe. `hpPerLevel` tem várias grafias no códice
 * ("1d8 (ou 5)", "1d10(ou 6)", "1d12 (ou 8 )", "d6"), então o dado e o valor
 * fixo saem por padrão. Sem valor fixo escrito, vale a média arredondada para
 * cima (d8 → 5). Sem dado, `null`: a ficha pede a "Vida máxima" à mão.
 */
export function parseHitDie(
  hpPerLevel?: string,
  hitDie?: string
): { die: number; fixed: number } | null {
  const text = `${hpPerLevel ?? ''} ${hitDie ?? ''}`;
  const die = text.match(/\bd(\d{1,3})\b|\d+\s*d(\d{1,3})\b/i);
  const sides = Number(die?.[1] ?? die?.[2]);
  if (!Number.isFinite(sides) || sides < 2) return null;
  const fixed = hpPerLevel?.match(/\(\s*ou\s*(\d+)/i)?.[1];
  return {
    die: sides,
    fixed: fixed ? Number(fixed) : Math.floor(sides / 2) + 1,
  };
}

/**
 * Confere a resposta a uma característica com escolha e devolve o valor limpo,
 * ou `null` se for inválida. Lista fechada: só uma das opções. Com `freeText`:
 * uma opção OU um texto não vazio de até `FREE_TEXT_MAX`. O servidor usa isto
 * no selo; a tela só o espelha.
 */
export function normalizeFeaturePick(
  item: Pick<IPlanFeaturePick, 'options' | 'freeText'>,
  raw: unknown
): string | null {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;
  if (item.options.includes(value)) return value;
  if (item.freeText && value.length <= FREE_TEXT_MAX) return value;
  return null;
}

/** Os ganhos de espaços de um nível sobre o anterior, por círculo. */
export function spellAdds(
  slots: number[],
  prevSlots: number[]
): { circle: number; add: number }[] {
  const adds: { circle: number; add: number }[] = [];
  slots.forEach((n, i) => {
    const add = n - (prevSlots[i] ?? 0);
    if (add > 0) adds.push({ circle: i + 1, add });
  });
  return adds;
}

/**
 * Quantas magias o nível deixa PREPARAR: uma por espaço novo, limitada pelo que
 * ainda cabe no total de espaços e pelo que há no grimório. Todas as magias da
 * classe até o maior círculo já são conhecidas; preparar é que tem limite.
 * Magia faltando deixa a vaga aberta e não trava o selo.
 */
export function spellNeed(args: {
  slotsNew: number;
  room: number;
  available: number;
}): number {
  return Math.max(0, Math.min(args.slotsNew, args.room, args.available));
}

export interface IAttributeState {
  base: number;
  raceBonus?: number;
  classBonus?: number;
  evolutionBonus?: number;
  /** Cut at 20 on creation (lib/creation.ts). */
  capped?: boolean;
  total: number;
  modifier: number;
}

/** Soma pontos ao valor base e refaz total e modificador. */
export function addAttributePoints(
  stats: Record<string, Partial<IAttributeState> | undefined>,
  points: Partial<Record<AttributeKey, number>>
): Record<string, IAttributeState> {
  const out: Record<string, IAttributeState> = {};
  for (const key of ATTRIBUTE_KEYS) {
    const cur = stats[key] ?? {};
    const base = Number(cur.base ?? cur.total ?? 10);
    const raceBonus = Number(cur.raceBonus) || 0;
    const classBonus = Number(cur.classBonus) || 0;
    const evolutionBonus = Number(cur.evolutionBonus) || 0;
    const nextBase = base + (points[key] ?? 0);
    const sum = nextBase + raceBonus + classBonus + evolutionBonus;
    const total = cur.capped ? Math.min(sum, ATTRIBUTE_CAP) : sum;
    out[key] = {
      base: nextBase,
      raceBonus,
      classBonus,
      ...(evolutionBonus ? { evolutionBonus } : {}),
      ...(cur.capped ? { capped: true } : {}),
      total,
      modifier: modifierOf(total),
    };
  }
  return out;
}

/** O ganho de vida do nível: dado (ou fixo) + CON deste nível, no mínimo 1. */
export const hpGainOf = (base: number, conMod: number) =>
  Math.max(1, base + conMod);

/** A rolagem de um dado de `sides` faces. `random` injetável para teste. */
export const rollDie = (sides: number, random: () => number = Math.random) =>
  1 + Math.floor(random() * sides);

/** A novidade ainda vale? Some depois de 7 dias. */
export const noveltyActive = (n: INovelty, now: number = Date.now()) =>
  now - new Date(n.at).getTime() < NOVELTY_DAYS * 24 * 3600 * 1000;
