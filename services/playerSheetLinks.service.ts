import type {
  ICitizenAbility,
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
  ICitizenTalent,
  IPlayerLineage,
  ITalentMilestone,
  IArchetypeBranch,
  ITalentSlots,
} from '../db/citizens/citizen.d';
import type ICharacterClass from '../db/classes/class.d';
import type ITalentDoc from '../db/talents/talent.d';
import { isDeepStrictEqual } from 'node:util';
import { Types } from 'mongoose';
import CharacterClassModel from '../db/classes/classes';
import TalentModel from '../db/talents/talents';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import {
  exclusiveEvolutionConflict,
  getRaceCatalog,
  uniqueRaceConflict,
} from './race.service';
import { uniqueClassConflict } from './class.service';
import { closedClassMessage, type IClassAvailability } from '../lib/classView';
import {
  buildLineage,
  publicAbility,
  publicLineage,
  raceAbility,
  sanitizeRaceChoice,
  type IAbilityContext,
} from './raceLineage';
import {
  hybridResolvedTraits,
  isMixedRace,
  raceLabelOf,
  resolveRaceTraits,
} from './raceTraits.service';
import { loadHybrid } from './hybridSheet.service';
import {
  findTrait,
  hybridPointsOf,
  identicalOrigins,
  splitStaffPurchases,
} from '../lib/hybrid/rules';
import { matrixKey } from '../lib/hybrid/matrix';
import { originEntries } from '../lib/hybrid/origins';
import { hybridRuleKey, MIXED_PAUSED_MESSAGE } from '../lib/hybrid/client';
import PlayerModel from '../db/players/players';
import type { ICreationState } from '../db/players/player.d';
import {
  GENERAL_TALENT_FIELDS,
  classTalentOptions,
  generalTalentOption,
  type ITalentOption,
} from './talentCatalog';
import { talentSlotsOf } from './talentSlots';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
  talentNameKeys,
} from '../lib/talentLock';
import {
  deriveGrantedTalents,
  type IDeriveOptions,
  type IDerivedGrants,
  type IGrantedTalent,
  type IGrantPick,
  type IPendingGrant,
} from '../lib/grantedTalents';
import { classSlug as slugOf } from '../db/l10n/classes';
import { loadGrantsForSheet } from './talentGrants.service';
import { getClassCasting } from './classSpells.service';
import SpellModel from '../db/spells/spells';

/**
 * Raça e talentos da ficha: a leitura que resolve o que a ficha guarda e a
 * escrita que confere o que chega.
 *
 * Mesma divisão de `resolveArchetype`/`stripDerivedArchetype`: o documento
 * guarda só a ESCOLHA (`raceId`, `raceChoice`, `talents[{key, level, name}]`),
 * e tudo o que a escolha significa — habilidades, linhagem, escopo e descrição
 * dos talentos, marcos da classe — vem do códice a cada leitura, para uma
 * correção lá chegar a todas as fichas.
 *
 * Sem 'use server' de propósito: exporta uma classe de erro e tipos, e só é
 * usado por outros serviços no servidor.
 */

/** Falha de validação do que o cliente mandou gravar; vira 400 na rota. */
export class PlayerSheetError extends Error {}

/** Classe ou raça única tomada por outra ficha; as rotas respondem 409. */
export class UniqueConflictError extends PlayerSheetError {
  constructor(message: string) {
    super(message);
    this.name = 'UniqueConflictError';
  }
}

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MAX_TALENTS = 100;
const MAX_TALENT_LEVEL = 30;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const shortString = (value: unknown, max = 200) =>
  typeof value === 'string' && value.length > 0 && value.length <= max
    ? value
    : undefined;

// ── Raça ─────────────────────────────────────────────────

interface IRaceBook {
  byId: Map<string, IRaceCatalogEntry>;
  bySlug: Map<string, IRaceCatalogEntry>;
}

async function loadRaceBook(): Promise<IRaceBook> {
  const catalog = await getRaceCatalog();
  return {
    byId: new Map(catalog.map((race) => [race.id, race])),
    bySlug: new Map(catalog.map((race) => [race.slug, race])),
  };
}

/**
 * Só o que a leitura de UMA ficha precisa: a raça dela e, numa mista, as raças
 * de origem. Evita baixar o catálogo inteiro a cada visita ao embed.
 */
async function loadRaceBookFor(
  raceId: string,
  choice: unknown
): Promise<IRaceBook> {
  const [race] = await getRaceCatalog({ _id: raceId });
  if (!race) return { byId: new Map(), bySlug: new Map() };
  const parents =
    isRecord(choice) && Array.isArray(choice.parents)
      ? choice.parents.filter((s): s is string => typeof s === 'string')
      : [];
  // Races the staff granted a trait from are loaded too (mixed race only).
  const granted =
    isRecord(choice) && Array.isArray(choice.staffTraits)
      ? choice.staffTraits.flatMap((ref) =>
          isRecord(ref) && typeof ref.race === 'string' ? [ref.race] : []
        )
      : [];
  const slugs = [...new Set([...parents, ...granted])];
  const others =
    slugs.length > 0 ? await getRaceCatalog({ slug: { $in: slugs } }) : [];
  return {
    byId: new Map([[race.id, race]]),
    bySlug: new Map([race, ...others].map((r) => [r.slug, r])),
  };
}

const MODIFIER_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** Nível, proficiência e modificadores da ficha, para os números da habilidade. */
function abilityContextOf(
  player: {
    level?: unknown;
    proficiencyBonus?: unknown;
    playerStats?: unknown;
  },
  lineage: IPlayerLineage
): IAbilityContext | undefined {
  const level = Number(player.level);
  const proficiencyBonus = Number(player.proficiencyBonus);
  if (!Number.isFinite(level) || level < 1) return undefined;
  const stats = isRecord(player.playerStats) ? player.playerStats : {};
  const modifiers: IAbilityContext['modifiers'] = {};
  for (const key of MODIFIER_KEYS) {
    const detail = stats[key];
    const mod = isRecord(detail) ? Number(detail.modifier) : NaN;
    if (Number.isFinite(mod)) modifiers[key] = mod;
  }
  return {
    level,
    proficiencyBonus: Number.isFinite(proficiencyBonus) ? proficiencyBonus : 2,
    modifiers,
    lineage,
  };
}

/**
 * As habilidades raciais e a placa de linhagem de uma ficha ligada a uma raça.
 * Sem `raceId` (ou com raça que sumiu do códice), a ficha segue como texto.
 *
 * This feeds the public sheet read: what only the owner and the staff see is
 * cut here and served by `getSheetHeritage`.
 */
export async function resolveRaceLink(player: {
  _id?: unknown;
  raceId?: unknown;
  raceChoice?: unknown;
  level?: unknown;
  proficiencyBonus?: unknown;
  playerStats?: unknown;
}): Promise<{
  abilities: ICitizenAbility[];
  lineage?: IPlayerLineage;
  /** O códice que já foi carregado, para as concessões raciais não o relerem. */
  book?: IRaceBook;
}> {
  const id = String(player.raceId ?? '');
  if (!OBJECT_ID.test(id)) return { abilities: [] };

  const book = await loadRaceBookFor(id, player.raceChoice);
  const race = book.byId.get(id);
  if (!race) return { abilities: [], book };

  const choice = isRecord(player.raceChoice)
    ? (player.raceChoice as ICitizenRaceChoice)
    : {};
  const hybrid = await loadHybrid(race, choice, book.bySlug);
  const traits = hybrid
    ? hybridResolvedTraits(hybrid.result, book.bySlug)
    : resolveRaceTraits(race, choice);
  const lineage = buildLineage(
    race,
    choice,
    book.bySlug,
    traits,
    hybrid && {
      result: hybrid.result,
      rows: hybrid.book.rows,
      staffSpeed: await staffSpeedOf(player._id),
    }
  );
  const context = abilityContextOf(player, lineage);
  return {
    abilities: traits.map((trait) =>
      publicAbility(raceAbility(trait, context))
    ),
    lineage: publicLineage(lineage),
    book,
  };
}

/** `creation` is left out of the public read, so it is fetched on its own. */
async function staffSpeedOf(id: unknown) {
  if (!OBJECT_ID.test(String(id ?? ''))) return undefined;
  const sheet = await PlayerModel.findById(String(id))
    .select('creation.staffSpeed')
    .lean<{ creation?: Pick<ICreationState, 'staffSpeed'> } | null>();
  return sheet?.creation?.staffSpeed;
}

// ── Talentos ─────────────────────────────────────────────

interface IStoredTalent {
  key: string;
  level: number;
  name: string;
  source?: 'race' | 'list';
}

const readStoredTalents = (raw: unknown): IStoredTalent[] =>
  (Array.isArray(raw) ? raw : []).flatMap((item) => {
    if (!isRecord(item)) return [];
    const key = shortString(item.key);
    if (!key) return [];
    const level = Number(item.level);
    return [
      {
        key,
        level: Number.isFinite(level)
          ? Math.min(MAX_TALENT_LEVEL, Math.max(1, Math.round(level)))
          : 1,
        name: shortString(item.name) ?? key,
        ...(item.source === 'race' || item.source === 'list'
          ? { source: item.source }
          : {}),
      },
    ];
  });

export type ClassForTalents = Pick<
  ICharacterClass,
  | 'slug'
  | 'name'
  | 'aliases'
  | 'talents'
  | 'levels'
  | 'features'
  | 'talentLevels'
  | 'edition'
  | 'kit'
> &
  // Só a leitura da ficha carrega os arquétipos (as concessões deles).
  Partial<Pick<ICharacterClass, 'archetypes'>>;

/** O que as concessões de talento leem de uma ficha. */
interface IGrantSource {
  classId?: unknown;
  level?: unknown;
  talents?: unknown;
  archetype?: unknown;
  featureChoices?: unknown;
  catalogPicks?: unknown;
  grantPicks?: unknown;
  raceId?: unknown;
  raceChoice?: unknown;
}

/** As refs `race:…` das habilidades que a raça da ficha concede. */
async function raceGrantRefs(
  source: IGrantSource,
  loaded?: IRaceBook
): Promise<string[]> {
  const id = String(source.raceId ?? '');
  if (!OBJECT_ID.test(id)) return [];
  const book = loaded ?? (await loadRaceBookFor(id, source.raceChoice));
  const race = book.byId.get(id);
  if (!race) return [];
  const choice = isRecord(source.raceChoice)
    ? (source.raceChoice as ICitizenRaceChoice)
    : {};
  const hybrid = await loadHybrid(race, choice, book.bySlug);
  if (hybrid) {
    // The ref points to where the trait comes from, not to the mixed race.
    return hybrid.result.traits.flatMap((held) => {
      if (!held.effective || held.pendingAnatomy) return [];
      const name = slugOf(held.trait.name ?? '');
      const { race: from, subrace } = held.ref;
      const origin = hybrid.result.origins.find((o) => o.key === held.origin);
      const sub = subrace?.startsWith('evolucao:')
        ? undefined
        : (subrace ?? origin?.subrace);
      return [
        `race:${from}:${name}`,
        ...(sub ? [`race:${from}/${sub}:${name}`] : []),
      ];
    });
  }
  return resolveRaceTraits(race, choice).flatMap((trait) => {
    const name = slugOf(trait.name ?? '');
    return [
      `race:${race.slug}:${name}`,
      ...(choice.subrace
        ? [`race:${race.slug}/${choice.subrace}:${name}`]
        : []),
    ];
  });
}

/**
 * Os talentos CONCEDIDOS da ficha, derivados: nada aqui é gravado. Uma consulta
 * indexada pelas definições; os nomes concedidos são casados com o catálogo
 * (talentos da classe e gerais) para saber a chave e o que está fora dele.
 */
export async function deriveGrantsFor(
  source: IGrantSource,
  initialClass: ClassForTalents | null,
  raceBook?: IRaceBook
): Promise<IDerivedGrants> {
  const empty: IDerivedGrants = { granted: [], pending: [] };
  // A class 2.0 grants no talent; its slug must not reach the definitions of
  // the class it replaces.
  let klass = initialClass?.edition === 2 ? null : initialClass;
  const talents = readStoredTalents(source.talents);
  const hasRace = OBJECT_ID.test(String(source.raceId ?? ''));
  if (!klass && talents.length === 0 && !hasRace) return empty;
  const raceRefs = hasRace ? await raceGrantRefs(source, raceBook) : [];
  const defs = await loadGrantsForSheet({
    classSlug: klass?.slug,
    talentKeys: talents.map((t) => t.key),
    raceRefs,
  });
  if (defs.length === 0) return empty;

  const level = Math.max(1, Math.round(Number(source.level)) || 1);
  const options = classTalentOptions(klass);
  const sheet = {
    level,
    talents,
    archetype: isRecord(source.archetype)
      ? (source.archetype as { slug?: string; features?: string[] })
      : null,
    featureChoices: Array.isArray(source.featureChoices)
      ? (source.featureChoices as { level: number; name: string }[])
      : [],
    catalogPicks: Array.isArray(source.catalogPicks)
      ? (source.catalogPicks as {
          catalog: string;
          item: string;
          level: number;
        }[])
      : [],
    grantPicks: Array.isArray(source.grantPicks)
      ? (source.grantPicks as IGrantPick[])
      : [],
    raceRefs,
  };
  const classTalentKeys = new Set(options.map((o) => o.key));
  // As habilidades de arquétipo só são lidas quando a ficha tem arquétipo e a
  // classe veio sem eles (a escrita carrega a classe enxuta).
  if (klass && !klass.archetypes && sheet.archetype?.slug) {
    const withArch = await CharacterClassModel.findOne({ slug: klass.slug })
      .select('archetypes')
      .lean<Pick<ICharacterClass, 'archetypes'>>();
    klass = { ...klass, archetypes: withArch?.archetypes ?? [] };
  }
  const run = (extra: IDeriveOptions = {}) =>
    deriveGrantedTalents(sheet, klass, defs, { classTalentKeys, ...extra });

  const first = run();
  if (first.granted.length === 0) return first;

  // O catálogo que a ficha enxerga: os da classe e os gerais (só carregados
  // quando algum nome concedido não é da classe).
  const index = new Map<string, { key: string; name: string }>();
  const addOption = (name: string, key: string) => {
    for (const k of talentNameKeys(name)) {
      if (!index.has(k)) index.set(k, { key, name });
    }
  };
  for (const o of options) addOption(o.name, o.key);
  const wanted = first.granted.map((g) => g.name);
  if (!wanted.every((n) => talentNameKeys(n).some((k) => index.has(k)))) {
    // Só os nomes que faltam. O catálogo escreve "Pontaria: Saque Rápido" e o
    // texto cita só o fim, então a variante depois de ":" também casa.
    const found = await TalentModel.find({
      $or: [
        { name: { $in: wanted } },
        ...wanted.map((n) => ({
          name: new RegExp(`:\\s*${escapeRegex(n)}$`, 'i'),
        })),
      ],
    })
      .select('name slug -_id')
      .lean<ITalentDoc[]>();
    for (const doc of found) addOption(doc.name, doc.slug);
  }
  return run({
    resolve: (name) => {
      const [full, ...rest] = talentNameKeys(name);
      return index.get(full) ?? rest.map((k) => index.get(k)).find(Boolean);
    },
  });
}

/**
 * A classe como talentos e vagas a precisam: só as características cujo nome
 * começa com "Talento(s)" (a regra de vagas e de repetição mora no texto
 * delas), em vez das dezenas de características completas.
 */
export async function loadClassForTalents(classId: unknown) {
  const id = String(classId ?? '');
  if (!OBJECT_ID.test(id)) return null;
  const [klass] = await CharacterClassModel.aggregate<ClassForTalents>([
    { $match: { _id: new Types.ObjectId(id) } },
    {
      $project: {
        slug: 1,
        name: 1,
        aliases: 1,
        talents: 1,
        levels: 1,
        talentLevels: 1,
        edition: 1,
        'kit.progression': 1,
        features: {
          $filter: {
            input: { $ifNull: ['$features', []] },
            as: 'f',
            cond: {
              $regexMatch: {
                input: { $ifNull: ['$$f.name', ''] },
                regex: '^\\s*talentos?\\b',
                options: 'i',
              },
            },
          },
        },
      },
    },
  ]);
  return klass ?? null;
}

/** Os talentos da ficha com escopo, descrição e marcos resolvidos do códice. */
export async function resolveTalents(
  player: IGrantSource,
  // A leitura carrega a classe uma vez; `undefined` = buscar aqui.
  preloaded?: ClassForTalents | null,
  raceBook?: IRaceBook
): Promise<{
  talents?: ICitizenTalent[];
  talentSlots?: ITalentSlots;
  grantedTalents?: IGrantedTalent[];
  pendingGrants?: IPendingGrant[];
}> {
  const stored = readStoredTalents(player.talents);
  const klass =
    preloaded === undefined
      ? await loadClassForTalents(player.classId)
      : preloaded;

  // Derivados na leitura, fora de `talents`: não ocupam vaga e nunca voltam
  // para o banco (o cliente não os reenvia como escolha).
  const derived = await deriveGrantsFor(player, klass, raceBook);
  const grants = {
    ...(derived.granted.length > 0 ? { grantedTalents: derived.granted } : {}),
    ...(derived.pending.length > 0 ? { pendingGrants: derived.pending } : {}),
  };

  const talentSlots: ITalentSlots | undefined = klass
    ? {
        ...talentSlotsOf(klass),
        className: klass.name,
      }
    : undefined;

  if (stored.length === 0) {
    return { ...(talentSlots ? { talentSlots } : {}), ...grants };
  }

  const classOptions = new Map(
    classTalentOptions(klass).map((option) => [option.key, option])
  );
  const generalKeys = [
    ...new Set(
      stored.filter((t) => !classOptions.has(t.key)).map((t) => t.key)
    ),
  ];
  const general = new Map(
    (generalKeys.length > 0
      ? await TalentModel.find({ slug: { $in: generalKeys } })
          .select(GENERAL_TALENT_FIELDS)
          .lean<ITalentDoc[]>()
      : []
    ).map((doc) => [doc.slug, generalTalentOption(doc)])
  );

  const talents = stored.map((entry): ICitizenTalent => {
    const option: ITalentOption | undefined =
      classOptions.get(entry.key) ?? general.get(entry.key);
    if (!option) return { ...entry, orphan: true };
    return {
      key: entry.key,
      level: entry.level,
      ...(entry.source ? { source: entry.source } : {}),
      name: option.name,
      scope: option.scope,
      category: option.category,
      prerequisites: option.prerequisites,
      description: option.description,
      group: option.group,
      stackable: option.stackable,
    };
  });

  return { talents, ...(talentSlots ? { talentSlots } : {}), ...grants };
}

/** Só o que é escolha vai para o documento: sai tudo o que foi derivado. */
export function stripDerivedTalents(talents: unknown): IStoredTalent[] {
  return readStoredTalents(talents);
}

async function sanitizeTalents(
  raw: unknown,
  classId: unknown,
  storedRaw: unknown,
  characterLevel?: number,
  isStaff = false,
  // O resto da ficha, para os talentos concedidos (arquétipo, escolhas, raça).
  grantSource: IGrantSource = {}
): Promise<IStoredTalent[]> {
  if (!Array.isArray(raw)) {
    throw new PlayerSheetError('Os talentos precisam ser uma lista.');
  }
  if (raw.length > MAX_TALENTS) {
    throw new PlayerSheetError(`Talentos demais (máximo ${MAX_TALENTS}).`);
  }
  const incoming = readStoredTalents(raw);
  if (incoming.length !== raw.length) {
    throw new PlayerSheetError('Há um talento sem identificação.');
  }

  const stored = readStoredTalents(storedRaw);
  const storedCount = (key: string) =>
    stored.filter((t) => t.key === key).length;

  const klass = await loadClassForTalents(classId);
  const classOptions = new Map(
    classTalentOptions(klass).map((o) => [o.key, o])
  );
  const generalKeys = [
    ...new Set(
      incoming.filter((t) => !classOptions.has(t.key)).map((t) => t.key)
    ),
  ];
  const generalDocs = new Map(
    (generalKeys.length > 0
      ? await TalentModel.find({ slug: { $in: generalKeys } })
          .select(GENERAL_TALENT_FIELDS)
          .lean<ITalentDoc[]>()
      : []
    ).map((doc) => [doc.slug, doc])
  );
  const general = new Map(
    [...generalDocs].map(([slug, doc]) => [slug, generalTalentOption(doc)])
  );

  // Os nomes que o pré-requisito pode citar (todos os gerais e os da classe) e
  // os talentos que a ficha terá depois da gravação.
  const knownNames = [...classOptions.values()].map((o) => o.name);
  if (!isStaff && characterLevel) {
    const all = await TalentModel.find({}).select('name').lean<ITalentDoc[]>();
    knownNames.push(...all.map((d) => d.name));
  }
  const known = buildKnownTalentNames(knownNames);
  const chosenNames = incoming.map(
    (t) => (classOptions.get(t.key) ?? general.get(t.key))?.name ?? t.name
  );
  // Possuído é um conjunto só: os escolhidos mais os concedidos por eles, pela
  // classe, pelo arquétipo e pela raça. Só a trava da jogadora o consulta.
  const granted =
    !isStaff && characterLevel
      ? (
          await deriveGrantsFor(
            {
              ...grantSource,
              classId,
              level: characterLevel,
              talents: incoming,
            },
            klass
          )
        ).granted
      : [];
  const ownedNames = ownedTalentNames(
    chosenNames.map((name) => ({ name })),
    granted
  );

  const counts = new Map<string, number>();
  return incoming.map((entry) => {
    const option = classOptions.get(entry.key) ?? general.get(entry.key);
    // Um talento que já estava gravado e saiu do catálogo (a classe mudou, o
    // tópico foi reimportado) é mantido: recusar travaria o save de quem só
    // quer mexer em outra coisa. Só o que entra agora precisa existir.
    if (!option && storedCount(entry.key) === 0) {
      throw new PlayerSheetError(`Talento desconhecido: "${entry.name}".`);
    }

    const count = (counts.get(entry.key) ?? 0) + 1;
    counts.set(entry.key, count);

    // Talento de classe do catálogo geral (`classSlug`) só serve à classe dele.
    // Regra da jogadora; a staff pode tudo, e o que já estava gravado fica.
    const ownerClass = generalDocs.get(entry.key)?.classSlug;
    if (
      option &&
      !isStaff &&
      ownerClass &&
      ownerClass !== klass?.slug &&
      count > storedCount(entry.key)
    ) {
      throw new PlayerSheetError(
        `"${option.name}" é um talento de outra classe.`
      );
    }

    // Pré-requisito de NÍVEL e de TALENTO é regra dura para a jogadora: o que
    // está travado não entra (os já gravados ficam, como acima). A staff pode
    // tudo. Já o número de vagas de talento é só informativo e não bloqueia: um
    // bônus de classe ou decisão do mestre pode dar mais talentos do que a
    // tabela diz.
    if (
      option &&
      !isStaff &&
      characterLevel &&
      count > storedCount(entry.key)
    ) {
      const reasons = talentLockReasons(option, {
        level: characterLevel,
        className: klass?.name,
        known,
        owned: ownedNames,
      });
      if (reasons.length > 0) {
        throw new PlayerSheetError(
          `"${option.name}" está travado: requer ${reasons.join(', ')}.`
        );
      }
    }
    const allowed = option?.stackable
      ? Infinity
      : Math.max(1, storedCount(entry.key));
    if (count > allowed) {
      throw new PlayerSheetError(
        `"${option?.name ?? entry.name}" não pode ser escolhido mais de uma vez.`
      );
    }

    return {
      key: entry.key,
      level: entry.level,
      name: option?.name ?? entry.name,
      // Só a origem já gravada (racial, ou talento de lista) continua: o
      // cliente não se declara racial nem de lista.
      ...(entry.source &&
      stored.some((t) => t.key === entry.key && t.source === entry.source)
        ? { source: entry.source }
        : {}),
    };
  });
}

// ── Marcos de talento ────────────────────────────────────

/**
 * Em cada marco geral ("+2 em um atributo ou +1 em dois ou um Talento") a
 * ficha grava o que o jogador fez com ele. Só a escolha: a lista de marcos vem
 * da tabela da classe. Um item por nível; o resto é descartado em silêncio,
 * porque o cliente só manda o que a tela oferece.
 */
export function sanitizeMilestones(raw: unknown): ITalentMilestone[] {
  if (!Array.isArray(raw)) return [];
  const byLevel = new Map<number, ITalentMilestone>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const level = Math.round(Number(item.level));
    if (!Number.isFinite(level) || level < 1 || level > MAX_TALENT_LEVEL) {
      continue;
    }
    if (item.use !== 'attribute' && item.use !== 'talent') continue;
    byLevel.set(level, { level, use: item.use });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}

/**
 * O ramo de cada vaga "Habilidade de Arquétipo ou Talento". Um item por nível,
 * ordenado; o que não for 'archetype' ou 'talent' é descartado.
 */
export function sanitizeArchetypeBranches(raw: unknown): IArchetypeBranch[] {
  if (!Array.isArray(raw)) return [];
  const byLevel = new Map<number, IArchetypeBranch>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const level = Math.round(Number(item.level));
    if (!Number.isFinite(level) || level < 1 || level > MAX_TALENT_LEVEL) {
      continue;
    }
    if (item.use !== 'archetype' && item.use !== 'talent') continue;
    byLevel.set(level, { level, use: item.use });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}

// ── Classe ───────────────────────────────────────────────

/**
 * A ficha embutida agora escolhe a classe (a camada de escolha do códice), então
 * `classId` precisa das mesmas conferências do editor do app: a classe existe,
 * não é única de outra pessoa, e o texto `class` acompanha o nome dela.
 */
async function prepareClassWrite(
  stored: IStoredSheetLinks | null,
  update: Record<string, unknown>,
  isStaff: boolean
): Promise<void> {
  const next = update.classId;
  if (next === null || next === undefined || next === '') {
    update.classId = null;
    await resetClassChoices(stored, update, isStaff, null);
    return;
  }
  const id = String(next);
  if (!OBJECT_ID.test(id)) throw new PlayerSheetError('Classe inválida.');

  const klass = await CharacterClassModel.findById(id)
    .select(
      'name edition selectable unavailableReason kit.status kit.archetypes.id'
    )
    .lean<
      IClassAvailability & {
        name?: string;
        kit?: { status?: string; archetypes?: { id: string }[] };
      }
    >();
  if (!klass) throw new PlayerSheetError('Classe não encontrada no códice.');

  // Só a ESCOLHA é barrada: quem já está na classe salva a ficha normalmente.
  if (!isStaff && id !== String(stored?.classId ?? '')) {
    const closed = closedClassMessage(klass);
    if (closed) throw new PlayerSheetError(closed);
  }

  const conflict = await uniqueClassConflict(id, stored?.slug);
  if (conflict) throw new PlayerSheetError(conflict);

  update.classId = id;
  update.class = klass.name;
  if (id !== String(stored?.classId ?? '')) {
    await resetClassChoices(stored, update, isStaff, klass);
  }
}

const classEdition = async (classId: unknown) => {
  const id = String(classId ?? '');
  if (!OBJECT_ID.test(id)) return undefined;
  const klass = await CharacterClassModel.findById(id)
    .select('edition')
    .lean<{ edition?: number }>();
  return klass?.edition;
};

const archetypeSlug = (value: unknown): string | undefined =>
  isRecord(value) && typeof value.slug === 'string' && value.slug
    ? value.slug
    : undefined;

/**
 * The class changed: the 2.0 picks belong to the old one. `archetype.slug`
 * holds a kit id, so it goes too when either side is a class 2.0, even one
 * stored without a class. A staff edit is final: the archetype sent in the same
 * write stays if it belongs to the new kit or, leaving a 2.0 class for an old
 * one, if it differs from the stored id.
 */
async function resetClassChoices(
  stored: IStoredSheetLinks | null,
  update: Record<string, unknown>,
  isStaff: boolean,
  next: { edition?: number; kit?: { archetypes?: { id: string }[] } } | null
): Promise<void> {
  if (stored?.classPicks) update.classPicks = null;
  if (!stored?.archetype && !('archetype' in update)) return;
  const toKit = next?.edition === 2;
  if (!toKit && (await classEdition(stored?.classId)) !== 2) return;
  const slug = archetypeSlug(update.archetype);
  const keeps =
    isStaff &&
    !!slug &&
    (toKit
      ? !!next?.kit?.archetypes?.some((a) => a.id === slug)
      : slug !== archetypeSlug(stored?.archetype));
  if (!keeps) update.archetype = null;
}

/**
 * The staff swapped or removed the archetype of a class 2.0: the previous
 * choice is undone, so its level and the spent retraining go with it. Otherwise
 * the slots holding exclusives of the old archetype could never be refilled.
 */
async function reopenArchetypeChoice(
  stored: IStoredSheetLinks | null,
  update: Record<string, unknown>
): Promise<void> {
  if ('classPicks' in update || !isRecord(stored?.classPicks)) return;
  const before = archetypeSlug(stored.archetype);
  if (!before || before === archetypeSlug(update.archetype)) return;
  if ((await classEdition(stored.classId)) !== 2) return;
  const picks = { ...stored.classPicks };
  delete picks.archetypeChosenAtLevel;
  delete picks.retrainClosed;
  update.classPicks = picks;
}

// ── Escrita ──────────────────────────────────────────────

/** O que a escrita precisa saber do documento antes da alteração. */
export interface IStoredSheetLinks {
  _id?: unknown;
  slug?: string;
  race?: string;
  raceId?: unknown;
  raceChoice?: unknown;
  classId?: unknown;
  level?: unknown;
  talents?: unknown;
  archetype?: unknown;
  featureChoices?: unknown;
  catalogPicks?: unknown;
  grantPicks?: unknown;
  classPicks?: unknown;
  playerSpellcasting?: { spellRefs?: unknown };
}

/**
 * The point-based heritage only: a purchase the staff adds that breaks the
 * rules moves to `staffTraits`, where no rule applies and nothing recalculates
 * it away. Returns the input to sanitize again, or `null` when nothing moves.
 * Purchases already stored are left alone: they may be leftovers of an origin
 * that has just changed, not a grant.
 */
async function moveStaffExtras(
  race: IRaceCatalogEntry,
  raw: unknown,
  sanitized: ICitizenRaceChoice,
  stored: ICitizenRaceChoice | undefined,
  bySlug: Map<string, IRaceCatalogEntry>
): Promise<Record<string, unknown> | null> {
  if (!isRecord(raw) || !Array.isArray(raw.hybridTraits)) return null;
  const hybrid = await loadHybrid(race, sanitized, bySlug);
  if (!hybrid) return null;
  const before = new Set((stored?.hybridTraits ?? []).map(matrixKey));
  const sent = (raw.hybridTraits as ICitizenRaceTraitRef[]).filter(
    (ref) => isRecord(ref) && findTrait(bySlug, ref)
  );
  const added = sent.filter((ref) => !before.has(matrixKey(ref)));
  const { outside, redundant } = splitStaffPurchases(
    {
      choice: { ...sanitized, hybridTraits: sent },
      ...hybrid.book,
      points: hybrid.result.points,
    },
    added
  );
  if (outside.length === 0 && redundant.length === 0) return null;
  const gone = new Set([...outside, ...redundant].map(matrixKey));
  return {
    ...raw,
    hybridTraits: sent.filter((ref) => !gone.has(matrixKey(ref))),
    staffTraits: [...(sanitized.staffTraits ?? []), ...outside],
  };
}

/**
 * Confere e normaliza raça e talentos antes de gravar. Altera `update`.
 *
 *   - O texto livre `race` é regravado a partir de `raceId` + `raceChoice`,
 *     como `class` é de `classId`. Editar o texto à mão de uma ficha ligada
 *     desliga o vínculo, pelo mesmo motivo de `unlinkClassIfRenamed`.
 *   - `raceChoice` é reduzido ao que a raça admite (ver `sanitizeChoice`).
 *   - `talents` guarda só `{ key, level, name }`; a repetição só vale para
 *     talento que se pega mais de uma vez.
 */
export async function prepareSheetLinksWrite(
  stored: IStoredSheetLinks | null,
  update: Record<string, unknown>,
  // `isStaff`: poder de staff NESTA ficha (nunca a dona). Sem ele valem as
  // regras da jogadora, inclusive os talentos travados.
  options: { isStaff?: boolean } = {}
): Promise<void> {
  const touchesRace = 'raceId' in update || 'raceChoice' in update;

  if (touchesRace) {
    const nextId = 'raceId' in update ? update.raceId : stored?.raceId;
    if (nextId === null || nextId === undefined || nextId === '') {
      update.raceId = null;
      update.raceChoice = null;
    } else {
      const id = String(nextId);
      if (!OBJECT_ID.test(id)) throw new PlayerSheetError('Raça inválida.');
      const book = await loadRaceBook();
      const race = book.byId.get(id);
      if (!race) throw new PlayerSheetError('Raça não encontrada no códice.');

      // Raça única: quem já a tem a mantém; para qualquer outra ficha a vaga
      // está tomada. É aqui que a regra é aplicada, não no seletor.
      const conflict = await uniqueRaceConflict(id, {
        id: stored?._id ? String(stored._id) : undefined,
        slug: stored?.slug,
      });
      if (conflict) throw new UniqueConflictError(conflict);

      const sameRace = String(stored?.raceId ?? '') === id;
      const rawChoice =
        'raceChoice' in update
          ? update.raceChoice
          : sameRace
            ? stored?.raceChoice
            : undefined;
      const kept =
        sameRace && isRecord(stored?.raceChoice)
          ? (stored.raceChoice as ICitizenRaceChoice)
          : undefined;
      const mixed = isMixedRace(race);
      // Without a point budget only the staff picks Mestiço. A sheet that
      // already has it keeps it.
      if (
        mixed &&
        !sameRace &&
        hybridPointsOf(race) === null &&
        !options.isStaff
      ) {
        throw new PlayerSheetError(MIXED_PAUSED_MESSAGE);
      }
      // A mixed choice sent back as stored is written as it is, so saving the
      // rest of the sheet never trims or refuses it.
      const unchanged = mixed && !!kept && isDeepStrictEqual(rawChoice, kept);
      // A evolução é da staff: o dono da ficha só mantém a que já está gravada
      // (e só na mesma raça — trocar de raça a limpa).
      const sanitize = (raw: unknown) =>
        sanitizeRaceChoice(race, raw, book.bySlug, {
          stored: kept,
          canSetEvolution: options.isStaff === true,
          canSetStaffTraits: options.isStaff === true,
        });
      let choice = unchanged ? kept : sanitize(rawChoice);
      // What the staff buys outside the rules becomes a staff grant.
      if (options.isStaff && !unchanged) {
        const moved = await moveStaffExtras(
          race,
          rawChoice,
          choice,
          kept,
          book.bySlug
        );
        if (moved) choice = sanitize(moved);
      }
      // Two origins at most, for the staff too: a third one has no rule at all.
      if (mixed && !unchanged && (choice.parents?.length ?? 0) > 2) {
        throw new PlayerSheetError('São no máximo duas origens.');
      }
      if (
        mixed &&
        !unchanged &&
        identicalOrigins(originEntries(choice), book.bySlug)
      ) {
        throw new PlayerSheetError(
          'As duas origens precisam ser diferentes em raça ou sub-raça.'
        );
      }
      // The player's purchases must follow the rules; the staff is free.
      if (
        !options.isStaff &&
        !unchanged &&
        (!kept || hybridRuleKey(kept) !== hybridRuleKey(choice))
      ) {
        const hybrid = await loadHybrid(race, choice, book.bySlug);
        const blocked = hybrid?.result.issues.find((i) => i.level === 'block');
        if (blocked) throw new PlayerSheetError(blocked.message);
      }
      // Evolução exclusiva vale como a raça única, inclusive para a staff.
      const evoConflict = await exclusiveEvolutionConflict(
        id,
        choice.evolution,
        {
          id: stored?._id ? String(stored._id) : undefined,
          slug: stored?.slug,
        }
      );
      if (evoConflict) throw new UniqueConflictError(evoConflict);

      update.raceId = id;
      update.raceChoice = choice;
      update.race = raceLabelOf(race, choice, book.bySlug);
    }
  } else if (typeof update.race === 'string' && stored?.raceId) {
    const book = await loadRaceBook();
    const race = book.byId.get(String(stored.raceId));
    const choice = isRecord(stored.raceChoice)
      ? (stored.raceChoice as ICitizenRaceChoice)
      : {};
    // O texto que já estava gravado também vale: o editor completo devolve a
    // ficha inteira, e uma raça renomeada no códice não pode desligar o vínculo
    // de quem não tocou no campo.
    const untouched =
      !!race &&
      (update.race === raceLabelOf(race, choice, book.bySlug) ||
        update.race === stored.race);
    if (!untouched) {
      update.raceId = null;
      update.raceChoice = null;
    }
  }

  // Class 2.0: the archetype is a rules-checked choice (level, race, one-time
  // retraining), never a generic field the player writes. Judged before a
  // class change below, on the class the sheet ends up with.
  if ('archetype' in update && !options.isStaff) {
    const classId = 'classId' in update ? update.classId : stored?.classId;
    if ((await classEdition(classId)) === 2) delete update.archetype;
  }

  if ('classId' in update) {
    await prepareClassWrite(stored, update, options.isStaff === true);
  }

  if ('archetype' in update && options.isStaff) {
    await reopenArchetypeChoice(stored, update);
  }

  if ('talentMilestones' in update) {
    update.talentMilestones = sanitizeMilestones(update.talentMilestones);
  }

  if ('archetypeOrTalent' in update) {
    update.archetypeOrTalent = sanitizeArchetypeBranches(
      update.archetypeOrTalent
    );
  }

  if ('talents' in update) {
    const classId = 'classId' in update ? update.classId : stored?.classId;
    const level = Number('level' in update ? update.level : stored?.level);
    update.talents = await sanitizeTalents(
      update.talents,
      classId,
      stored?.talents,
      Number.isFinite(level) && level > 0 ? level : undefined,
      options.isStaff === true,
      // A trava da jogadora lê as concessões só do que JÁ está gravado: o mesmo
      // PATCH não pode trazer o arquétipo ou a raça que destrava o talento.
      // A staff pode tudo e a trava dela não é consultada.
      options.isStaff === true
        ? {
            archetype:
              'archetype' in update ? update.archetype : stored?.archetype,
            featureChoices: stored?.featureChoices,
            catalogPicks: stored?.catalogPicks,
            grantPicks: stored?.grantPicks,
            raceId: 'raceId' in update ? update.raceId : stored?.raceId,
            raceChoice:
              'raceChoice' in update ? update.raceChoice : stored?.raceChoice,
          }
        : {
            archetype: stored?.archetype,
            featureChoices: stored?.featureChoices,
            catalogPicks: stored?.catalogPicks,
            grantPicks: stored?.grantPicks,
            raceId: stored?.raceId,
            raceChoice: stored?.raceChoice,
          }
    );
  }
}

// ── Limite de magias e unicidade ─────────────────────────

const refIds = (raw: unknown): string[] =>
  (Array.isArray(raw) ? raw : []).flatMap((ref) =>
    isRecord(ref) && OBJECT_ID.test(String(ref.spellId))
      ? [String(ref.spellId)]
      : []
  );

/**
 * As magias preparadas não passam do TOTAL de espaços da tabela da classe, de
 * qualquer círculo (truques: `cantripsKnown`). Só recusa o círculo que CRESCEU além do limite:
 * uma ficha antiga já acima dele continua podendo salvar outras coisas.
 */
export async function assertSpellLimits(args: {
  classId: unknown;
  level: unknown;
  nextRefs: unknown;
  storedRefs: unknown;
}): Promise<void> {
  const next = refIds(args.nextRefs);
  if (next.length === 0) return;
  const casting = await getClassCasting(
    args.classId ? String(args.classId) : undefined,
    Number(args.level)
  );
  if (!casting) return;

  const stored = refIds(args.storedRefs);
  const docs = await SpellModel.find({ _id: { $in: [...next, ...stored] } })
    .select('circle')
    .lean<{ _id: unknown; circle: number }[]>();
  const circleOf = new Map(docs.map((d) => [String(d._id), d.circle]));
  const tally = (ids: string[]) => {
    let cantrips = 0;
    let prepared = 0;
    let beyond = 0;
    for (const id of ids) {
      const c = circleOf.get(id);
      if (c === undefined) continue;
      if (c === 0) cantrips += 1;
      else {
        prepared += 1;
        if (c > casting.maxCircle) beyond += 1;
      }
    }
    return { cantrips, prepared, beyond };
  };
  const after = tally(next);
  const before = tally(stored);

  if (
    after.cantrips > casting.cantripsKnown &&
    after.cantrips > before.cantrips
  ) {
    throw new PlayerSheetError(
      `Truques demais: a classe conhece ${casting.cantripsKnown}.`
    );
  }
  if (after.beyond > 0 && after.beyond > before.beyond) {
    throw new PlayerSheetError(
      `Há magia de um círculo que o personagem ainda não conjura (até o ${casting.maxCircle}º).`
    );
  }
  // O personagem CONHECE todas as magias da classe até o maior círculo; o que
  // tem limite é PREPARAR: no máximo o total de espaços, de qualquer círculo.
  if (
    after.prepared > casting.preparedLimit &&
    after.prepared > before.prepared
  ) {
    throw new PlayerSheetError(
      `Magias preparadas demais: o limite é ${casting.preparedLimit}, a soma dos espaços de todos os círculos.`
    );
  }
}

interface IPrevLinks {
  classId?: unknown;
  class?: string;
  raceId?: unknown;
  race?: string;
  raceChoice?: unknown;
}

/**
 * Classe e raça únicas, conferidas DEPOIS da escrita: a conferência de antes
 * (`uniqueClassConflict`/`uniqueRaceConflict`) não é atômica, e duas fichas
 * gravando ao mesmo tempo passariam as duas. Se, com a escrita feita, mais de
 * uma ficha tem a mesma classe/raça única, a mudança é desfeita (ou, numa
 * criação, a ficha é apagada) e o chamador responde 409.
 */
export async function guardUniqueAfterWrite(
  id: string,
  prev: IPrevLinks | null,
  next: { classId?: unknown; raceId?: unknown; raceChoice?: unknown },
  // Escritas que mudaram mais que os vínculos (a aprovação com ajustes)
  // desfazem também o estado e a entrada de revisão.
  extra?: { set?: Record<string, unknown>; pull?: Record<string, unknown> }
): Promise<void> {
  const [{ default: PlayerModel }, { default: CitizenModel }] =
    await Promise.all([
      import('../db/players/players'),
      import('../db/citizens/citizens'),
    ]);

  const revert = async (set: Record<string, unknown>) => {
    if (prev) {
      await PlayerModel.updateOne(
        { _id: id },
        {
          $set: { ...set, ...(extra?.set ?? {}) },
          ...(extra?.pull ? { $pull: extra.pull } : {}),
        }
      );
    } else await PlayerModel.deleteOne({ _id: id });
  };

  const classId = next.classId ? String(next.classId) : '';
  if (classId && classId !== String(prev?.classId ?? '')) {
    const klass = await CharacterClassModel.findById(classId)
      .select('name isUnique')
      .lean<{ name?: string; isUnique?: boolean }>();
    if (klass?.isUnique) {
      const holders =
        (await PlayerModel.countDocuments({ classId })) +
        (await CitizenModel.countDocuments({ classId }));
      if (holders > 1) {
        await revert({ classId: prev?.classId ?? null, class: prev?.class });
        throw new UniqueConflictError(
          `${klass.name ?? 'Esta classe'} é uma classe única e foi tomada por outra ficha ao mesmo tempo. A troca foi desfeita.`
        );
      }
    }
  }

  const raceId = next.raceId ? String(next.raceId) : '';
  // Evolução exclusiva: depois da escrita, mais de uma ficha com ela desfaz a
  // troca (a conferência de antes não é atômica), como na raça única.
  const evolution =
    isRecord(next.raceChoice) && typeof next.raceChoice.evolution === 'string'
      ? next.raceChoice.evolution
      : '';
  const prevEvolution =
    isRecord(prev?.raceChoice) &&
    typeof (prev?.raceChoice as Record<string, unknown>).evolution === 'string'
      ? String((prev?.raceChoice as Record<string, unknown>).evolution)
      : '';
  if (
    raceId &&
    evolution &&
    (evolution !== prevEvolution || raceId !== String(prev?.raceId ?? ''))
  ) {
    const { default: RaceModel } = await import('../db/races/races');
    const race = await RaceModel.findById(raceId)
      .select('evolutions.slug evolutions.name evolutions.access')
      .lean<{
        evolutions?: { slug: string; name: string; access?: string }[];
      }>();
    const evo = race?.evolutions?.find((e) => e.slug === evolution);
    if (
      evo?.access === 'exclusivo' &&
      (await PlayerModel.countDocuments({
        raceId,
        'raceChoice.evolution': evolution,
      })) > 1
    ) {
      await revert({
        raceId: prev?.raceId ?? null,
        raceChoice: prev?.raceChoice ?? null,
        race: prev?.race,
      });
      throw new UniqueConflictError(
        `${evo.name} é uma evolução exclusiva e foi tomada por outra ficha ao mesmo tempo. A troca foi desfeita.`
      );
    }
  }

  if (raceId && raceId !== String(prev?.raceId ?? '')) {
    const { default: RaceModel } = await import('../db/races/races');
    const race = await RaceModel.findById(raceId)
      .select('name unique')
      .lean<{ name?: string; unique?: boolean }>();
    if (race?.unique && (await PlayerModel.countDocuments({ raceId })) > 1) {
      await revert({
        raceId: prev?.raceId ?? null,
        raceChoice: prev?.raceChoice ?? null,
        race: prev?.race,
      });
      throw new UniqueConflictError(
        `${race.name ?? 'Esta raça'} é uma raça única e foi tomada por outra ficha ao mesmo tempo. A troca foi desfeita.`
      );
    }
  }
}

/**
 * Passa o corpo de uma criação pela mesma limpeza da edição (raça, classe,
 * talentos, marcos). Sem `classId` a ficha nasce com o texto `class` que veio;
 * limpar `classId` numa edição também deixa o texto como está, de propósito:
 * o texto é o que a ficha mostra.
 */
export async function prepareSheetLinksCreate(
  data: Record<string, unknown>,
  options: { isStaff?: boolean } = {}
): Promise<void> {
  if (
    'raceId' in data ||
    'raceChoice' in data ||
    'talents' in data ||
    'talentMilestones' in data ||
    'archetypeOrTalent' in data ||
    'archetype' in data ||
    'classId' in data
  ) {
    await prepareSheetLinksWrite(null, data, options);
  }
}
