import { randomInt, randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import PlayerModel from '../db/players/players';
import UserModel from '../db/users/users';
import CharacterClassModel from '../db/classes/classes';
import SpellModel from '../db/spells/spells';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import CreationRollModel from '../db/playerProgress/creationRolls';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassLevel } from '../db/classes/class.d';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { ICreationState, IReviewEntry } from '../db/players/player.d';
import type { PlayerEventKind } from '../db/playerProgress/playerProgress';
import type { IClassKit } from '../db/classes/classKit.d';
import type { ICreationKit } from '../db/players/player.d';
import { stripUnsafeKeys } from '../lib/sanitize';
import { hitDieSides, maxHp } from '../lib/classRules';
import { opensAt } from '../lib/classRules/casting';
import { classEnergyAttribute, manaRuleOf } from '../lib/classRules/hp';
import {
  assertCreationSpells,
  creationSource,
  listedRepertoire,
  lostSpells,
} from './kitSpells.service';
import { orderDeityName } from './devotion.service';
import {
  isPrincipalFaith,
  withPrincipalFaith,
} from '../lib/pantheon/devotionRules';
import { LevelUpError } from './levelUp.service';
import { readerView } from '../lib/classRules/readerView';
import { KitRuleError, poolDie } from '../lib/levelUpKit';
import {
  applyStartingKit,
  backpackWith,
  creationSheetOf,
  eligibleTechniques,
  grantOptions,
  kitCreationIssues,
  mergeKitDraft,
  startingExtras,
  startingKitChanged,
  usableKitPicks,
  type IStartingDesired,
} from '../lib/creationKit';
import {
  kitCreationView,
  loadCreationKit,
  type IKitCreationView,
  type IKitLoaded,
} from './kitCreation.service';
import { loadSnapshots } from './sheetEquipment';
import ItemModel from '../db/items/items';
import {
  applyShopDelivery,
  cartRefusal,
  parseCreationCart,
  planCreationShop,
  sameDelivery,
  spentOf,
} from '../lib/creationShop';
import type { IShopItem } from '../lib/sheetPurchase';
import { readInventory } from '../lib/sheetItems';
import { MAX_PROFICIENCY, setStaffLevel, skillTotal } from '../lib/skills';
import { OWN_SHEET_MESSAGE } from '../lib/sheetAccess';
import { isImageUrl, isUploadedImageUrl } from '../lib/imageUrl';
import { modifierOf, type AttributeKey } from '../lib/stats';
import { xpToNext } from '../lib/xp';
import {
  parseHitDie,
  type IPlanFeaturePick,
  type IPlanGrant,
} from '../lib/levelUp';
import {
  ATTRIBUTES,
  SKILL_ATTR,
  SKILL_NAMES,
  attributeTotals,
  canFitAttributeCap,
  capAttributeTotals,
  checkGrantPicks,
  emptyGrantPicks,
  skillSources,
  skillSourcesIssue,
  type ICreationGrantPicks,
  castingNumbers,
  checkBase,
  checkLevel1Picks,
  creationIssues,
  level1Hp,
  parseGilFormula,
  parseSavingThrows,
  parseSkillChoice,
  rollAttributeSets,
  rollGil,
  type AttributeMethod,
  type Base,
  type CreationStep,
  type ICreationInput,
  type IIssue,
  type PlayerStatus,
} from '../lib/creation';
import {
  evolutionBonusOf,
  type IOriginView,
  type ISheetCrossEvolution,
  type ISheetOriginCity,
} from '../lib/crossEvolution';
import {
  CHOOSABLE_ORIGINS,
  ORIGIN_DIE,
  originBySlug,
  originForRoll,
  type Sex,
} from '../lib/originCities';
import {
  findCrossEvolution,
  hasOfferRecords,
  offeredEvolution,
  planStaffOrigin,
} from './crossEvolution.service';
import {
  checkRacialPicks,
  effectiveSubrace,
  isMixed,
  raceBonus,
  raceLanguages,
  sumGrants,
  type ISpeedSpec,
} from '../lib/raceRules';
import {
  NO_WALKING_SPEED_MESSAGE,
  hybridLanguages,
  racialGrantsFor,
  realignGrantPicks,
  sheetSpeed,
  type IHybridBook,
} from '../lib/hybrid/sheet';
import {
  builderRaces,
  hybridRuleKey,
  toClientRow,
  type IHybridContext,
} from '../lib/hybrid/client';
import { hybridPointsOf } from '../lib/hybrid/rules';
import { getClassifiedRaces, getHybridRows } from './hybridMatrix.service';
import {
  hybridClientView,
  loadHybrid,
  type IHybridEval,
} from './hybridSheet.service';
import { ATTRIBUTE_LABELS } from '../lib/levelUp';
import {
  archetypePickOf,
  classSlug as grantClassSlug,
  featureKey,
} from '../db/l10n/classes';
import {
  resolveOneOfNames,
  type IGrantDefinition,
} from '../lib/grantedTalents';
import { featureSourceRef } from '../lib/talentGrants';
import { loadGrantsForSheet } from './talentGrants.service';
import { getTalentOptions } from './talent.service';
import TalentModel from '../db/talents/talents';
import type ITalentDoc from '../db/talents/talent.d';
import { GENERAL_TALENT_FIELDS, generalTalentOption } from './talentCatalog';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
  talentNameKeys,
} from '../lib/talentLock';
import { getRaceCatalog } from './race.service';
import { raceChoiceIssues } from './raceTraits.service';
import { getPlayerById, updatePlayerById } from './player.service';
import { normalizeStats } from '../lib/staffStats';
import {
  normalizeSkills,
  normalizeSpellDC,
  SheetEditError,
  assertHiddenPoolsUntouched,
  normalizeFaith,
  normalizeFragments,
} from './sheetEdit';
import { applyKitFaith } from './kitConPools';
import { faithMaxOf } from '../lib/classRules/faith';
import { pickWritablePlayerFields } from '../db/players/publicFields';
import {
  parseStaffSpeed,
  sameStaffSpeed,
  staffSpeedChange,
} from '../lib/staffSpeed';
import { planSheetSpeed } from './sheetSpeed.service';
import { getClassCasting } from './classSpells.service';
import {
  PlayerSheetError,
  assertSpellLimits,
  deriveGrantsFor,
  guardUniqueAfterWrite,
  loadClassForTalents,
  prepareSheetLinksWrite,
  type IStoredSheetLinks,
} from './playerSheetLinks.service';
import { auditActor, type IActor } from './levelUp.service';
import { rawSheet, recordAudit } from './sheetAudit';

/**
 * Criação da ficha: a staff abre uma ficha vazia para uma conta do fórum, a dona
 * a preenche no nível 1 (rascunho no servidor), envia, e a staff aprova ou
 * devolve com observações.
 *
 * Permissão em duas camadas, relidas do banco a cada chamada (como a subida de
 * nível): a DONA mexe no rascunho enquanto a ficha não está aprovada; o ADMIN
 * mexe sempre. Nada aqui amplia a edição geral da ficha: são rotas à parte, com
 * escopo de criação, e a rota de edição livre segue só de admin.
 *
 * Sem 'use server': exporta classe de erro e tipos, e só roda no servidor.
 */

export class CreationError extends Error {
  status: number;
  issues?: IIssue[];
  constructor(message: string, status = 400, issues?: IIssue[]) {
    super(message);
    this.name = 'CreationError';
    this.status = status;
    this.issues = issues;
  }
}

type Doc = Record<string, unknown>;
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const STEPS: CreationStep[] = [
  'identidade',
  'origem',
  'raca',
  'classe',
  'atributos',
  'nivel1',
  'pericias',
  'magias',
  'equipamento',
  'historia',
];

// ── Carga ────────────────────────────────────────────────

interface ISheet extends Doc {
  _id: Types.ObjectId;
  slug: string;
  status?: PlayerStatus;
  name?: string;
  classId?: unknown;
  raceId?: unknown;
  raceChoice?: Doc;
  creation?: ICreationState;
  review?: IReviewEntry[];
  equipment?: Doc;
  level?: number;
  updatedAt?: unknown;
  featurePicks?: unknown;
  grantPicks?: unknown;
  proficiencies?: Doc;
  playerSpellcasting?: { spellRefs?: { spellId: string }[] } & Doc;
  ownerForumUserId?: number;
  ownerUsername?: string;
  image?: string;
  sex?: Sex;
  originCity?: ISheetOriginCity;
  crossEvolution?: ISheetCrossEvolution;
}

async function loadSheet(id: string): Promise<ISheet> {
  if (!OBJECT_ID.test(id))
    throw new CreationError('Ficha não encontrada.', 404);
  const sheet = await PlayerModel.findById(id).lean<ISheet>();
  if (!sheet) throw new CreationError('Ficha não encontrada.', 404);
  return sheet;
}

function assertInCreation(sheet: ISheet) {
  if (!sheet.status) {
    throw new CreationError('Esta ficha não passou pela criação.', 409);
  }
}

/** Edita o rascunho: a dona até a aprovação, o admin sempre. */
function assertCanEdit(actor: IActor, sheet: ISheet) {
  assertInCreation(sheet);
  if (actor.isStaff) return;
  if (!actor.isOwner) {
    throw new CreationError(
      'Só a dona da ficha ou um admin pode editá-la.',
      403
    );
  }
  if (sheet.status === 'approved') {
    throw new CreationError(
      'A ficha já foi aprovada: daqui em diante, só a subida de nível.',
      403
    );
  }
}

/**
 * Escrita no rascunho: além da permissão, a ficha precisa estar de fato no
 * nível 1 e fora da aprovação. Os derivados são refeitos para o nível 1; numa
 * ficha que já subiu eles corromperiam o que a subida selou. O admin edita uma
 * ficha aprovada pelo editor completo, não por aqui.
 */
function assertWritable(actor: IActor, sheet: ISheet) {
  assertCanEdit(actor, sheet);
  if (sheet.status === 'approved') {
    throw new CreationError(
      'A ficha já foi aprovada: use o editor completo da ficha.',
      409
    );
  }
  if ((Number(sheet.level) || 1) > 1) {
    throw new CreationError('A ficha já passou do nível 1.', 409);
  }
}

/** Filtro de escrita: a dona nunca grava numa ficha aprovada. */
const writeFilter = (id: string, actor: IActor) => ({
  _id: id,
  ...(actor.isStaff ? {} : { status: { $ne: 'approved' as const } }),
});

function assertAdmin(actor: IActor) {
  if (!actor.isStaff) {
    throw new CreationError(
      actor.isOwner && actor.hasStaffRole
        ? OWN_SHEET_MESSAGE
        : 'Só a staff pode fazer isto.',
      403
    );
  }
}

// ── Contexto: raça, classe e magias ──────────────────────

export interface IClassInfo {
  id: string;
  slug: string;
  name: string;
  hitDie: number | null;
  hpAtFirstLevel?: string;
  skills: { n: number | null; list: string[] };
  savingThrows: AttributeKey[];
  spellcastingAbility?: AttributeKey;
  startingGil?: string;
  proficiencyBonus: number;
  /** Concessões do nível 1 que são escolha, com os nomes das opções. */
  featureChoices: { options: string[] }[];
  /** Características garantidas do nível 1. */
  autoFeatures: string[];
  /** Texto de cada característica do nível 1 (opção ou garantida), por nome. */
  featureText: Record<string, string>;
  /**
   * Características garantidas do nível 1 que mandam escolher algo que não é
   * talento (`choice`: a arma do Armeiro). Só as de opção única: as de várias
   * opções já são o passo "Característica".
   */
  featurePicks: IPlanFeaturePick[];
  /** Concessões `oneOf` do nível 1 (Estilo do Atirador), com as opções resolvidas. */
  grantPicks: IPlanGrant[];
  cantripsKnown: number;
  slots: number[];
  preparedLimit: number;
  maxCircle: number;
  caster: boolean;
  /**
   * Class 2.0 that casts from level 1: `cantripsKnown` and `preparedLimit`
   * are the spells to learn, the latter following the sheet's attribute.
   */
  repertoire?: {
    cantrips: number;
    spells: number;
    perLevel: number;
    opensAt: number[];
  };
  /** Class 2.0 only. `locked` = unfinished, and the reader is not staff. */
  kit?: Partial<IKitCreationView> & { locked?: boolean };
}

export interface ICreationContext {
  race: IRaceCatalogEntry | null;
  parents: IRaceCatalogEntry[];
  klass: IClassInfo | null;
  /** Point-based mixed race only: cost, eligibility and what it gives. */
  hybrid?: IHybridContext;
}

/** The server's context: `engine` carries the matrix and never leaves. */
interface IServerContext extends ICreationContext {
  engine?: IHybridEval;
  kit?: IKitLoaded;
}

const EMPTY_BOOK: IHybridBook = { races: new Map(), rows: [] };

const CLASS_FIELDS =
  'name slug hitDie hpAtFirstLevel hpPerLevel startingGil spellcastingAbility proficiencies levels features isSpellcaster edition kit';

const cleanName = (raw: string) =>
  raw.replace(/\s*\((?:escolha|escolher)[^)]*\)/i, '').trim();

/**
 * As escolhas do nível 1 que a tabela não mostra como "uma OU outra": as
 * características com `choice` e as concessões `oneOf`. Só valem as
 * características GARANTIDAS (célula de opção única), as mesmas que a derivação
 * da ficha considera alcançadas no nível 1; o selo da subida faz o equivalente
 * para os níveis seguintes.
 */
async function loadLevel1Picks(
  klass: ICharacterClass & Doc,
  row: IClassLevel | undefined
): Promise<Pick<IClassInfo, 'featurePicks' | 'grantPicks'>> {
  const features = new Map(
    (klass.features ?? []).map((f) => [featureKey(f.name), f] as const)
  );
  // Os nomes garantidos no nível 1, na ordem da tabela, sem repetir.
  const reached: string[] = [];
  for (const cell of row?.grants ?? []) {
    if (cell.options.length !== 1) continue;
    const [option] = cell.options;
    if (option.requiresPrerequisite) continue;
    const pick = archetypePickOf(option.name);
    const name = pick ? pick.rest : cleanName(option.name);
    if (name && !reached.some((n) => featureKey(n) === featureKey(name))) {
      reached.push(name);
    }
  }

  const featurePicks: IPlanFeaturePick[] = [];
  for (const name of reached) {
    const key = featureKey(name);
    const feature = features.get(key);
    if (!feature?.choice) continue;
    featurePicks.push({
      feature: key,
      name: feature.name,
      description: feature.description ?? '',
      label: feature.choice.label,
      options: feature.choice.options ?? [],
      freeText: feature.choice.freeText === true,
    });
  }

  const refs = new Set(
    reached.map((name) =>
      featureSourceRef(
        klass.slug,
        grantClassSlug(features.get(featureKey(name))?.name ?? name)
      )
    )
  );
  const defs = (await loadGrantsForSheet({
    classSlug: klass.slug,
  })) as IGrantDefinition[];
  const due = defs.filter(
    (d) =>
      d.sourceKind === 'feature' &&
      (d.sourceLevel ?? 1) === 1 &&
      refs.has(d.ref) &&
      d.grants.some((g) => g.target.kind === 'oneOf')
  );
  if (due.length === 0) return { featurePicks, grantPicks: [] };

  // Nome do catálogo (ou fora dele) e pré-requisito, como no plano da subida.
  const catalog = await getTalentOptions(String(klass._id));
  const byName = new Map<string, (typeof catalog)[number]>();
  for (const o of catalog) {
    for (const k of talentNameKeys(o.name)) {
      if (!byName.has(k)) byName.set(k, o);
    }
  }
  const known = buildKnownTalentNames(catalog.map((o) => o.name));
  const grantPicks: IPlanGrant[] = [];
  for (const def of due) {
    for (const g of def.grants) {
      if (g.target.kind !== 'oneOf') continue;
      // Uma concessão com `levels` só vale aqui se alcança o nível 1.
      const levels = g.levels?.length ? g.levels.filter((l) => l <= 1) : [1];
      for (const l of levels) {
        const names = resolveOneOfNames(def.ref, g.target, defs);
        const options = names.map((name) => {
          const [full, ...rest] = talentNameKeys(name);
          const found =
            byName.get(full) ?? rest.map((k) => byName.get(k)).find(Boolean);
          // Fora do catálogo escolhe-se pelo nome: não há texto para conferir.
          if (!found) {
            return {
              name,
              description: '',
              offCatalog: true,
              ok: true,
              missing: [] as string[],
            };
          }
          // Com `ignorePrerequisites` nada trava; sem ele, o pré-requisito não
          // cumprido aparece desabilitado com o motivo, nunca some. No nível 1
          // a ficha ainda não possui talento algum.
          const missing =
            g.ignorePrerequisites === true
              ? []
              : talentLockReasons(found, {
                  level: 1,
                  className: klass.name,
                  known,
                  owned: ownedTalentNames([]),
                });
          return {
            name: found.name,
            description: found.description ?? '',
            ok: missing.length === 0,
            missing,
          };
        });
        grantPicks.push({
          id: `${def.ref}#${g.id}${g.levels?.length ? `@${Math.max(l, 1)}` : ''}`,
          origin: def.sourceName,
          need: g.count && g.count > 1 ? g.count : 1,
          ...(g.ignorePrerequisites !== undefined
            ? { ignorePrerequisites: g.ignorePrerequisites }
            : {}),
          ...(g.treatAs ? { treatAs: true } : {}),
          ...(g.note ? { note: g.note } : {}),
          options,
        });
      }
    }
  }
  return { featurePicks, grantPicks };
}

/** A class 2.0: everything comes from the `kit`, the legacy tables do not. */
function kitClassInfo(
  id: string,
  klass: ICharacterClass & Doc,
  kit: IClassKit
): IClassInfo {
  const creation = kit.creation;
  const base = readerView(kit).abilities.filter((p) =>
    kit.powers.some(
      (k) => k.id === p.id && k.origin === 'base' && (k.level ?? 1) === 1
    )
  );
  return {
    id,
    slug: klass.slug,
    name: klass.name,
    hitDie: hitDieSides(kit.hitDie),
    skills: creation
      ? { n: creation.skills.count, list: creation.skills.list }
      : { n: null, list: [] },
    savingThrows: creation?.savingThrows.fixed ?? [],
    proficiencyBonus:
      kit.progression.find((l) => l.level === 1)?.proficiencyBonus ?? 2,
    featureChoices: [],
    autoFeatures: base.map((p) => p.name),
    featureText: Object.fromEntries(base.map((p) => [p.name, p.description])),
    featurePicks: [],
    grantPicks: [],
    ...kitCasting(kit),
  };
}

/** What the class itself casts at level 1; an archetype only comes later. */
function kitCasting(kit: IClassKit) {
  const rule = kit.casting;
  const maxCircle = rule
    ? opensAt(rule).filter((level) => level <= 1).length - 1
    : -1;
  if (!rule?.known || maxCircle < 0) {
    return {
      cantripsKnown: 0,
      slots: [] as number[],
      preparedLimit: 0,
      maxCircle: 0,
      caster: false,
    };
  }
  return {
    cantripsKnown: rule.known.cantrips,
    slots: [] as number[],
    // Without an attribute yet; see `withRepertoire`.
    preparedLimit: Math.max(1, rule.known.spells),
    maxCircle,
    caster: true,
    spellcastingAbility: rule.attribute,
    repertoire: { ...rule.known, opensAt: opensAt(rule) },
  };
}

/** The class as this sheet's attribute makes it. */
function withRepertoire(
  klass: IClassInfo | null,
  sheet: ISheet
): IClassInfo | null {
  if (!klass?.repertoire || !klass.spellcastingAbility) return klass;
  const stats = sheet.playerStats as
    | Partial<Record<AttributeKey, { total?: number }>>
    | undefined;
  const total = stats?.[klass.spellcastingAbility]?.total;
  return {
    ...klass,
    preparedLimit: Math.max(
      1,
      klass.repertoire.spells + modifierOf(Number(total ?? 10))
    ),
  };
}

/** Nothing of an unfinished class for who is not staff. */
const lockedClassInfo = (info: IClassInfo): IClassInfo => ({
  ...info,
  hitDie: null,
  skills: { n: null, list: [] },
  savingThrows: [],
  autoFeatures: [],
  featureText: {},
  caster: false,
  cantripsKnown: 0,
  preparedLimit: 0,
  repertoire: undefined,
  kit: { locked: true },
});

export async function loadClassInfo(
  classId: unknown
): Promise<IClassInfo | null> {
  const id = String(classId ?? '');
  if (!OBJECT_ID.test(id)) return null;
  const klass = await CharacterClassModel.findById(id)
    .select(CLASS_FIELDS)
    .lean<ICharacterClass & Doc>();
  if (!klass) return null;
  if (klass.edition === 2 && klass.kit) {
    return kitClassInfo(id, klass, klass.kit);
  }
  const row = (klass.levels ?? []).find((l) => l.level === 1);
  const casting = await getClassCasting(id, 1, klass);
  const die = parseHitDie(klass.hpPerLevel, klass.hitDie);
  const grants = row?.grants ?? [];
  return {
    id,
    slug: klass.slug,
    name: klass.name,
    hitDie: die?.die ?? null,
    hpAtFirstLevel: klass.hpAtFirstLevel,
    skills: parseSkillChoice(klass.proficiencies?.skills),
    savingThrows: parseSavingThrows(klass.proficiencies?.savingThrows),
    spellcastingAbility: klass.spellcastingAbility,
    startingGil: klass.startingGil,
    proficiencyBonus: row?.proficiencyBonus ?? 2,
    featureChoices: grants
      .filter((g) => g.options.length > 1)
      .map((g) => ({ options: g.options.map((o) => o.name) })),
    autoFeatures: grants
      .filter((g) => g.options.length === 1)
      .map((g) => g.options[0].name),
    featureText: Object.fromEntries(
      grants.flatMap((g) =>
        g.options.map((o) => [
          o.name,
          (klass.features ?? []).find(
            (f) => featureKey(f.name) === featureKey(o.name)
          )?.description ?? '',
        ])
      )
    ),
    ...(await loadLevel1Picks(klass, row)),
    cantripsKnown: casting?.cantripsKnown ?? 0,
    slots: casting?.slots ?? [],
    preparedLimit: casting?.preparedLimit ?? 0,
    maxCircle: casting?.maxCircle ?? 0,
    caster: !!casting,
  };
}

async function loadContext(sheet: ISheet): Promise<IServerContext> {
  const raceId = String(sheet.raceId ?? '');
  const [race] = OBJECT_ID.test(raceId)
    ? await getRaceCatalog({ _id: raceId })
    : [];
  const parentSlugs = Array.isArray(sheet.raceChoice?.parents)
    ? (sheet.raceChoice.parents as string[])
    : [];
  const parents =
    parentSlugs.length > 0
      ? await getRaceCatalog({ slug: { $in: parentSlugs } })
      : [];
  const choice = sheet.raceChoice as ICitizenRaceChoice | undefined;
  const engine = await loadHybrid(race, choice);
  const klass = await loadClassInfo(sheet.classId);
  const kit = klass
    ? await loadCreationKit(sheet.classId, sheet.raceId, sheet.raceChoice)
    : null;
  return {
    race: race ?? null,
    parents,
    klass,
    ...(kit ? { kit } : {}),
    ...(engine
      ? {
          engine,
          hybrid: hybridClientView(
            race,
            choice,
            engine,
            sheet.creation?.staffSpeed
          ),
        }
      : {}),
  };
}

async function spellCounts(refs: { spellId: string }[]) {
  const ids = refs.map((r) => r.spellId).filter((i) => OBJECT_ID.test(i));
  if (ids.length === 0) return { cantrips: 0, prepared: 0 };
  const docs = await SpellModel.find({ _id: { $in: ids } })
    .select('circle')
    .lean<{ circle: number }[]>();
  return {
    cantrips: docs.filter((d) => d.circle === 0).length,
    prepared: docs.filter((d) => d.circle > 0).length,
  };
}

const rollSumsOf = async (sheetId: Types.ObjectId) => {
  const roll = await CreationRollModel.findOne({
    playerId: sheetId,
    kind: 'attributes',
  }).lean();
  return roll?.sums;
};

const sheetEvolutionBonus = async (sheet: ISheet) =>
  evolutionBonusOf(await findCrossEvolution(sheet.crossEvolution?.slug));

/** As concessões da raça (e da sub-raça que vale) e o que já foi escolhido. */
function grantsOf(ctx: IServerContext, sheet: ISheet) {
  const choice = sheet.raceChoice;
  const sub = ctx.race
    ? effectiveSubrace(
        ctx.race,
        typeof choice?.subrace === 'string' ? choice.subrace : undefined
      )
    : undefined;
  const entries = racialGrantsFor(
    ctx.race ?? undefined,
    choice as ICitizenRaceChoice | undefined,
    ctx.engine?.book ?? EMPTY_BOOK
  );
  const totals = sumGrants(entries);
  const raw: ICreationGrantPicks = {
    ...emptyGrantPicks(),
    ...(sheet.creation?.grants ?? {}),
  };
  // O que passa do total atual (a raça trocou e a escolha ficou gravada) não
  // vale: some da derivação. `raw` guarda o gravado para o aviso da dona.
  const picks: ICreationGrantPicks = {
    skills: raw.skills.slice(0, totals.skills),
    talents: raw.talents.slice(0, totals.talents),
    languages: raw.languages.slice(0, totals.languages),
    versatile: raw.versatile.slice(0, totals.versatile),
  };
  return { entries, totals, picks, raw, sub };
}

const classSkillsOf = (sheet: ISheet) => sheet.creation?.classSkills ?? [];

/** Habilidades raciais com escolha de criação ainda sem resposta (mensagens). */
function pendingTraitOptionsOf(ctx: ICreationContext, sheet: ISheet): string[] {
  if (!ctx.race) return [];
  return raceChoiceIssues(
    ctx.race,
    sheet.raceChoice as ICitizenRaceChoice | undefined
  )
    .filter((issue) => issue.step === 'opcoes')
    .map((issue) => issue.message);
}

/** An unfinished class 2.0 is the staff's alone. */
const lockedFor = (ctx: IServerContext, viewer?: Pick<IActor, 'isStaff'>) =>
  !!ctx.kit && !ctx.kit.published && viewer?.isStaff === false;

const unavailableMessage = (name?: string) =>
  `${name ?? 'Esta classe'} está em reformulação: escolha outra classe.`;

// ── Shop of the creation ─────────────────────────────────

async function shopItems(
  cart: readonly { itemId: string }[]
): Promise<Map<string, IShopItem>> {
  const ids = cart.map((l) => l.itemId).filter((i) => OBJECT_ID.test(i));
  if (!ids.length) return new Map();
  const docs = await ItemModel.find({ _id: { $in: ids } })
    .select('name kind price offShop packSize')
    .lean<(IShopItem & { _id: unknown })[]>();
  return new Map(docs.map((d) => [String(d._id), d]));
}

/** The starting Gil of a class for this sheet: fixed (2.0) or the stored roll. */
async function shopBudget(
  sheetId: Types.ObjectId,
  classId: string
): Promise<number | undefined> {
  if (!OBJECT_ID.test(classId)) return undefined;
  const klass = await CharacterClassModel.findById(classId)
    .select('slug edition kit.creation.gil')
    .lean<{
      slug: string;
      edition?: number;
      kit?: { creation?: { gil?: number } };
    }>();
  if (!klass) return undefined;
  const fixed = klass.edition === 2 ? klass.kit?.creation?.gil : undefined;
  if (fixed !== undefined) return fixed;
  const roll = await CreationRollModel.findOne({
    playerId: sheetId,
    kind: 'gil',
    classSlug: klass.slug,
  }).lean();
  return roll?.sums[0];
}

/** The cart priced with today's catalog. */
async function shopPlanOf(sheet: ISheet) {
  const cart = sheet.creation?.shop?.cart ?? [];
  const budget = await shopBudget(sheet._id, String(sheet.classId ?? ''));
  return {
    ...planCreationShop(cart, await shopItems(cart), budget),
    budget,
  };
}

/**
 * Before submitting or approving: a price or an item of the shop may have
 * changed since the last save. The sheet is recalculated and the step refused,
 * so nobody sends or approves a balance they have not seen.
 */
async function settleShop(id: string, sheet: ISheet, actor: IActor) {
  const shop = sheet.creation?.shop;
  if (sheet.status === 'approved' || (!shop?.cart && !shop?.granted)) return;
  const { lines } = await shopPlanOf(sheet);
  if (sameDelivery(shop.granted, lines)) return;
  await recompute(id);
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'creation-draft'
  );
  throw new CreationError(
    'A loja mudou desde a compra e o saldo foi recalculado. Confira o carrinho e tente de novo.',
    422
  );
}

/**
 * O que falta, no servidor, com as MESMAS regras que a tela usa. `viewer` só
 * importa numa classe 2.0 não publicada: sem ele, avalia como a staff.
 */
export async function evaluateSheet(
  sheet: ISheet,
  ctx?: IServerContext,
  viewer?: Pick<IActor, 'isStaff'>
) {
  const context = ctx ?? (await loadContext(sheet));
  const locked = lockedFor(context, viewer);
  const creation = sheet.creation ?? {};
  const counts = await spellCounts(sheet.playerSpellcasting?.spellRefs ?? []);
  const g = grantsOf(context, sheet);
  const klass = withRepertoire(context.klass, sheet);
  // An unpublished spell cannot be demanded from who cannot see it.
  const available =
    klass?.repertoire && !locked
      ? await listedRepertoire(klass.id, klass.maxCircle)
      : undefined;
  const input: ICreationInput = {
    name: sheet.name,
    race: context.race ?? undefined,
    raceChoice: sheet.raceChoice,
    blood: context.engine?.result,
    hybridIssues: context.engine?.result.issues,
    grantTotals: g.totals,
    grants: g.raw,
    sex: typeof sheet.sex === 'string' ? sheet.sex : undefined,
    ...(creation.originRoll
      ? {
          origin: {
            // Removed by the staff: nothing is left for the owner to roll.
            city: !!sheet.originCity || !!creation.originCleared,
            offerPending:
              !sheet.crossEvolution && !!(await offeredEvolution(sheet)),
          },
        }
      : {}),
    evolutionBonus: await sheetEvolutionBonus(sheet),
    evolutionByStaff: sheet.crossEvolution?.by === 'staff',
    // The point-based evaluation already lists the pending options.
    pendingTraitOptions: context.engine
      ? []
      : pendingTraitOptionsOf(context, sheet),
    klass: context.klass
      ? {
          skills: locked
            ? { n: classSkillsOf(sheet).length, list: [] }
            : context.klass.skills,
          featureChoiceCount: context.klass.featureChoices.length,
          featurePicks: context.klass.featurePicks,
          grantPicks: context.klass.grantPicks,
          cantripsKnown: Math.min(
            klass!.cantripsKnown,
            available?.cantrips ?? Infinity
          ),
          preparedLimit: Math.min(
            klass!.preparedLimit,
            available?.spells ?? Infinity
          ),
          caster: klass!.caster,
        }
      : undefined,
    method: creation.method,
    base: creation.base ?? {},
    rollSums:
      creation.method === 'roll' ? await rollSumsOf(sheet._id) : undefined,
    racialPicks: creation.racialPicks ?? [],
    featureChoices: creation.featureChoices ?? [],
    featurePicks: creation.featurePicks ?? [],
    grantPicks: creation.grantPicks ?? [],
    skills: classSkillsOf(sheet),
    cantrips: counts.cantrips,
    prepared: counts.prepared,
    soft: {
      equipment: !!String(sheet.equipment?.backpack ?? '').trim(),
      history:
        !!String(sheet.backstory ?? '').trim() &&
        !!String(sheet.appearance ?? '').trim(),
      portrait: !!sheet.image,
      extraLanguage: !!creation.extraLanguage,
    },
  };
  const issues = creationIssues(input);
  // The attribute may drop after the spells were picked.
  if (
    available &&
    sheet.status !== 'approved' &&
    (counts.cantrips > klass!.cantripsKnown ||
      counts.prepared > klass!.preparedLimit)
  ) {
    issues.push({
      step: 'magias',
      kind: 'required',
      message: `Magias demais: a classe aprende ${klass!.cantripsKnown} truques e ${klass!.preparedLimit} magias no nível 1.`,
    });
  }
  if (locked) {
    issues.push({
      step: 'classe',
      kind: 'required',
      message: unavailableMessage(context.klass?.name),
    });
  } else if (context.kit && sheet.status !== 'approved') {
    const { kit, race, items } = context.kit;
    issues.push(...kitCreationIssues(kit, race, creation.kit, items));
  }
  // Fontes de proficiência: sem repetir na mesma lista e no máximo duas
  // aplicações por perícia (o servidor já recusa ao salvar; aqui é o envio).
  const managed = !!context.race?.managed;
  const skillIssue = skillSourcesIssue(
    skillSources(classSkillsOf(sheet), g.entries, g.picks, { managed })
  );
  if (skillIssue) {
    issues.push({ step: 'pericias', kind: 'required', message: skillIssue });
  }
  // Raça 2.0: escolher perícia que já se tem é aviso, não recusa.
  const grantCheck = checkGrantPicks(
    g.totals,
    g.picks,
    classSkillsOf(sheet),
    [],
    g.entries,
    { managed }
  );
  // Point-based: the matrix may move a closed list under a stored pick.
  if (
    context.engine &&
    !grantCheck.ok &&
    grantCheck.message &&
    grantCheck.message !== skillIssue
  ) {
    issues.push({
      step: 'pericias',
      kind: 'required',
      message: grantCheck.message,
    });
  }
  for (const message of grantCheck.warnings) {
    issues.push({ step: 'pericias', kind: 'recommended', message });
  }
  if (context.race && lacksSpeed(context, sheet)) {
    issues.push({
      step: 'raca',
      kind: 'recommended',
      message: context.engine
        ? NO_WALKING_SPEED_MESSAGE
        : 'Deslocamento: a raça não define, a staff confirma.',
    });
  }
  if (sheet.status !== 'approved' && creation.shop?.cart?.length) {
    const plan = await shopPlanOf(sheet);
    for (const gone of plan.gone) {
      issues.push({
        step: 'equipamento',
        kind: 'required',
        message: `${gone.name ?? 'Um item'} saiu da loja: tire do carrinho.`,
      });
    }
    if (plan.over) {
      issues.push({
        step: 'equipamento',
        kind: 'required',
        message: `O carrinho da loja (${plan.total} gil) passa do Gil inicial (${plan.budget ?? 0}).`,
      });
    }
  }
  // O gil, quando a classe tem fórmula, vale o da rolagem gravada PARA ELA.
  // Depois da aprovação o gil é da ficha: a staff pode ter dado mais.
  if (
    sheet.status !== 'approved' &&
    context.klass &&
    parseGilFormula(context.klass.startingGil)
  ) {
    const roll = await CreationRollModel.findOne({
      playerId: sheet._id,
      kind: 'gil',
      classSlug: context.klass.slug,
    }).lean();
    const gil = sheet.equipment?.gil;
    if (!roll) {
      issues.push({
        step: 'equipamento',
        kind: 'recommended',
        message: 'O gil inicial da classe ainda não foi rolado.',
      });
    } else if (gil !== roll.sums[0] - spentOf(creation.shop?.granted)) {
      issues.push({
        step: 'equipamento',
        kind: 'required',
        message: 'O gil da ficha não confere com a rolagem da classe.',
      });
    }
  }
  return issues;
}

/** The sheet's speed: the race's (or both origins'), then the staff's. */
function speedOf(ctx: IServerContext, sheet: ISheet): ISpeedSpec {
  return sheetSpeed(
    ctx.race,
    sheet.raceChoice,
    ctx.engine,
    sheet.creation?.staffSpeed
  );
}

/** A point-based character may have other modes and still no walking. */
const lacksSpeed = (ctx: IServerContext, sheet: ISheet) => {
  const speed = speedOf(ctx, sheet);
  return ctx.engine
    ? speed.walk === undefined
    : Object.keys(speed).length === 0;
};

// ── Derivados ────────────────────────────────────────────

/**
 * Regrava tudo o que a ficha DERIVA do que a dona escolheu: totais de atributo
 * (base + raça + evolução), vida do nível 1, bônus de proficiência, resistências,
 * perícias, idiomas, características escolhidas e a conjuração da classe. É
 * chamada depois de cada escrita, então o documento nunca guarda um número que
 * não bate com as escolhas ao lado dele.
 */
/** A save racing this one changes what was read: derive again from the start. */
async function recompute(id: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await recomputeOnce(id)) return;
  }
  throw new CreationError(
    'A ficha mudou enquanto você editava. Tente de novo.',
    409
  );
}

async function recomputeOnce(id: string): Promise<boolean> {
  const sheet = await loadSheet(id);
  const ctx = await loadContext(sheet);
  const creation = sheet.creation ?? {};
  const set: Doc = {};
  const sub = effectiveSubrace(
    ctx.race ?? ({ subraces: [], name: '', slug: '' } as never),
    typeof sheet.raceChoice?.subrace === 'string'
      ? (sheet.raceChoice.subrace as string)
      : undefined
  );
  const evolution = await sheetEvolutionBonus(sheet);
  const byStaff = sheet.crossEvolution?.by === 'staff';
  const totals = capAttributeTotals(
    attributeTotals(
      creation.base ?? {},
      ctx.race ?? undefined,
      sub,
      creation.racialPicks ?? [],
      ctx.engine?.result,
      evolution
    ),
    canFitAttributeCap({
      method: creation.method,
      rollSums:
        creation.method === 'roll' ? await rollSumsOf(sheet._id) : undefined,
      race: ctx.race ?? undefined,
      subrace: sub,
      blood: ctx.engine?.result,
      evolution: byStaff ? {} : evolution,
    }),
    byStaff ? evolution : {}
  );
  const complete = ATTRIBUTES.every((k) => creation.base?.[k] !== undefined);
  const pb = ctx.klass?.proficiencyBonus ?? 2;

  if (complete) {
    const stats: Doc = {};
    const flat: Doc = {};
    for (const key of ATTRIBUTES) {
      const t = totals[key];
      stats[key] = {
        base: t.base,
        raceBonus: t.race,
        classBonus: 0,
        ...(t.evolution ? { evolutionBonus: t.evolution } : {}),
        ...(t.capped ? { capped: true } : {}),
        total: t.total,
        modifier: t.mod,
      };
      flat[key] = String(t.total);
    }
    set.playerStats = stats;
    set.stats = flat;
  }
  set.proficiencyBonus = pb;

  if (ctx.klass?.hitDie && complete) {
    const hp = level1Hp(ctx.klass.hitDie, totals.con.total);
    set['combat.hp.value'] = hp;
    set['combat.hp.formula'] =
      `${hp} (d${ctx.klass.hitDie} máximo + ${modifierOf(totals.con.total)} CON)`;
  }

  if (ctx.klass) {
    const saves = [...ctx.klass.savingThrows];
    const chosenSave = creation.kit?.saveChoice;
    if (
      chosenSave &&
      ctx.kit?.kit.creation?.savingThrows.choose.includes(chosenSave)
    ) {
      saves.push(chosenSave);
    }
    set['proficiencies.savingThrows'] = saves.map((k) => ({
      attribute: ATTRIBUTE_LABELS[k][1],
      value: totals[k].mod + pb,
    }));
    // As perícias da ficha: as da classe mais as concedidas pela raça (a
    // perícia versátil entra aqui também), sem repetir.
    const g = grantsOf(ctx, sheet);
    const sourceMap = skillSources(classSkillsOf(sheet), g.entries, g.picks, {
      managed: !!ctx.race?.managed,
    });
    // O ajuste do narrador vem por último, sem restrição de fonte: leva a
    // perícia direto ao nível dele (o teto é 2). Ele pode inclusive tirar a
    // fonte da classe ou da raça.
    // A decisão é definitiva: vale também depois que a dona troca classe, raça
    // ou escolhas, e a remoção fica marcada (`staffOverride`, sem fontes).
    const overridden = new Set<string>();
    for (const { name, level } of creation.staffSkills ?? []) {
      sourceMap.set(name, setStaffLevel(sourceMap.get(name) ?? [], level));
      overridden.add(name);
    }
    set['proficiencies.skills'] = [...sourceMap].map(([name, sources]) => {
      const attr = SKILL_ATTR[name];
      const level = Math.min(MAX_PROFICIENCY, sources.length);
      return {
        name,
        proficient: level > 0,
        proficiencySources: sources.slice(0, MAX_PROFICIENCY),
        value: skillTotal(attr ? totals[attr].mod : 0, level, pb),
        ...(overridden.has(name) ? { staffOverride: true } : {}),
      };
    });
    set.featureChoices = (creation.featureChoices ?? [])
      .filter(Boolean)
      .map((name) => ({ level: 1, name }));
    // As escolhas do nível 1 vão para o mesmo lugar e no mesmo formato que o
    // selo da subida grava (`level: 1`), então a ficha deriva e exibe sem nada
    // a mais. Só o nível 1 é refeito: as de níveis acima (a staff pode editar
    // uma ficha já subida) ficam como estão. Revalida contra a classe de agora.
    const picks = checkLevel1Picks(
      ctx.klass,
      creation.featurePicks,
      creation.grantPicks,
      true
    );
    const keep = <T extends { level?: number }>(stored: unknown): T[] =>
      (Array.isArray(stored) ? (stored as T[]) : []).filter(
        (p) => p?.level !== 1
      );
    set.featurePicks = [
      ...keep(sheet.featurePicks),
      ...(picks.ok ? picks.featurePicks : []).map((p) => ({ ...p, level: 1 })),
    ];
    set.grantPicks = [
      ...keep(sheet.grantPicks),
      ...(picks.ok ? picks.grantPicks : []).map((p) => ({ ...p, level: 1 })),
    ];

    // A class 2.0 derives DC and attack on the sheet itself.
    if (ctx.klass.caster && ctx.klass.spellcastingAbility && !ctx.kit) {
      const key = ctx.klass.spellcastingAbility;
      const nums = castingNumbers(totals[key].total, pb);
      set['playerSpellcasting.ability'] = ATTRIBUTE_LABELS[key][1];
      set['playerSpellcasting.saveDC'] = nums.saveDC;
      set['playerSpellcasting.attackBonus'] = nums.attackBonus;
      set['playerSpellcasting.casterLevel'] = 1;
    }
  }

  // O gil vale por classe: trocar de classe troca para a rolagem gravada dela,
  // ou esvazia (e exige rolar).
  const unsetGil: Doc = {};
  // Deslocamento: da raça (ou da sub-raça, se ela tiver o seu texto). Sem texto
  // (a Lapinara), a ficha fica sem deslocamento e a staff confirma.
  const speed = speedOf(ctx, sheet);
  if (Object.keys(speed).length > 0) set['combat.speed'] = speed;
  else unsetGil['combat.speed'] = '';
  const kitGil = ctx.kit?.kit.creation?.gil;
  if (kitGil !== undefined) {
    // Fixed by the class: never rolled.
    set['equipment.gil'] = kitGil;
    set['creation.startingGil'] = kitGil;
  } else if (ctx.klass) {
    const gil = await CreationRollModel.findOne({
      playerId: sheet._id,
      kind: 'gil',
      classSlug: ctx.klass.slug,
    }).lean();
    if (gil) {
      set['equipment.gil'] = gil.sums[0];
      set['creation.startingGil'] = gil.sums[0];
    } else {
      unsetGil['equipment.gil'] = '';
      unsetGil['creation.startingGil'] = '';
    }
  }

  const locked = ctx.engine
    ? hybridLanguages(ctx.engine.result)
    : ctx.race
      ? raceLanguages(ctx.race, sub)
      : [];
  const grants = grantsOf(ctx, sheet).picks;
  const langs: string[] = [];
  for (const l of [
    ...locked,
    creation.extraLanguage ?? '',
    ...grants.languages,
    ...grants.versatile
      .filter((v) => v.kind === 'language')
      .map((v) => v.value),
  ]) {
    if (l && !langs.some((x) => asciiFold(x) === asciiFold(l))) langs.push(l);
  }
  set.languages = langs;
  set['proficiencies.tools'] = grants.versatile
    .filter((v) => (v.kind === 'tool' || v.kind === 'instrument') && v.value)
    .map((v) => v.value);

  // O talento racial é um talento de nível 1 marcado `source: 'race'`: não
  // ocupa vaga de marco nem conta como acima do limite. No nível 1 não há
  // outros talentos, então a lista inteira vem das concessões.
  if (grants.talents.length > 0) {
    // Só os gerais: um talento de classe (`classSlug`) não é racial.
    const docs = (
      await TalentModel.find({ slug: { $in: grants.talents } })
        .select(GENERAL_TALENT_FIELDS)
        .lean<ITalentDoc[]>()
    ).filter((d) => !d.classSlug);
    set.talents = grants.talents.flatMap((key) => {
      const doc = docs.find((d) => d.slug === key);
      return doc
        ? [{ key, level: 1, name: doc.name, source: 'race' as const }]
        : [];
    });
  } else {
    set.talents = [];
  }

  await recomputeKit(sheet, ctx, complete ? totals : null, {
    set,
    unset: unsetGil,
  });
  const shopWrites = await recomputeShop(sheet, set);

  // The write only lands over the class and the granted record it was derived
  // from; otherwise a copy could end up on the sheet outside the record.
  const read = (value: unknown) => value ?? { $exists: false };
  const written = await PlayerModel.updateOne(
    {
      _id: id,
      classId: sheet.classId ?? null,
      'creation.kit.equipment': read(sheet.creation?.kit?.equipment),
      'creation.kit.extraChoices': read(sheet.creation?.kit?.extraChoices),
      'creation.kit.granted': read(sheet.creation?.kit?.granted),
      // `$eq`: Mongoose would turn a bare array into `$in`.
      'creation.shop.cart': read(
        sheet.creation?.shop?.cart && { $eq: sheet.creation.shop.cart }
      ),
      'creation.shop.granted': read(
        sheet.creation?.shop?.granted && { $eq: sheet.creation.shop.granted }
      ),
      ...(shopWrites && sheet.updatedAt
        ? { updatedAt: sheet.updatedAt as Date }
        : {}),
    },
    {
      $set: set,
      ...(Object.keys(unsetGil).length ? { $unset: unsetGil } : {}),
    }
  );
  return written.matchedCount > 0;
}

/**
 * The part of the derivation only a class 2.0 has: picks, Chi and the starting
 * equipment. Also takes it all back from a sheet that left such a class.
 */
async function recomputeKit(
  sheet: ISheet,
  ctx: IServerContext,
  totals: Record<AttributeKey, { total: number }> | null,
  out: { set: Doc; unset: Doc }
) {
  const { set, unset } = out;
  const picks = sheet.creation?.kit;
  const loaded = ctx.kit;
  if (!loaded && !picks) return;
  // Mana starts at level 3; a sheet still in creation is level 1, and nothing
  // it had there was acquired yet.
  unset.mana = '';
  unset.reserveHeld = '';
  unset.faith = '';
  unset.fragments = '';

  if (loaded) {
    if (picks?.techniques || picks?.choices) {
      const { techniques, choices } = creationSheetOf(
        loaded.race,
        usableKitPicks(loaded.kit, picks)
      );
      set.classPicks = { techniques, choices };
    }
    const die = poolDie(loaded.kit, 'energy');
    // The class it came from may have had Chi.
    if (!die) unset.chi = '';
    else if (totals) {
      const attribute = classEnergyAttribute(picks?.choices);
      const max = maxHp(die, [], modifierOf(totals[attribute].total), 'Chi');
      set.chi = { current: max, max };
    }
  } else {
    unset.chi = '';
  }

  const mana = loaded && totals ? manaRuleOf(loaded.kit, null) : null;
  if (mana && mana.fromLevel <= 1) {
    const max = maxHp(
      mana.die,
      [],
      modifierOf(totals![mana.attribute].total),
      'Mana'
    );
    set.mana = { current: max, max };
    // Mongo refuses to set and unset the same path.
    delete unset.mana;
  }

  if (loaded?.kit.faith && totals) {
    const max = faithMaxOf(loaded.kit, {
      level: 1,
      classPicks: set.classPicks,
      playerStats: {
        [loaded.kit.faith.attribute]: {
          total: totals[loaded.kit.faith.attribute].total,
        },
      },
    });
    set.faith = { current: max };
    delete unset.faith;
  }

  const grants = loaded?.kit.creation?.equipment.grants ?? [];
  const desired: IStartingDesired[] = grants.flatMap((grant) => {
    const itemId = picks?.equipment?.[grant.id];
    const kept = picks?.granted?.items.some(
      (g) => g.grant === grant.id && g.itemId === itemId
    );
    return itemId &&
      (kept ||
        grantOptions(grant, loaded!.items).some((i) => i.itemId === itemId))
      ? [{ grant, itemId }]
      : [];
  });
  const extras = startingExtras(loaded?.kit.creation, picks);
  const granted = picks?.granted;
  const equipment = (sheet.equipment ?? {}) as Doc;

  let items = granted?.items ?? [];
  if (startingKitChanged(granted, desired)) {
    const snapshots = await loadSnapshots(desired.map((d) => d.itemId));
    const next = applyStartingKit(equipment, granted, desired, snapshots);
    items = next.items;
    for (const key of ['hand', 'offhand', 'torso', 'inventory'] as const) {
      if (
        JSON.stringify(next.equipment[key]) === JSON.stringify(equipment[key])
      )
        continue;
      if (next.equipment[key] === undefined) unset[`equipment.${key}`] = '';
      else set[`equipment.${key}`] = next.equipment[key];
    }
  }
  const backpack = String(equipment.backpack ?? '');
  const bag = backpackWith(backpack, granted?.extras ?? [], extras);
  if (bag.text !== backpack) set['equipment.backpack'] = bag.text;

  if (loaded) set['creation.kit.granted'] = { items, extras: bag.extras };
  else unset['creation.kit'] = '';
}

/**
 * Delivers the cart into the backpack and charges the starting Gil, over what
 * the derivation already wrote. True when it rewrites the backpack.
 */
async function recomputeShop(sheet: ISheet, set: Doc): Promise<boolean> {
  const shop = sheet.creation?.shop;
  if (!shop?.cart && !shop?.granted) return false;
  const cart = shop.cart ?? [];
  const before = shop.granted ?? [];
  // Set by the Gil block above: absent when the class gives none (yet).
  const budget = set['creation.startingGil'] as number | undefined;
  const plan = planCreationShop(cart, await shopItems(cart), budget);
  let writes = false;
  if (!sameDelivery(before, plan.lines)) {
    const equipment = (sheet.equipment ?? {}) as Doc;
    const snapshots = await loadSnapshots(plan.lines.map((l) => l.itemId));
    set['equipment.inventory'] = applyShopDelivery(
      readInventory(set['equipment.inventory'] ?? equipment.inventory),
      before,
      plan.lines,
      snapshots
    );
    writes = true;
  }
  set['creation.shop.granted'] = plan.lines;
  if (budget !== undefined) {
    set['equipment.gil'] = budget - spentOf(plan.lines);
  }
  return writes;
}

// ── Eventos ──────────────────────────────────────────────

async function record(
  sheet: ISheet,
  kind: PlayerEventKind,
  reason: string,
  actor: { username: string; forumUserId: number }
) {
  await PlayerEventModel.create({
    playerId: sheet._id,
    kind,
    reason,
    byUsername: actor.username,
    byForumUserId: actor.forumUserId,
    at: new Date(),
  });
}

// ── Criar a ficha vazia (staff, no app) ──────────────────

const randomUnit = () => randomInt(0, 1_000_000) / 1_000_000;

export async function createBlankSheet(
  ownerForumUserId: number,
  staff: { username: string; forumUserId?: number }
) {
  if (!Number.isInteger(ownerForumUserId)) {
    throw new CreationError('Escolha uma conta do fórum.');
  }
  const owner = await UserModel.findOne({ forumUserId: ownerForumUserId })
    .select('username forumUserId')
    .lean<{ username: string } | null>();
  if (!owner) {
    throw new CreationError('Conta do fórum não encontrada.', 404);
  }
  const created = await PlayerModel.create({
    // O slug é provisório e muda quando o nome é escolhido; a tag do fórum usa
    // o `_id`, que não muda.
    slug: `ficha-${randomUUID().slice(0, 8)}`,
    status: 'blank',
    ownerForumUserId,
    ownerUsername: owner.username,
    level: 1,
    experience: { current: 0, nextLevel: xpToNext(1) ?? 0 },
    proficiencyBonus: 2,
    creation: { originRoll: true },
    review: [],
  } as never);
  await record(
    created.toObject() as unknown as ISheet,
    'create',
    `Ficha vazia criada para ${owner.username}`,
    { username: staff.username, forumUserId: staff.forumUserId ?? 0 }
  );
  await recordAudit(
    created._id,
    null,
    () => rawSheet(created._id),
    { username: staff.username, forumUserId: staff.forumUserId, isStaff: true },
    'app-create',
    { force: true, reason: `Ficha vazia criada para ${owner.username}` }
  );
  return { id: String(created._id), ownerUsername: owner.username };
}

/** As contas do fórum e as fichas que cada uma já tem, para o seletor da staff. */
export async function listOwnersWithSheets() {
  const users = await UserModel.find({ forumUserId: { $exists: true } })
    .select('username forumUserId avatarUrl')
    .sort({ username: 1 })
    .lean<{ username: string; forumUserId: number; avatarUrl?: string }[]>();
  const sheets = await PlayerModel.find({
    ownerForumUserId: { $in: users.map((u) => u.forumUserId) },
  })
    .select('name ownerForumUserId status class')
    .lean<
      {
        _id: unknown;
        name?: string;
        ownerForumUserId: number;
        status?: PlayerStatus;
        class?: string;
      }[]
    >();
  return users.map((u) => ({
    username: u.username,
    forumUserId: u.forumUserId,
    avatarUrl: u.avatarUrl,
    sheets: sheets
      .filter((s) => s.ownerForumUserId === u.forumUserId)
      .map((s) => ({
        id: String(s._id),
        name: s.name || '',
        status: s.status ?? 'approved',
        class: s.class,
      })),
  }));
}

// ── Leitura para a dona e a staff ────────────────────────

const rollView = (r: {
  rollId: string;
  kind: string;
  sets: number[][];
  sums: number[];
  formula?: string;
  classSlug?: string;
  sex?: Sex;
  outcome?: string;
  at: Date;
  byUsername: string;
}) => ({
  rollId: r.rollId,
  kind: r.kind,
  classSlug: r.classSlug,
  sets: r.sets,
  sums: r.sums,
  formula: r.formula,
  ...(r.outcome ? { sex: r.sex, outcome: r.outcome } : {}),
  at: new Date(r.at).toISOString(),
  byUsername: r.byUsername,
});

async function originViewOf(
  sheet: ISheet,
  actor: IActor
): Promise<IOriginView> {
  const [roll, offered, decided] = await Promise.all([
    CreationRollModel.findOne({ playerId: sheet._id, kind: 'origin' }).lean(),
    offeredEvolution(sheet),
    findCrossEvolution(sheet.crossEvolution?.slug),
  ]);
  const stored = sheet.crossEvolution;
  const city = originBySlug(sheet.originCity?.slug);
  const rolled = originBySlug(roll?.outcome);
  const offer = offered ? await findCrossEvolution(offered.slug) : null;
  return {
    required: !!sheet.creation?.originRoll,
    cleared: !sheet.originCity && !!sheet.creation?.originCleared,
    sex: sheet.sex ?? null,
    sexLocked: !actor.isStaff && !!roll,
    city:
      city && sheet.originCity ? { ...city, by: sheet.originCity.by } : null,
    roll:
      roll && rolled && roll.sex
        ? {
            rollId: roll.rollId,
            face: roll.sums[0],
            sex: roll.sex,
            city: rolled,
            at: new Date(roll.at).toISOString(),
            byUsername: roll.byUsername,
          }
        : null,
    offer: offer ? { evolution: offer, bonus: evolutionBonusOf(offer) } : null,
    pending: !!offer && !stored,
    decision: stored
      ? {
          status: stored.slug ? 'accepted' : 'refused',
          by: stored.by,
          evolution: decided,
        }
      : null,
    bonus: evolutionBonusOf(decided),
  };
}

/**
 * Origin and evolution of a sheet in any state, for the owner and the staff:
 * the public sheet read never carries a refusal.
 */
export async function getOrigin(id: string, actor: IActor) {
  if (!actor.isStaff && !actor.isOwner) {
    throw new CreationError('Sem permissão para ver esta origem.', 403);
  }
  return originViewOf(await loadSheet(id), actor);
}

/** The picks without what the class no longer has; an approved sheet is as is. */
function usableCreation(
  ctx: IServerContext,
  sheet: ISheet
): ICreationState | undefined {
  const picks = sheet.creation?.kit;
  if (!ctx.kit || !picks || sheet.status === 'approved') return sheet.creation;
  return { ...sheet.creation, kit: usableKitPicks(ctx.kit.kit, picks) };
}

/** The class as this reader may have it, with what a class 2.0 offers. */
function classForReader(
  ctx: IServerContext,
  sheet: ISheet,
  actor: IActor
): IClassInfo | null {
  if (!ctx.klass || !ctx.kit) return ctx.klass;
  if (lockedFor(ctx, actor)) return lockedClassInfo(ctx.klass);
  const view = kitCreationView(ctx.kit, usableCreation(ctx, sheet)?.kit);
  const klass = withRepertoire(ctx.klass, sheet)!;
  return view ? { ...klass, kit: view } : klass;
}

export async function getCreation(id: string, actor: IActor) {
  const sheet = await loadSheet(id);
  assertInCreation(sheet);
  // A leitura vale também depois da aprovação, mas só para a staff conferir.
  if (!actor.isStaff && !(actor.isOwner && sheet.status !== 'approved')) {
    throw new CreationError('Sem permissão para ver este rascunho.', 403);
  }
  const ctx = await loadContext(sheet);
  const rolls = await CreationRollModel.find({ playerId: sheet._id }).lean();
  return {
    status: sheet.status as PlayerStatus,
    // The picks name pieces of the class: not for a locked one.
    creation: lockedFor(ctx, actor)
      ? { ...sheet.creation, kit: undefined }
      : (usableCreation(ctx, sheet) ?? {}),
    review: sheet.review ?? [],
    context: {
      race: ctx.race,
      parents: ctx.parents,
      klass: classForReader(ctx, sheet, actor),
      ...(ctx.hybrid ? { hybrid: ctx.hybrid } : {}),
    },
    rolls: rolls.map(rollView),
    origin: await originViewOf(sheet, actor),
    issues: await evaluateSheet(sheet, ctx, actor),
    // A ficha como a leitura a resolve (raça, classe e magias já ligadas).
    player: await getPlayerById(id),
  };
}

/**
 * What the mixed builder evaluates with, for whoever can edit this draft: the
 * rows of the chosen origins (and of the staff grants) and which races can be
 * an origin at all. `origins` are those just picked and maybe not saved yet.
 * Empty unless the sheet is mixed and the point-based rules are active.
 */
export async function getHybridBuilderRows(
  id: string,
  actor: IActor,
  origins?: string[]
) {
  const sheet = await loadSheet(id);
  assertInCreation(sheet);
  if (!actor.isStaff && !(actor.isOwner && sheet.status !== 'approved')) {
    throw new CreationError('Sem permissão para ver este rascunho.', 403);
  }
  const raceId = String(sheet.raceId ?? '');
  const [race] = OBJECT_ID.test(raceId)
    ? await getRaceCatalog({ _id: raceId })
    : [];
  if (!race || !isMixed(race) || hybridPointsOf(race) === null) {
    return { rows: [], classified: [] };
  }
  const choice = sheet.raceChoice as ICitizenRaceChoice | undefined;
  const slugs = builderRaces(choice, origins);
  return {
    rows: (await getHybridRows(slugs)).map(toClientRow),
    classified: await getClassifiedRaces(),
  };
}

// ── Rascunho ─────────────────────────────────────────────

const SCALARS: Record<string, number> = {
  name: 120,
  subtitle: 160,
  gender: 60,
  age: 60,
  height: 60,
  family: 120,
  kingdom: 120,
  clan: 120,
  deity: 120,
  image: 600,
  appearance: 20000,
  backstory: 20000,
  narrationStyle: 6000,
};
const MAX_FREE_SKILLS = 20;
// O rascunho só toca a mochila (texto). Os espaços e o inventário são da
// staff e passam por sanitizeEquipment.
const EQUIPMENT_KEYS = ['backpack'];

const asciiFold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const slugOf = (name: string) =>
  asciiFold(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

async function uniqueSlug(
  name: string,
  id: Types.ObjectId
): Promise<string | null> {
  const base = slugOf(name);
  if (!base) return null;
  for (let n = 1; n < 50; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const clash = await PlayerModel.findOne({ slug, _id: { $ne: id } })
      .select('_id')
      .lean();
    if (!clash) return slug;
  }
  return null;
}

export interface IDraftBody {
  fields?: Doc;
  creation?: Partial<ICreationState>;
  skills?: string[];
  /** Só a staff: o nível de cada perícia, direto (ver `ICreationState.staffSkills`). */
  staffSkills?: { name: string; level: number }[];
  /** As escolhas das concessões da raça. */
  grants?: Partial<ICreationGrantPicks>;
}

async function isKitClass(classId: string): Promise<boolean> {
  if (!OBJECT_ID.test(classId)) return false;
  const klass = await CharacterClassModel.findById(classId)
    .select('edition')
    .lean<{ edition?: number }>();
  return klass?.edition === 2;
}

export async function saveDraft(id: string, body: IDraftBody, actor: IActor) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);

  const fields = stripUnsafeKeys(
    isRecord(body?.fields) ? body.fields : {}
  ) as Doc;
  const update: Doc = {};
  const unset: Doc = {};

  for (const [key, max] of Object.entries(SCALARS)) {
    if (!(key in fields)) continue;
    const value = fields[key];
    if (typeof value !== 'string') continue;
    const text = value.slice(0, max);
    if (key === 'image' && text.trim()) {
      // A dona só usa imagem enviada ao app; o admin também pode colar http(s).
      const ok = actor.isStaff ? isImageUrl(text) : isUploadedImageUrl(text);
      if (!ok) {
        throw new CreationError(
          actor.isStaff
            ? 'Use um link http(s) ou uma imagem enviada.'
            : 'Envie o retrato como arquivo: links externos não são aceitos.'
        );
      }
    }
    if (text.trim()) update[key] = text;
    else unset[key] = '';
  }

  // Sexo ('M' ou 'F'): só alimenta o aviso de disponibilidade por sexo.
  if ('sex' in fields) {
    if (fields.sex === 'M' || fields.sex === 'F') update.sex = fields.sex;
    else if (fields.sex === '' || fields.sex === null) unset.sex = '';
    else throw new CreationError('Sexo inválido: use M ou F.');
  }

  // Once the origin is rolled, only the staff corrects the sex.
  const sexChanged =
    ('sex' in update && update.sex !== sheet.sex) ||
    ('sex' in unset && !!sheet.sex);
  if (
    sexChanged &&
    !actor.isStaff &&
    (await CreationRollModel.exists({ playerId: sheet._id, kind: 'origin' }))
  ) {
    throw new CreationError(
      'A origem já foi rolada: só a staff corrige o sexo.',
      409
    );
  }

  if ('originCity' in fields || 'crossEvolution' in fields) {
    if (!actor.isStaff) {
      throw new CreationError('Só a staff altera a origem e a evolução.', 403);
    }
    try {
      const plan = await planStaffOrigin(sheet, fields);
      Object.assign(update, plan.set);
      Object.assign(unset, plan.unset);
    } catch (error) {
      if (error instanceof PlayerSheetError) {
        throw new CreationError(error.message, 400);
      }
      throw error;
    }
  }

  if (isRecord(fields.equipment)) {
    // Caminho ponto a ponto, e não o objeto inteiro: uma gravação concorrente
    // (a rolagem do gil) não pode ser desfeita por um instantâneo velho. O gil
    // só muda pela rolagem, então nem está na lista.
    for (const key of EQUIPMENT_KEYS) {
      const value = (fields.equipment as Doc)[key];
      if (typeof value === 'string') {
        update[`equipment.${key}`] = value.slice(0, 20000);
      }
    }
  }

  const stored: IStoredSheetLinks = {
    _id: sheet._id,
    slug: sheet.slug,
    race: sheet.race as string | undefined,
    raceId: sheet.raceId,
    raceChoice: sheet.raceChoice,
    classId: sheet.classId,
    level: 1,
    talents: sheet.talents,
    archetype: sheet.archetype,
    classPicks: sheet.classPicks,
    playerSpellcasting: sheet.playerSpellcasting,
  };
  const prev = {
    classId: sheet.classId,
    class: sheet.class as string | undefined,
    raceId: sheet.raceId,
    race: sheet.race as string | undefined,
    raceChoice: sheet.raceChoice,
  };

  const link: Doc = {};
  if ('raceId' in fields) link.raceId = fields.raceId;
  if ('raceChoice' in fields) link.raceChoice = fields.raceChoice;
  if ('classId' in fields) link.classId = fields.classId;
  const nextRace =
    'raceId' in link ? String(link.raceId ?? '') : String(sheet.raceId ?? '');
  const nextClass =
    'classId' in link
      ? String(link.classId ?? '')
      : String(sheet.classId ?? '');
  const raceChanged = nextRace !== String(sheet.raceId ?? '');
  const classChanged = nextClass !== String(sheet.classId ?? '');

  if (Object.keys(link).length > 0) {
    try {
      await prepareSheetLinksWrite(stored, link, {
        isStaff: actor.isStaff,
      });
    } catch (error) {
      if (error instanceof PlayerSheetError) {
        throw new CreationError(
          error.message,
          error.name === 'UniqueConflictError' ? 409 : 400
        );
      }
      throw error;
    }
    Object.assign(update, link);
    if ('classId' in link && link.classId === null) unset.class = '';
    // Sem raça, o texto da raça também sai.
    if ('raceId' in link && link.raceId === null) unset.race = '';
    // O nível 1 da raça e da classe é o único que existe: nada de talento.
    update.talents = [];
    update.talentMilestones = [];
    update.archetypeOrTalent = [];
  }

  // ── O que é estado da criação ──
  const incoming = isRecord(body?.creation) ? body.creation : {};
  // `creation` é lido para validar, mas gravado por caminho ponto
  // (`creation.method`, `creation.base`…): nunca o objeto inteiro de um
  // instantâneo, que desfaria uma rolagem ou outro passo concorrente.
  const creation: ICreationState = { ...(sheet.creation ?? {}) };

  if (raceChanged) {
    creation.racialPicks = [];
    update['creation.racialPicks'] = [];
    creation.grants = {};
    update['creation.grants'] = {};
  }
  // A player who switches race loses what the staff granted, speed included.
  // The staff chooses what to keep, so their own switch leaves it alone.
  let speedChange: ReturnType<typeof staffSpeedChange> | undefined;
  if (raceChanged && !actor.isStaff && creation.staffSpeed) {
    speedChange = staffSpeedChange(creation.staffSpeed, null);
    delete creation.staffSpeed;
    unset['creation.staffSpeed'] = '';
  }
  if (classChanged) {
    creation.featureChoices = [];
    update['creation.featureChoices'] = [];
    creation.featurePicks = [];
    update['creation.featurePicks'] = [];
    creation.grantPicks = [];
    update['creation.grantPicks'] = [];
    creation.classSkills = [];
    update['creation.classSkills'] = [];
  }

  // ── Classe 2.0: travada para quem não é staff até ser publicada ──
  const kitTouched = 'kit' in incoming || Array.isArray(body?.skills);
  const kitCtx =
    kitTouched || classChanged || raceChanged || 'raceChoice' in link
      ? await loadCreationKit(
          nextClass,
          nextRace,
          update.raceChoice ?? sheet.raceChoice
        )
      : null;
  if (kitTouched && kitCtx && !kitCtx.published && !actor.isStaff) {
    throw new CreationError(
      unavailableMessage((await loadClassInfo(nextClass))?.name),
      409
    );
  }
  if ('kit' in incoming && !kitCtx) {
    throw new CreationError('Esta classe não tem essas escolhas.');
  }
  const storedKit: ICreationKit = sheet.creation?.kit ?? {};
  // A new class keeps only the record of what to take back from the sheet.
  let nextKit: ICreationKit = classChanged
    ? storedKit.granted
      ? { granted: storedKit.granted }
      : {}
    : storedKit;
  if (kitCtx && !classChanged && !actor.isStaff && nextKit.techniques) {
    if (raceChanged || 'raceChoice' in link) {
      const kept = eligibleTechniques(kitCtx.kit, kitCtx.race, nextKit);
      if (kept.length !== nextKit.techniques.length) {
        nextKit = { ...nextKit, techniques: kept };
      }
    }
  }
  if ('kit' in incoming && kitCtx) {
    try {
      nextKit = mergeKitDraft(
        { ...kitCtx, isStaff: actor.isStaff },
        nextKit,
        incoming.kit
      );
    } catch (error) {
      if (error instanceof KitRuleError) {
        throw new CreationError(error.message);
      }
      throw error;
    }
  }
  // Key by key: the record of the granted items is the derivation's to write.
  for (const key of [
    'saveChoice',
    'techniques',
    'choices',
    'equipment',
    'extraChoices',
  ] as const) {
    if (JSON.stringify(nextKit[key]) === JSON.stringify(storedKit[key]))
      continue;
    if (nextKit[key] === undefined) unset[`creation.kit.${key}`] = '';
    else update[`creation.kit.${key}`] = nextKit[key];
  }

  // Magias: truques e preparadas juntos em `spellRefs`, dentro dos limites.
  // Class 2.0: a player picks here only for a class that casts from level 1.
  // Otherwise the owner learns on the approved sheet (`learnSpell`), what a
  // player sends is ignored and what the staff stored stays.
  const kitClass = await isKitClass(nextClass);
  const castingIn =
    isRecord(fields.playerSpellcasting) &&
    (actor.isStaff ||
      !kitClass ||
      (await assertCreationSpells(nextClass, sheet, null)))
      ? fields.playerSpellcasting
      : null;
  let nextRefs: { spellId: string; prepared: boolean }[] | null = null;
  if (castingIn && Array.isArray(castingIn.spellRefs)) {
    nextRefs = (castingIn.spellRefs as unknown[]).flatMap((ref) => {
      const spellId = isRecord(ref) ? String(ref.spellId ?? '') : '';
      return OBJECT_ID.test(spellId) ? [{ spellId, prepared: true }] : [];
    });
  }
  if (classChanged) nextRefs = [];
  const devotionChanged =
    kitClass &&
    !classChanged &&
    ['choices', 'techniques'].some(
      (k) => `creation.kit.${k}` in update || `creation.kit.${k}` in unset
    );
  // A change of Order or Domains takes the spells only they authorized.
  if (devotionChanged) {
    const refs = (nextRefs ?? sheet.playerSpellcasting?.spellRefs ?? []) as {
      spellId: string;
      prepared: boolean;
    }[];
    const lost = new Set(
      (
        await lostSpells(
          nextClass,
          creationSource(storedKit),
          creationSource(nextKit),
          refs.map((r) => String(r.spellId))
        )
      ).map((s) => s.id)
    );
    if (lost.size) {
      nextRefs = refs.filter((r) => !lost.has(String(r.spellId)));
    }
  }
  const judged = { ...sheet, creation: { ...sheet.creation, kit: nextKit } };
  if (nextRefs) {
    try {
      if (kitClass && !actor.isStaff) {
        await assertCreationSpells(nextClass, judged, nextRefs);
      }
      await assertSpellLimits({
        classId: nextClass || null,
        level: 1,
        nextRefs,
        storedRefs: sheet.playerSpellcasting?.spellRefs,
      });
    } catch (error) {
      if (error instanceof PlayerSheetError || error instanceof LevelUpError) {
        throw new CreationError(error.message, 400);
      }
      throw error;
    }
    update['playerSpellcasting.spellRefs'] = nextRefs;
  }

  // The principal faith follows the Order. The staff edits it freely: theirs is
  // only filled in when they change the Order without writing it.
  if (kitClass && nextKit.choices?.length) {
    const deity = await orderDeityName(nextClass, creationSource(nextKit));
    const written = update.deity ?? ('deity' in unset ? '' : sheet.deity);
    const staffKeeps = actor.isStaff && ('deity' in fields || !devotionChanged);
    if (deity && !staffKeeps && !isPrincipalFaith(written, deity)) {
      const left = await orderDeityName(nextClass, creationSource(storedKit));
      update.deity = withPrincipalFaith(written, deity, left);
      delete unset.deity;
    }
  }

  // ── Shop: the cart is replaced whole and priced here ──
  if (classChanged) {
    if (sheet.creation?.shop?.cart) {
      creation.shop = { ...creation.shop, cart: [] };
      update['creation.shop.cart'] = [];
    }
  } else if ('shop' in incoming) {
    const cart = parseCreationCart(
      isRecord(incoming.shop) ? incoming.shop.cart : null
    );
    if (!cart) throw new CreationError('Carrinho inválido.');
    const before = sheet.creation?.shop?.cart ?? [];
    const refusal = cartRefusal(
      before,
      cart,
      await shopItems(cart),
      await shopBudget(sheet._id, nextClass)
    );
    if (refusal) throw new CreationError(refusal);
    creation.shop = { ...creation.shop, cart };
    update['creation.shop.cart'] = cart;
  }

  if ('method' in incoming) {
    const method = incoming.method as AttributeMethod | undefined;
    if (method && !['pointBuy', 'standardArray', 'roll'].includes(method)) {
      throw new CreationError('Método de atributos inválido.');
    }
    if (creation.rollId && method !== 'roll') {
      throw new CreationError(
        'Os atributos já foram rolados: a rolagem trava os outros métodos.',
        409
      );
    }
    if (method === 'roll' && !creation.rollId) {
      throw new CreationError('Role os atributos para usar a rolagem.', 409);
    }
    if (method !== creation.method) {
      creation.method = method;
      creation.base = {};
      if (method) update['creation.method'] = method;
      else unset['creation.method'] = '';
      update['creation.base'] = {};
    }
  }

  if ('base' in incoming) {
    const base: Base = {};
    const raw = isRecord(incoming.base) ? incoming.base : {};
    for (const key of ATTRIBUTES) {
      if (raw[key] !== undefined && raw[key] !== null) {
        base[key] = Number(raw[key]);
      }
    }
    const check = checkBase(
      creation.method,
      base,
      creation.method === 'roll' ? await rollSumsOf(sheet._id) : undefined
    );
    if (!creation.method) {
      throw new CreationError('Escolha o método de atributos primeiro.');
    }
    if (!check.ok)
      throw new CreationError(check.message ?? 'Atributos inválidos.');
    creation.base = base;
    update['creation.base'] = base;
  }

  // A raça (e o que vale dela) como ficará depois desta escrita.
  const choiceNext = (update.raceChoice ?? sheet.raceChoice) as Doc | undefined;
  const raceInfo = async (choiceAt: Doc | undefined = choiceNext) => {
    const race = OBJECT_ID.test(nextRace)
      ? (await getRaceCatalog({ _id: nextRace }))[0]
      : undefined;
    const sub = race
      ? effectiveSubrace(
          race,
          typeof choiceAt?.subrace === 'string' ? choiceAt.subrace : undefined
        )
      : undefined;
    const choice = choiceAt as ICitizenRaceChoice | undefined;
    const engine = await loadHybrid(race, choice);
    const blood = engine?.result;
    const grants = racialGrantsFor(race, choice, engine?.book ?? EMPTY_BOOK);
    return { race, sub, blood, engine, grants };
  };

  const choiceTouched = 'raceChoice' in link || raceChanged;
  if ('racialPicks' in incoming || choiceTouched) {
    if ('racialPicks' in incoming) {
      creation.racialPicks = Array.isArray(incoming.racialPicks)
        ? // A hole (a point not placed yet) is kept as an empty string.
          incoming.racialPicks.map((p) => (p ? String(p) : ''))
        : [];
      update['creation.racialPicks'] = creation.racialPicks;
    }
    const { race, sub, blood, engine, grants } = await raceInfo();
    const spec = raceBonus(race, sub, blood);
    // Any change of origin, sub-race or strong blood remakes the mixed bonus.
    const bloodKey = (choice: Doc | undefined) => {
      const c = (choice ?? {}) as ICitizenRaceChoice;
      return hybridRuleKey({
        parents: c.parents,
        dominantParent: c.dominantParent,
        parentChoices: c.parentChoices,
      });
    };
    const bloodChanged = bloodKey(choiceNext) !== bloodKey(sheet.raceChoice);
    const check = checkRacialPicks(spec, creation.racialPicks ?? []);
    if (!check.ok && 'racialPicks' in incoming) {
      throw new CreationError(check.message ?? 'Bônus de atributo inválido.');
    }
    // O bônus refeito não aproveita as escolhas livres anteriores.
    if (
      !('racialPicks' in incoming) &&
      (!check.ok || (bloodChanged && (creation.racialPicks ?? []).length))
    ) {
      creation.racialPicks = [];
      update['creation.racialPicks'] = [];
    }
    // As concessões também seguem a raça: o que passa do novo total sai.
    const totals = sumGrants(grants);
    const cur = { ...emptyGrantPicks(), ...(creation.grants ?? {}) };
    // Point-based: a trait gone takes its own picks, not the next one's.
    const aligned =
      engine && !raceChanged && 'raceChoice' in link
        ? realignGrantPicks(
            cur,
            (await raceInfo(sheet.raceChoice)).grants,
            grants
          )
        : cur;
    const trimmed = {
      skills: aligned.skills.slice(0, totals.skills),
      talents: aligned.talents.slice(0, totals.talents),
      languages: aligned.languages.slice(0, totals.languages),
      versatile: aligned.versatile.slice(0, totals.versatile),
    };
    if (JSON.stringify(trimmed) !== JSON.stringify(cur)) {
      creation.grants = trimmed;
      update['creation.grants'] = trimmed;
    }
  }

  if ('featureChoices' in incoming) {
    const info = await loadClassInfo(nextClass);
    const picks = Array.isArray(incoming.featureChoices)
      ? incoming.featureChoices.map(String)
      : [];
    const grants = info?.featureChoices ?? [];
    if (picks.length > grants.length) {
      throw new CreationError('Escolhas de característica demais.');
    }
    picks.forEach((pick, i) => {
      if (pick && !grants[i]?.options.includes(pick)) {
        throw new CreationError(`Opção inválida: "${pick}".`);
      }
    });
    creation.featureChoices = picks;
    update['creation.featureChoices'] = picks;
  }

  // As escolhas das características e das concessões do nível 1: o rascunho
  // inteiro de cada lista, revalidado contra a classe (o cliente não manda).
  if ('featurePicks' in incoming || 'grantPicks' in incoming) {
    const info = await loadClassInfo(nextClass);
    const featureIn =
      'featurePicks' in incoming
        ? incoming.featurePicks
        : creation.featurePicks;
    const grantIn =
      'grantPicks' in incoming ? incoming.grantPicks : creation.grantPicks;
    const check = checkLevel1Picks(
      info ?? {},
      featureIn,
      grantIn,
      actor.isStaff
    );
    if (!check.ok) {
      throw new CreationError(check.message ?? 'Escolha do nível 1 inválida.');
    }
    if ('featurePicks' in incoming) {
      creation.featurePicks = check.featurePicks;
      update['creation.featurePicks'] = check.featurePicks;
    }
    if ('grantPicks' in incoming) {
      creation.grantPicks = check.grantPicks;
      update['creation.grantPicks'] = check.grantPicks;
    }
  }

  // ── Deslocamento definido pela staff ──
  if ('staffSpeed' in incoming) {
    if (!actor.isStaff) {
      throw new CreationError('Só a staff define o deslocamento.', 403);
    }
    const check = parseStaffSpeed(incoming.staffSpeed);
    if (!check.ok) throw new CreationError('Deslocamento inválido.');
    const previous = sheet.creation?.staffSpeed;
    if (!sameStaffSpeed(previous, check.speed)) {
      speedChange = staffSpeedChange(previous, check.speed);
    }
    if (check.speed) {
      creation.staffSpeed = check.speed;
      update['creation.staffSpeed'] = check.speed;
    } else {
      delete creation.staffSpeed;
      unset['creation.staffSpeed'] = '';
    }
  }

  if ('extraLanguage' in incoming) {
    const lang = String(incoming.extraLanguage ?? '')
      .trim()
      .slice(0, 40);
    if (lang) {
      creation.extraLanguage = lang;
      update['creation.extraLanguage'] = lang;
    } else {
      delete creation.extraLanguage;
      unset['creation.extraLanguage'] = '';
    }
  }

  // ── Ajuste do narrador nas perícias ──
  if (body?.staffSkills !== undefined) {
    // Só a staff NESTA ficha (a dona nunca é staff na própria): a jogadora não
    // aplica especialização direto, só pelas fontes.
    if (!actor.isStaff) {
      throw new CreationError(
        'Só a staff aplica proficiência direto, fora das fontes.',
        403
      );
    }
    if (!Array.isArray(body.staffSkills) || body.staffSkills.length > 40) {
      throw new CreationError('Ajuste de perícias inválido.');
    }
    const byName = new Map<string, 0 | 1 | 2>();
    for (const item of body.staffSkills) {
      const name = String((item as { name?: unknown })?.name ?? '');
      const level = Number((item as { level?: unknown })?.level);
      if (!SKILL_NAMES.includes(name) || ![0, 1, 2].includes(level)) {
        throw new CreationError(`Perícia ou nível inválido: "${name}".`);
      }
      byName.set(name, level as 0 | 1 | 2);
    }
    const list = [...byName].map(([name, level]) => ({ name, level }));
    creation.staffSkills = list;
    update['creation.staffSkills'] = list;
  }

  if (Array.isArray(body?.skills)) {
    const info = await loadClassInfo(nextClass);
    if (!info) throw new CreationError('Escolha a classe antes das perícias.');
    const wanted = body.skills.map(String);
    // Sem lista na classe a escolha é livre: limita quantidade e tamanho.
    if (wanted.length > MAX_FREE_SKILLS || wanted.some((w) => w.length > 40)) {
      throw new CreationError('Perícias demais ou com nome longo demais.');
    }
    const allowed = info.skills.list;
    const canonical = wanted.map((w) => {
      if (allowed.length === 0) return w;
      const hit = allowed.find((a) => asciiFold(a) === asciiFold(w));
      if (!hit)
        throw new CreationError(`"${w}" não é uma perícia desta classe.`);
      return hit;
    });
    if (info.skills.n !== null && canonical.length > info.skills.n) {
      throw new CreationError(`Esta classe escolhe ${info.skills.n} perícias.`);
    }
    // A mesma perícia duas vezes na MESMA lista é erro; já com a de outra fonte
    // (a raça), vira especialização, até duas aplicações.
    const { race: raceNow, grants: raceGrants } = await raceInfo();
    const issue = skillSourcesIssue(
      skillSources(
        canonical,
        raceGrants,
        {
          ...emptyGrantPicks(),
          ...(creation.grants ?? {}),
        },
        { managed: !!raceNow?.managed }
      )
    );
    if (issue) throw new CreationError(issue);
    creation.classSkills = canonical;
    update['creation.classSkills'] = canonical;
  }

  // ── Concessões da raça ("Concede na criação") ──
  if (isRecord(body?.grants)) {
    const { race, sub, engine, grants } = await raceInfo();
    const totals = sumGrants(grants);
    const g = body.grants as Doc;
    const strings = (v: unknown, max: number) =>
      (Array.isArray(v) ? v : [])
        .map((x) =>
          String(x ?? '')
            .trim()
            .slice(0, max)
        )
        .filter(Boolean);
    const next = { ...emptyGrantPicks(), ...(creation.grants ?? {}) };
    if ('skills' in g) next.skills = strings(g.skills, 40);
    if ('talents' in g) next.talents = [...new Set(strings(g.talents, 80))];
    if ('languages' in g) next.languages = strings(g.languages, 40);
    if ('versatile' in g) {
      next.versatile = (Array.isArray(g.versatile) ? g.versatile : [])
        .filter(isRecord)
        .map((v) => ({
          kind: String(v.kind) as 'skill',
          value: String(v.value ?? '')
            .trim()
            .slice(0, 60),
        }));
    }
    const locked = engine
      ? hybridLanguages(engine.result)
      : race
        ? raceLanguages(race, sub)
        : [];
    if (creation.extraLanguage) locked.push(creation.extraLanguage);
    const check = checkGrantPicks(
      totals,
      next,
      creation.classSkills ?? [],
      locked,
      grants,
      { managed: !!race?.managed }
    );
    if (!check.ok) {
      throw new CreationError(check.message ?? 'Escolha racial inválida.');
    }
    // Talento racial: geral, que existe e é permitido no nível 1.
    if (next.talents.length > 0) {
      const docs = await TalentModel.find({ slug: { $in: next.talents } })
        .select(GENERAL_TALENT_FIELDS)
        .lean<ITalentDoc[]>();
      const known = buildKnownTalentNames(
        (await TalentModel.find({}).select('name').lean<ITalentDoc[]>()).map(
          (d) => d.name
        )
      );
      // Possuído é um só: os outros talentos raciais e o que a classe e a raça
      // já concedem no nível 1.
      const { granted } = await deriveGrantsFor(
        {
          classId: sheet.classId,
          level: 1,
          talents: sheet.talents,
          featureChoices: (creation.featureChoices ?? []).map((name) => ({
            level: 1,
            name,
          })),
          grantPicks: (creation.grantPicks ?? []).map((p) => ({
            ...p,
            level: 1,
          })),
          raceId: sheet.raceId,
          raceChoice: sheet.raceChoice,
        },
        await loadClassForTalents(sheet.classId)
      );
      for (const key of next.talents) {
        const doc = docs.find((d) => d.slug === key);
        if (!doc) throw new CreationError(`Talento desconhecido: "${key}".`);
        if (doc.classSlug) {
          throw new CreationError(
            `"${doc.name}" é um talento de classe e não pode ser o talento racial.`
          );
        }
        const option = generalTalentOption(doc);
        const reasons = talentLockReasons(option, {
          level: 1,
          known,
          owned: ownedTalentNames(
            docs.filter((d) => d.slug !== key),
            granted
          ),
        });
        if (reasons.length > 0) {
          throw new CreationError(
            `"${option.name}" requer ${reasons.join(', ')} e não pode ser o talento racial.`
          );
        }
      }
    }
    for (const key of Object.keys(g)) {
      if (key in next) {
        const value = (next as unknown as Doc)[key];
        creation.grants = { ...(creation.grants ?? {}), [key]: value };
        // Mongo refuses a path and its parent in the same write.
        if (update['creation.grants']) {
          update['creation.grants'] = creation.grants;
        } else update[`creation.grants.${key}`] = value;
      }
    }
  }

  // O nome define o slug (que não é a chave da tag do fórum, o `_id` é).
  if (typeof update.name === 'string' && sheet.status !== 'approved') {
    const slug = await uniqueSlug(update.name as string, sheet._id);
    if (slug && slug !== sheet.slug) update.slug = slug;
  }

  if (sheet.status === 'blank') update.status = 'draft';

  const $set: Doc = { ...update };
  const $unset: Doc = { ...unset };
  if (Object.keys($set).length === 0 && Object.keys($unset).length === 0) {
    return getCreation(id, actor);
  }
  // A sex change racing the roll loses: the filter is part of the write.
  // A city chosen meanwhile does not lock the sex.
  const beforeRoll =
    sexChanged && !actor.isStaff && !sheet.originCity
      ? { 'originCity.by': { $ne: 'roll' } }
      : {};
  const written = await PlayerModel.updateOne(
    { ...writeFilter(id, actor), ...beforeRoll },
    {
      ...(Object.keys($set).length ? { $set } : {}),
      ...(Object.keys($unset).length ? { $unset } : {}),
    }
  );
  if (written.matchedCount === 0) {
    throw new CreationError(
      'A ficha mudou de estado enquanto você editava.',
      409
    );
  }

  if (update.classId || update.raceId) {
    await guardUniqueAfterWrite(id, prev, update).catch((error) => {
      if (error instanceof PlayerSheetError) {
        throw new CreationError(
          error.message,
          error.name === 'UniqueConflictError' ? 409 : 400
        );
      }
      throw error;
    });
  }

  await recompute(id);
  // Salvamentos seguidos do mesmo autor viram uma entrada (janela de 10 min).
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'creation-draft',
    {
      group: true,
      ...(speedChange ? { extra: [speedChange] } : {}),
    }
  );
  return getCreation(id, actor);
}

// ── Rolagens (definitivas) ───────────────────────────────

let rollIndexReady: Promise<unknown> | null = null;

/**
 * Garante o índice único (ficha, tipo, classe) antes do primeiro sorteio. O
 * índice antigo (ficha, tipo) impediria um segundo gil, de outra classe, então
 * é descartado se ainda existir.
 */
function ensureRollIndex() {
  rollIndexReady ??= (async () => {
    await CreationRollModel.collection
      .dropIndex('playerId_1_kind_1')
      .catch(() => undefined);
    await CreationRollModel.init();
  })().catch((error) => {
    // Falha passageira (rede, Atlas): a próxima rolagem tenta de novo, em vez
    // de herdar a promessa rejeitada até o processo reiniciar.
    rollIndexReady = null;
    throw error;
  });
  return rollIndexReady;
}

async function recordRoll(
  sheet: ISheet,
  kind: 'attributes' | 'gil' | 'origin',
  build: () => {
    sets: number[][];
    sums: number[];
    formula?: string;
    sex?: Sex;
    outcome?: string;
  },
  actor: IActor,
  classSlug?: string
) {
  const where = {
    playerId: sheet._id,
    kind,
    ...(classSlug ? { classSlug } : { classSlug: { $exists: false } }),
  };
  const existing = await CreationRollModel.findOne(where).lean();
  if (existing) return { ...rollView(existing), alreadyRolled: true };

  await ensureRollIndex();
  try {
    const created = await CreationRollModel.create({
      rollId: `rol-${randomUUID().slice(0, 8)}`,
      playerId: sheet._id,
      kind,
      ...(classSlug ? { classSlug } : {}),
      ...build(),
      byUsername: actor.username,
      byForumUserId: actor.forumUserId,
      at: new Date(),
    });
    return { ...rollView(created), alreadyRolled: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const winner = await CreationRollModel.findOne(where).lean();
      if (winner) return { ...rollView(winner), alreadyRolled: true };
    }
    throw error;
  }
}

/** 6×4d6 no servidor, uma vez só. Recarregar devolve a mesma rolagem. */
export async function rollAttributes(id: string, actor: IActor) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  const result = await recordRoll(
    sheet,
    'attributes',
    () => rollAttributeSets(randomUnit),
    actor
  );
  // Rolagem nova, ou rolagem que ficou sem o vínculo na ficha (a gravação do
  // vínculo falhou depois do sorteio): religa o método e o `rollId`. A base já
  // atribuída não se apaga numa rolagem que já existia.
  const relink = !result.alreadyRolled || !sheet.creation?.rollId;
  if (relink) {
    await PlayerModel.updateOne(writeFilter(id, actor), {
      $set: {
        'creation.method': 'roll',
        'creation.rollId': result.rollId,
        ...(result.alreadyRolled ? {} : { 'creation.base': {} }),
        ...(sheet.status === 'blank' ? { status: 'draft' } : {}),
      },
    });
  }
  if (!result.alreadyRolled) {
    await recordAudit(
      id,
      sheet,
      () => rawSheet(id),
      auditActor(actor),
      'creation-roll',
      {
        extra: [
          {
            path: 'roll.attributes',
            label: 'Rolagem de atributos (6 × 4d6)',
            before: null,
            after: { totals: result.sums, rollId: result.rollId },
          },
        ],
        force: true,
      }
    );
  }
  return result;
}

/**
 * O gil inicial da classe, rolado no servidor, uma vez só POR CLASSE. Trocar de
 * classe pede outra rolagem e guarda a anterior; voltar a uma classe já rolada
 * reaproveita a rolagem dela.
 */
export async function rollStartingGil(id: string, actor: IActor) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  const info = await loadClassInfo(sheet.classId);
  if (!info) throw new CreationError('Escolha a classe antes do gil.', 409);
  const formula = parseGilFormula(info.startingGil);
  if (!formula) {
    throw new CreationError('Esta classe não tem fórmula de gil inicial.', 409);
  }
  const result = await recordRoll(
    sheet,
    'gil',
    () => {
      const r = rollGil(formula, randomUnit);
      return { sets: [r.dice], sums: [r.total], formula: info.startingGil };
    },
    actor,
    info.slug
  );
  // Sempre alinha a ficha com a rolagem DESTA classe (também religa uma
  // rolagem que ficou sem a gravação).
  await PlayerModel.updateOne(writeFilter(id, actor), {
    $set: {
      'equipment.gil': result.sums[0],
      'creation.startingGil': result.sums[0],
      ...(sheet.status === 'blank' ? { status: 'draft' } : {}),
    },
  });
  // The shop takes its part of the roll back out.
  if (sheet.creation?.shop) await recompute(id);
  if (!result.alreadyRolled) {
    await recordAudit(
      id,
      sheet,
      () => rawSheet(id),
      auditActor(actor),
      'creation-roll',
      {
        extra: [
          {
            path: 'roll.gil',
            label: `Gil inicial rolado (${result.formula ?? ''})`,
            before: null,
            after: {
              dice: result.sets[0],
              total: result.sums[0],
              rollId: result.rollId,
            },
          },
        ],
        force: true,
      }
    );
  }
  return result;
}

// ── Origem e evolução ────────────────────────────────────

/**
 * 1d10 for the origin city, once per sheet, with the sex the sheet has. Calling
 * again returns the same result, so a lost response is safe to retry.
 */
export async function rollOrigin(id: string, actor: IActor) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  if (!sheet.creation?.originRoll) {
    throw new CreationError('Esta ficha não rola a origem.', 409);
  }
  if (!sheet.originCity && sheet.creation.originCleared) {
    throw new CreationError('A origem foi removida pela staff.', 409);
  }
  const rolled = await CreationRollModel.exists({
    playerId: sheet._id,
    kind: 'origin',
  });
  if (!rolled) {
    if (sheet.originCity) {
      throw new CreationError(
        sheet.originCity.by === 'choice'
          ? 'A origem já foi escolhida: não há rolagem.'
          : 'A origem já foi definida pela staff.',
        409
      );
    }
    if (!sheet.sex) {
      throw new CreationError('Escolha o sexo antes de rolar a origem.', 409);
    }
    // Without the record the roll would silently skip the offer.
    if (!(await hasOfferRecords())) {
      throw new CreationError(
        'A rolagem de origem ainda não está disponível: avise a staff.',
        503
      );
    }
  }
  const result = await recordRoll(
    sheet,
    'origin',
    () => {
      const sex = sheet.sex as Sex;
      const face = randomInt(1, ORIGIN_DIE + 1);
      return {
        sets: [[face]],
        sums: [face],
        sex,
        outcome: originForRoll(face, sex)!.slug,
      };
    },
    actor
  );
  // Also relinks a roll whose sheet write was lost. A city already there (from
  // an earlier call, or the staff) stays, and so does one the staff removed.
  await PlayerModel.updateOne(
    {
      ...writeFilter(id, actor),
      originCity: { $exists: false },
      'creation.originCleared': { $ne: true },
    },
    {
      $set: {
        originCity: { slug: result.outcome, by: 'roll' },
        // On a relink a different sex can only be the staff's correction.
        ...(result.alreadyRolled && sheet.sex ? {} : { sex: result.sex }),
        ...(sheet.status === 'blank' ? { status: 'draft' } : {}),
      },
    }
  );
  if (!result.alreadyRolled) {
    await recordAudit(
      id,
      sheet,
      () => rawSheet(id),
      auditActor(actor),
      'creation-roll',
      {
        extra: [
          {
            path: 'roll.origin',
            label: 'Rolagem de origem (1d10)',
            before: null,
            after: {
              die: result.sums[0],
              city: originBySlug(result.outcome)?.name,
              rollId: result.rollId,
            },
          },
        ],
        force: true,
      }
    );
  }
  return getCreation(id, actor);
}

/**
 * The player picks the city instead of rolling: once, without the tenth result
 * and without any evolution offer. The same city again is a safe retry.
 */
export async function chooseOrigin(
  id: string,
  body: { slug?: unknown },
  actor: IActor
) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  if (!sheet.creation?.originRoll) {
    throw new CreationError('Esta ficha não escolhe a origem.', 409);
  }
  const city = CHOOSABLE_ORIGINS.find((c) => c.slug === body?.slug);
  if (!city) {
    throw new CreationError('Escolha uma das nove cidades.');
  }
  const sameChoice = (current: ISheet) =>
    current.originCity?.by === 'choice' &&
    current.originCity.slug === city.slug;
  const taken = () => new CreationError('A origem já foi definida.', 409);
  if (sheet.originCity) {
    if (sameChoice(sheet)) return getCreation(id, actor);
    throw taken();
  }
  if (sheet.creation.originCleared) {
    throw new CreationError('A origem foi removida pela staff.', 409);
  }
  if (await CreationRollModel.exists({ playerId: sheet._id, kind: 'origin' })) {
    throw new CreationError(
      'A origem já foi rolada: não dá para escolher.',
      409
    );
  }
  const written = await PlayerModel.updateOne(
    {
      ...writeFilter(id, actor),
      originCity: { $exists: false },
      'creation.originCleared': { $ne: true },
    },
    {
      $set: {
        originCity: { slug: city.slug, by: 'choice' },
        ...(sheet.status === 'blank' ? { status: 'draft' } : {}),
      },
    }
  );
  if (written.matchedCount === 0) {
    if (sameChoice(await loadSheet(id))) return getCreation(id, actor);
    throw taken();
  }
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'creation-draft',
    {
      extra: [
        {
          path: 'choice.origin',
          label: 'Origem escolhida (sem rolagem)',
          before: null,
          after: city.name,
        },
      ],
      force: true,
    }
  );
  return getCreation(id, actor);
}

/**
 * Accepts or refuses the offered evolution. Final for the player: the write
 * only lands on an undecided sheet. The staff can change the answer.
 */
export async function answerEvolution(
  id: string,
  body: { accept?: unknown },
  actor: IActor
) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  if (typeof body?.accept !== 'boolean') {
    throw new CreationError('Responda se aceita ou recusa a evolução.');
  }
  const offer = await offeredEvolution(sheet);
  if (!offer?.trigger) {
    throw new CreationError('Esta ficha não tem oferta de evolução.', 409);
  }
  const slug = body.accept ? offer.slug : null;
  const answered = () =>
    new CreationError(
      'A oferta já foi respondida: só a staff muda a resposta.',
      409
    );
  // Same answer again (a retry): recompute in case the first call stopped short.
  const same = async () => {
    await recompute(id);
    return getCreation(id, actor);
  };
  const stored = sheet.crossEvolution;
  if (stored && stored.slug === slug) return same();
  if (stored && !actor.isStaff) throw answered();

  const written = await PlayerModel.updateOne(
    {
      ...writeFilter(id, actor),
      'originCity.slug': offer.trigger.origin,
      'originCity.by': 'roll',
      sex: offer.trigger.sex,
      ...(actor.isStaff ? {} : { crossEvolution: { $exists: false } }),
    },
    {
      $set: {
        crossEvolution: { slug, by: actor.isStaff ? 'staff' : 'offer' },
      },
    }
  );
  if (written.matchedCount === 0) {
    const now = await loadSheet(id);
    if (now.crossEvolution && now.crossEvolution.slug === slug) return same();
    if (now.crossEvolution) throw answered();
    throw new CreationError('A ficha mudou enquanto você respondia.', 409);
  }
  await recompute(id);
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'creation-draft'
  );
  return getCreation(id, actor);
}

// ── Enviar, aprovar, devolver ────────────────────────────

const pushReview = (entry: IReviewEntry) => ({
  $push: { review: entry },
});

const REASON_RETURN = 'Ficha devolvida';

/**
 * Enviar: de rascunho ou devolvida. Reenviar uma ficha já enviada não repete
 * a entrada de revisão nem o evento. A mudança de estado é uma escrita só,
 * com o estado de origem no filtro: duas requisições simultâneas não duplicam.
 */
export async function submitSheet(id: string, actor: IActor) {
  const sheet = await loadSheet(id);
  assertWritable(actor, sheet);
  await settleShop(id, sheet, actor);
  const issues = await evaluateSheet(sheet, undefined, actor);
  if (issues.some((i) => i.kind === 'required')) {
    throw new CreationError('Ainda falta o que é obrigatório.', 422, issues);
  }
  if (sheet.status === 'submitted') {
    return { status: 'submitted' as const, issues };
  }
  const at = new Date().toISOString();
  const moved = await PlayerModel.updateOne(
    { _id: id, status: { $in: ['blank', 'draft', 'returned'] as const } },
    {
      $set: { status: 'submitted', 'creation.submittedAt': at },
      ...pushReview({ kind: 'submit', by: actor.username, at }),
    }
  );
  if (moved.matchedCount === 0) {
    const now = await loadSheet(id);
    if (now.status === 'submitted') {
      return { status: 'submitted' as const, issues };
    }
    throw new CreationError('A ficha mudou de estado.', 409);
  }
  await record(sheet, 'submit', 'Ficha enviada para aprovação', actor);
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'submit',
    {
      force: true,
    }
  );
  return { status: 'submitted' as const, issues };
}

/** Os rótulos dos campos da ficha, para o histórico (nunca os valores). */
const FIELD_LABELS: Record<string, string> = {
  name: 'Nome',
  race: 'Raça',
  gender: 'Gênero',
  sex: 'Sexo',
  class: 'Classe',
  classId: 'Classe',
  raceId: 'Raça',
  raceChoice: 'Escolha de raça',
  age: 'Idade',
  height: 'Altura',
  family: 'Família',
  kingdom: 'Reino',
  originCity: 'Origem',
  crossEvolution: 'Evolução racial',
  clan: 'Clã',
  deity: 'Divindade',
  subtitle: 'Epíteto',
  image: 'Retrato',
  size: 'Tamanho',
  type: 'Tipo',
  alignment: 'Tendência',
  chi: 'Chi',
  mana: 'Mana',
  faith: 'Fé',
  proficiencyBonus: 'Proficiência',
  combat: 'Combate',
  stats: 'Atributos',
  playerStats: 'Atributos',
  proficiencies: 'Perícias e proficiências',
  defenses: 'Defesas',
  senses: 'Sentidos',
  languages: 'Idiomas',
  abilities: 'Habilidades',
  traits: 'Traços',
  actions: 'Ações',
  bonusActions: 'Ações bônus',
  reactions: 'Reações',
  legendaryActions: 'Ações lendárias',
  playerSpellcasting: 'Magias',
  archetype: 'Arquétipo',
  talents: 'Talentos',
  talentMilestones: 'Marcos de talento',
  archetypeOrTalent: 'Ramo arquétipo/talento',
  equipment: 'Equipamento e gil',
  professions: 'Profissões',
  appearance: 'Aparência',
  backstory: 'História',
  narrationStyle: 'Narração',
};

/**
 * Aprova a ficha. Sem `edits` é a aprovação simples. Com `edits.fields` é a
 * "aprovação com ajustes": o narrador edita a ficha (as mesmas regras da edição
 * da staff numa ficha aprovada) e ela já sai aprovada, numa escrita só, com o
 * estado de origem no filtro (enviada ou devolvida). Os campos editados valem
 * como estão: nada é recalculado depois (o recompute da criação só roda em
 * rascunho, e a ficha aprovada o recusa).
 */
export async function approveSheet(
  id: string,
  actor: IActor,
  edits?: { fields?: unknown; updatedAt?: unknown }
) {
  assertAdmin(actor);
  const sheet = await loadSheet(id);
  assertInCreation(sheet);
  if (sheet.status === 'approved') {
    throw new CreationError('A ficha já foi aprovada.', 409);
  }
  const adjusting = !!edits && edits.fields !== undefined;
  if (
    adjusting &&
    sheet.status !== 'submitted' &&
    sheet.status !== 'returned'
  ) {
    throw new CreationError(
      'Só uma ficha enviada ou devolvida pode ser aprovada com ajustes.',
      409
    );
  }
  await settleShop(id, sheet, actor);
  const issues = await evaluateSheet(sheet);
  if (issues.some((i) => i.kind === 'required')) {
    throw new CreationError('Ainda falta o que é obrigatório.', 422, issues);
  }
  const at = new Date().toISOString();

  if (!adjusting) {
    const moved = await PlayerModel.updateOne(
      {
        _id: id,
        status: { $in: ['blank', 'draft', 'submitted', 'returned'] as const },
      },
      {
        $set: { status: 'approved' },
        ...pushReview({ kind: 'approve', by: actor.username, at }),
      }
    );
    if (moved.matchedCount === 0) {
      throw new CreationError('A ficha já foi aprovada.', 409);
    }
    await record(sheet, 'approve', 'Ficha aprovada', actor);
    await recordAudit(
      id,
      sheet,
      () => rawSheet(id),
      auditActor(actor),
      'approve',
      {
        force: true,
      }
    );
    return { status: 'approved' as const };
  }

  const data = pickWritablePlayerFields(edits.fields);
  normalizeSkills(data);
  try {
    normalizeFaith(data);
    normalizeFragments(data);
  } catch (error) {
    if (error instanceof SheetEditError) {
      throw new CreationError(error.message, error.status);
    }
    throw error;
  }
  // `staffSpeed` lives in `creation`, so it is not a writable field.
  const fieldsIn = isRecord(edits.fields) ? edits.fields : {};
  const hasSpeed = 'staffSpeed' in fieldsIn;
  const hasOrigin = 'originCity' in fieldsIn || 'crossEvolution' in fieldsIn;
  if (Object.keys(data).length === 0 && !hasSpeed && !hasOrigin) {
    throw new CreationError('Nada para ajustar: aprove sem ajustes.');
  }
  const current = await getPlayerById(id);
  if (!current) throw new CreationError('Ficha não encontrada.', 404);
  // Edição concorrente: a ficha mudou desde que o narrador a abriu.
  if (edits.updatedAt) {
    const storedAt = current.updatedAt
      ? new Date(current.updatedAt).getTime()
      : 0;
    if (storedAt && storedAt !== new Date(String(edits.updatedAt)).getTime()) {
      throw new CreationError('Esta ficha foi alterada em outro lugar.', 409);
    }
  }
  try {
    assertHiddenPoolsUntouched(current, sheet as unknown as Doc, data);
  } catch (error) {
    if (error instanceof SheetEditError) {
      throw new CreationError(error.message, error.status);
    }
    throw error;
  }
  normalizeStats(data, current as unknown as Doc);
  normalizeSpellDC(data, current as unknown as Doc);

  let speed: Awaited<ReturnType<typeof planSheetSpeed>>;
  try {
    speed = await planSheetSpeed(sheet, data, fieldsIn);
  } catch (error) {
    if (error instanceof PlayerSheetError) {
      throw new CreationError(
        error.message,
        error.name === 'UniqueConflictError' ? 409 : 400
      );
    }
    throw error;
  }

  let origin: Awaited<ReturnType<typeof planStaffOrigin>> | null = null;
  if (hasOrigin) {
    try {
      origin = await planStaffOrigin(sheet, fieldsIn);
    } catch (error) {
      if (error instanceof PlayerSheetError) {
        throw new CreationError(error.message, 400);
      }
      throw error;
    }
  }

  // Nothing was spent yet: the pool of a sheet in creation is full.
  await applyKitFaith(sheet as unknown as Doc, data, undefined, {
    full: true,
  });

  // Os rótulos do que mudou (nunca os valores).
  const labels = [
    ...new Set(
      Object.keys(data)
        .filter(
          (key) =>
            JSON.stringify((current as unknown as Doc)[key] ?? null) !==
            JSON.stringify(data[key] ?? null)
        )
        .map((key) => FIELD_LABELS[key] ?? key)
    ),
  ];
  if (speed.change) labels.push(speed.change.label);
  for (const key of Object.keys({ ...origin?.set, ...origin?.unset })) {
    // `creation.originCleared` is bookkeeping: `originCity` already names it.
    if (FIELD_LABELS[key]) labels.push(FIELD_LABELS[key]);
  }
  const entry: IReviewEntry = {
    kind: 'approve',
    notes: `Aprovada com ajustes: ${labels.join(', ') || 'sem alteração de campo'}`,
    by: actor.username,
    at,
  };
  let updated;
  try {
    updated = await updatePlayerById(id, data, {
      isStaff: true,
      where: {
        status: { $in: ['submitted', 'returned'] },
        // Se foi dado, a ficha tem de estar como o narrador a abriu.
        ...(edits.updatedAt
          ? { updatedAt: new Date(String(edits.updatedAt)) }
          : {}),
      },
      set: { ...speed.set, ...origin?.set, status: 'approved' },
      unset: { ...speed.unset, ...origin?.unset },
      push: { review: entry },
      // Perdida a corrida da raça/classe única, a ficha volta ao que era.
      revert: {
        set: { status: sheet.status },
        pull: { review: { kind: 'approve', at: entry.at } },
      },
    });
  } catch (error) {
    if (error instanceof PlayerSheetError) {
      throw new CreationError(
        error.message,
        error.name === 'UniqueConflictError' ? 409 : 400
      );
    }
    throw error;
  }
  if (!updated) {
    throw new CreationError(
      'A ficha mudou de estado enquanto você editava.',
      409
    );
  }
  await record(
    sheet,
    'approve',
    `Aprovada com ajustes: ${labels.join(', ') || 'sem alteração de campo'}`,
    actor
  );
  // A auditoria guarda o antes e o depois de cada campo (o histórico amigável
  // só os rótulos).
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'approve-adjust',
    {
      reason: 'Aprovada com ajustes',
      force: true,
      ...(speed.change ? { extra: [speed.change] } : {}),
    }
  );
  return { status: 'approved' as const, adjusted: labels };
}

export async function returnSheet(
  id: string,
  body: { notes?: unknown; steps?: unknown },
  actor: IActor
) {
  assertAdmin(actor);
  const sheet = await loadSheet(id);
  assertInCreation(sheet);
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  if (!notes) {
    throw new CreationError('Escreva as observações para a dona da ficha.');
  }
  if (sheet.status !== 'submitted') {
    throw new CreationError('Só uma ficha enviada pode ser devolvida.', 409);
  }
  const steps = (Array.isArray(body.steps) ? body.steps : [])
    .map(String)
    .filter((s): s is CreationStep => STEPS.includes(s as CreationStep));
  const at = new Date().toISOString();
  const moved = await PlayerModel.updateOne(
    { _id: id, status: 'submitted' },
    {
      $set: { status: 'returned' },
      ...pushReview({
        kind: 'return',
        notes: notes.slice(0, 4000),
        steps,
        by: actor.username,
        at,
      }),
    }
  );
  if (moved.matchedCount === 0) {
    throw new CreationError('A ficha mudou de estado.', 409);
  }
  // As observações ficam só em `review` (que a leitura pública não entrega); o
  // histórico de eventos não as repete.
  await record(sheet, 'return', REASON_RETURN, actor);
  await recordAudit(
    id,
    sheet,
    () => rawSheet(id),
    auditActor(actor),
    'return',
    {
      force: true,
    }
  );
  return { status: 'returned' as const };
}
