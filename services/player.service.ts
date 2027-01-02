'use server';

import PlayerModel from '../db/players/players';
import IPlayer from '../db/players/player';
import type ICharacterClass from '../db/classes/class.d';
import { stripHiddenArchetype, stripKitLocks } from '../db/players/redact';
import { buildKitSheet } from '../lib/classRules/sheetView';
import { loadSheetDevotion } from './devotion.service';
import { resolveDivineSheet } from './divineTrait.service';
import {
  PLAYER_PUBLIC_FIELDS,
  type IPublicPlayer,
} from '../db/players/publicFields';
import type { AttributeKey } from '../lib/stats';
import { classAcRules } from '../lib/armorClassRules';
import { castingNumbers } from '../lib/creation';
import { ATTRIBUTE_LABELS, type IFeaturePick } from '../lib/levelUp';
import { derivePendingFeaturePicks } from '../lib/pendingPicks';
import type { IAuditActor } from '../db/sheetAudit/sheetAudit.d';
import { rawSheet, recordAudit } from './sheetAudit';
import { createEntityService } from './createEntityService';
import { findCrossEvolution } from './crossEvolution.service';
import { hideRefusal } from '../lib/crossEvolution';
import { cleanLocation } from '../lib/sheetLocation';
import { originBySlug } from '../lib/originCities';
import { normalizeStats } from '../lib/staffStats';
import { resolveSpellRefs } from './spellLink.service';
import { goneItemIds, prepareEquipmentWrite } from './sheetEquipment';
import { COMBAT_STORED_FIELDS, prepareCombatWrite } from './sheetCombat';
import {
  getCatalogPickAbilities,
  getFeaturePickAbilities,
  getChosenClassAbilities,
  getGrantedClassAbilities,
  getKitClassAbilities,
  mergeClassAbilities,
  stripClassAbilities,
} from './classFeatures.service';
import {
  applyClassCasting,
  getClassCasting,
  stripDerivedCasting,
} from './classSpells.service';
import {
  resolveArchetype,
  stripDerivedArchetype,
} from './classArchetypes.service';
import {
  assertSpellLimits,
  guardUniqueAfterWrite,
  prepareSheetLinksCreate,
  prepareSheetLinksWrite,
  resolveRaceLink,
  resolveTalents,
  type IStoredSheetLinks,
} from './playerSheetLinks.service';
import { applyKitConPools } from './kitConPools';
import { removeSummonsOfPlayer } from './playerSummon.service';

const service = createEntityService<IPlayer>(PlayerModel);

/**
 * A progressão (XP, nível selado, selos, características escolhidas e
 * novidades) só muda por services/levelUp.service.ts. Qualquer escrita genérica
 * que a traga é ignorada: o formulário do app e a ficha embutida devolvem a
 * ficha inteira, e sobrescreveriam a XP e os selos com o valor de quando
 * foram abertos.
 */
const PROGRESSION_FIELDS = [
  'experience',
  'level',
  'levelLocks',
  'featureChoices',
  'catalogPicks',
  'grantPicks',
  'featurePicks',
  'classPicks',
  'novelties',
  // A criação (estado, rolagens e revisão) só muda por services/creation.service.ts.
  'status',
  'creation',
  'review',
  // Origem e evolução: rolagem, resposta à oferta e edição da staff.
  'originCity',
  'crossEvolution',
] as const;

function stripProgression<T extends object>(data: T): T {
  const copy = { ...data } as Record<string, unknown>;
  for (const key of PROGRESSION_FIELDS) delete copy[key];
  return copy as T;
}

function cleanLocationWrite(data: object) {
  const body = data as Record<string, unknown>;
  if ('location' in body) body.location = cleanLocation(body.location);
}

/** The sheet changed after the editor loaded it: nothing was written (409). */
class SheetConflictError extends Error {
  constructor() {
    super(
      'Esta ficha foi alterada em outro lugar. Recarregue a página e edite de novo.'
    );
    this.name = 'SheetConflictError';
  }
}

/**
 * `service.update` with the loaded `updatedAt` as a condition of the write
 * itself, so a stale form never overwrites what changed meanwhile.
 */
async function writeBySlug(
  slug: string,
  data: Partial<IPlayer>,
  loadedAt: Date | null
) {
  if (!loadedAt) return service.update(slug, data);
  const doc = await PlayerModel.findOneAndUpdate(
    { slug, updatedAt: loadedAt },
    data,
    { returnDocument: 'after', runValidators: true }
  );
  if (doc) return { success: true, data: doc as unknown as IPlayer };
  if (await PlayerModel.exists({ slug })) throw new SheetConflictError();
  return { success: false };
}

// O que a escrita de raça e talentos precisa do documento antes da alteração.
const LINK_FIELDS =
  '_id slug class race raceId raceChoice classId level talents archetype featureChoices catalogPicks grantPicks featurePicks classPicks playerSpellcasting';

export async function createPlayer(incoming: IPlayer, actor?: IAuditActor) {
  // Ficha de jogador nasce pelo app já pronta; o estado de criação só nasce em
  // `createBlankSheet`.
  const data = stripProgression(incoming) as IPlayer;
  const body = data as unknown as Record<string, unknown>;
  cleanLocationWrite(body);
  await prepareSheetLinksCreate(body, { isStaff: actor?.isStaff });
  await prepareEquipmentWrite(null, body, { creating: true });
  prepareCombatWrite(null, body);
  const result = await service.create(data);
  const created = result.data as unknown as { _id?: unknown } | undefined;
  if (created?._id && (body.classId || body.raceId)) {
    await guardUniqueAfterWrite(String(created._id), null, body);
  }
  if (created?._id) {
    await recordAudit(
      created._id,
      null,
      () => rawSheet(created._id),
      actor ?? SYSTEM,
      'app-create',
      { force: true }
    );
  }
  return result;
}

export async function getAllPlayers() {
  return service.getAll();
}

export async function getPlayerBySlug(slug: string) {
  return service.getBySlug(slug);
}

// Id and name of each account's sheets, for the "Ver ficha" button on forum
// posts. Sheets still being filled in are private to their owner and left out.
export async function getSheetsByForumUsers(forumUserIds: number[]) {
  const sheets = await PlayerModel.find({
    ownerForumUserId: { $in: forumUserIds },
    status: { $nin: ['blank', 'draft'] },
  })
    .select('name ownerForumUserId')
    .lean<{ _id: unknown; name?: string; ownerForumUserId: number }[]>();

  const byOwner: Record<number, { id: string; name: string }[]> = {};
  for (const sheet of sheets) {
    (byOwner[sheet.ownerForumUserId] ??= []).push({
      id: String(sheet._id),
      name: sheet.name ?? '',
    });
  }
  return byOwner;
}

// Public projection (whitelist): this feeds the unauthenticated embed.
// 24 hex chars only: `isValidObjectId` also accepts any 12-character string.
export async function getPlayerById(id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const player = await PlayerModel.findById(id)
    .select(PLAYER_PUBLIC_FIELDS.join(' '))
    .lean<IPublicPlayer>();
  return hideRefusal(await resolveLinks(player));
}

/**
 * Desliga o vínculo com o códice quando o texto da classe é editado à mão.
 *
 * A ficha embutida grava `class` como texto livre. Se o texto deixar de bater
 * com a classe ligada, o vínculo passa a mentir — e um vínculo que mente é
 * pior que vínculo nenhum, porque nada na tela denuncia. Editar o texto
 * desfaz a ligação; reatar é escolher a classe de novo no formulário.
 */
async function unlinkClassIfRenamed(
  id: string,
  updateData: Record<string, unknown>
) {
  if (typeof updateData.class !== 'string') return;

  const current = await PlayerModel.findById(id).select('classId').lean<{
    classId?: unknown;
  }>();
  if (!current?.classId) return;

  const { default: CharacterClassModel } =
    await import('../db/classes/classes');
  const linked = await CharacterClassModel.findById(current.classId)
    .select('name')
    .lean<{ name?: string }>();

  if (linked?.name !== updateData.class) {
    updateData.classId = null;
  }
}

/** As listas de escolha da classe, só para quem tem escolhas gravadas. */
async function loadCatalogs(classId: unknown) {
  const id = String(classId ?? '');
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const { default: CharacterClassModel } =
    await import('../db/classes/classes');
  const klass = await CharacterClassModel.findById(id)
    .select('catalogs.slug catalogs.name catalogs.items')
    .lean<Pick<ICharacterClass, 'catalogs'>>();
  return klass?.catalogs ?? null;
}

/** Tudo o que os resolvedores de leitura pedem da classe, num documento só. */
async function loadClass(classId: unknown) {
  const id = String(classId ?? '');
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const { default: CharacterClassModel } =
    await import('../db/classes/classes');
  return CharacterClassModel.findById(id)
    .select(
      'slug name talents levels features archetypes talentLevels spellcastingAbility edition kit'
    )
    .lean<
      Pick<
        ICharacterClass,
        | 'slug'
        | 'name'
        | 'talents'
        | 'levels'
        | 'features'
        | 'archetypes'
        | 'talentLevels'
        | 'spellcastingAbility'
        | 'edition'
        | 'kit'
      >
    >();
}

/**
 * A CD das magias e o ataque mágico de uma ficha ligada a uma classe com
 * atributo de conjuração: 8 + proficiência + modificador, e proficiência +
 * modificador. Substitui o que foi digitado à mão.
 *
 * Decisão da mesa: as CDs que alguns textos de magia trazem ficam SUPERADAS
 * pela CD da classe, a ser revisto quando as magias forem revistas.
 */
function withClassDC(
  casting: IPublicPlayer['playerSpellcasting'],
  ability: AttributeKey | undefined,
  player: IPublicPlayer
): IPublicPlayer['playerSpellcasting'] {
  if (!casting || !ability) return casting;
  const total =
    player.playerStats?.[ability]?.total ??
    (Number(player.stats?.[ability]) || undefined);
  if (typeof total !== 'number') return casting;
  const nums = castingNumbers(total, Number(player.proficiencyBonus) || 2);
  return {
    ...casting,
    ability: ATTRIBUTE_LABELS[ability][1],
    saveDC: nums.saveDC,
    attackBonus: nums.attackBonus,
  };
}

/**
 * Resolve os dois vínculos da ficha — as magias do grimório e as
 * características da classe — aqui, no serviço, e não em cada página: assim a
 * ficha embutida, a rota de escrita e o app enxergam todos a mesma ficha, sem
 * nenhum deles precisar saber que existe um códice do outro lado.
 */
async function resolveLinks<T extends IPublicPlayer | null>(
  player: T
): Promise<T> {
  if (!player) return player;

  // A classe é lida uma vez por leitura e passada a cada resolvedor: eram
  // quatro buscas do mesmo documento a cada visita ao embed.
  const stored = await loadClass(player.classId);
  // A class with an Order gets its options, and the texts of what is held.
  const devotion =
    stored?.edition === 2 && stored.kit
      ? await loadSheetDevotion(stored.kit, player)
      : null;
  const klass = devotion ? { ...stored!, kit: devotion.kit } : stored;
  // Class 2.0: everything comes from the `kit`; the legacy tables of the
  // document, if any, are ignored.
  const isKit = klass?.edition === 2;

  const granted = await getGrantedClassAbilities(
    player.classId,
    player.level,
    klass
  );

  // O arquétipo é a parte da classe que é escolha. O que a ficha guarda é a
  // escolha; o teto dela e as descrições vêm da classe, aqui.
  const archetype = await resolveArchetype(
    player.classId,
    player.level,
    player.archetype,
    klass,
    player.archetypeOrTalent
  );
  // As escolhidas entre opções (subida de nível) entram junto das garantidas.
  const chosen = getChosenClassAbilities(
    (player as { featureChoices?: unknown }).featureChoices,
    isKit ? null : klass
  );
  // As escolhas das listas da classe (Técnicas de Investida…): a lista só é
  // lida quando a ficha tem alguma.
  const picks = (player as { catalogPicks?: unknown }).catalogPicks;
  const catalogs =
    !isKit && Array.isArray(picks) && picks.length > 0 && player.classId
      ? await loadCatalogs(player.classId)
      : null;
  const fromClass = [
    ...granted,
    ...chosen,
    ...getCatalogPickAbilities(picks, catalogs),
    ...getFeaturePickAbilities(
      (player as { featurePicks?: unknown }).featurePicks,
      isKit ? null : klass
    ),
    ...(isKit ? getKitClassAbilities(player, klass) : []),
    ...archetype.abilities,
  ];

  // A raça e os talentos seguem o mesmo contrato: a ficha guarda a escolha, e a
  // leitura resolve o que ela significa.
  const raceLink = await resolveRaceLink(player);
  const talentLink = await resolveTalents(player, klass, raceLink.book);
  // The cross-race evolution does not depend on the race link.
  const evolution = await findCrossEvolution(player.crossEvolution?.slug);
  const fromEvolution = (evolution?.traits ?? []).map((trait) => ({
    ...trait,
    source: 'evolution' as const,
    origin: evolution?.name,
  }));
  const originName = originBySlug(player.originCity?.slug)?.name;
  const fromCodex = [...fromClass, ...raceLink.abilities, ...fromEvolution];

  // Com classe ligada, os círculos e os limites vêm da tabela dela; sem ela, a
  // ficha continua sendo o que alguém digitou. Nos dois casos as magias ligadas
  // ao grimório são materializadas por último, já dentro dos círculos certos.
  const casting = await getClassCasting(player.classId, player.level, klass);
  const spellcasting = withClassDC(
    casting
      ? applyClassCasting(player.playerSpellcasting, casting)
      : player.playerSpellcasting,
    isKit ? undefined : klass?.spellcastingAbility,
    player
  );

  const itemsGone = await goneItemIds(player.equipment);
  // As regras de CA da classe saem da classe ligada: no topo, nunca em `combat`,
  // que o cliente reenvia inteiro.
  const acRules = classAcRules(
    isKit ? undefined : klass?.slug,
    player.archetype?.slug,
    Number(player.level) || 1
  );

  // Características com escolha já ganhas e sem resposta. Em criação quem
  // responde é o assistente (nível 1), então só a ficha aprovada ou antiga.
  const pendingFeaturePicks =
    !isKit && (!player.status || player.status === 'approved')
      ? derivePendingFeaturePicks(
          {
            level: Math.max(1, Math.floor(Number(player.level) || 1)),
            featurePicks: (player as { featurePicks?: IFeaturePick[] })
              .featurePicks,
          },
          klass
        )
      : [];

  // Read before the raw picks are dropped below.
  const classSheet = isKit
    ? buildKitSheet(player, klass, raceLink.lineage?.slug, devotion?.data)
    : undefined;

  const divine = await resolveDivineSheet(player);

  const resolved = {
    ...player,
    ...(divine ? { divine } : {}),
    ...(classSheet ? { classSheet } : {}),
    ...(pendingFeaturePicks.length > 0 ? { pendingFeaturePicks } : {}),
    ...(acRules.length > 0 ? { acRules } : {}),
    ...(itemsGone.length > 0 ? { itemsGone } : {}),
    ...(player.originCity
      ? { originCity: { ...player.originCity, name: originName } }
      : {}),
    ...(evolution
      ? {
          evolution: {
            slug: evolution.slug,
            name: evolution.name,
            plural: evolution.plural,
            image: evolution.image,
            unarmedDice: evolution.unarmedDice,
          },
        }
      : {}),
    ...(spellcasting
      ? { playerSpellcasting: await resolveSpellRefs(spellcasting) }
      : {}),
    ...(archetype.archetype ? { archetype: archetype.archetype } : {}),
    ...(fromCodex.length > 0
      ? { abilities: mergeClassAbilities(player.abilities, fromCodex) }
      : {}),
    // O texto livre acompanha a raça do códice: renomeá-la lá corrige aqui.
    ...(raceLink.lineage
      ? { lineage: raceLink.lineage, race: raceLink.lineage.label }
      : {}),
    ...(talentLink.talents ? { talents: talentLink.talents } : {}),
    ...(talentLink.talentSlots ? { talentSlots: talentLink.talentSlots } : {}),
    // Derivados: não são `talents`, não entram em PLAYER_PUBLIC_FIELDS nem em
    // PLAYER_WRITABLE_FIELDS e nunca vão para o banco.
    ...(talentLink.grantedTalents
      ? { grantedTalents: talentLink.grantedTalents }
      : {}),
    ...(talentLink.pendingGrants
      ? { pendingGrants: talentLink.pendingGrants }
      : {}),
  };
  // The raw 2.0 picks only feed the abilities above: they hold ids and free
  // text of pieces that may be unpublished or reserved.
  delete resolved.classPicks;
  delete (resolved as { reserveHeld?: unknown }).reserveHeld;
  if (resolved.levelLocks) {
    resolved.levelLocks = stripKitLocks(resolved.levelLocks);
  }
  if (isKit && !archetype.archetype) {
    // A stored choice that does not resolve is a hidden one; without a choice,
    // a reserve was given by hand and stays.
    if (player.archetype?.slug) stripHiddenArchetype(resolved);
    else delete resolved.archetype;
  }
  return resolved;
}

/**
 * Monta o que será gravado em `playerSpellcasting`.
 *
 * Numa ficha ligada à classe, a tela não é dona dos círculos: ela escolhe as
 * preparadas (`spellRefs`) e marca os espaços gastos. Os círculos gravados
 * continuam sendo os do documento — é o que impede o save de apagar as magias
 * embutidas de uma ficha importada, que a tela nem chega a mostrar porque os
 * círculos exibidos vieram da tabela da classe.
 */
function mergeSpellcastingForWrite(
  stored: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>
): Record<string, unknown> {
  const storedLevels = Array.isArray(stored?.spellLevels)
    ? (stored.spellLevels as Record<string, unknown>[])
    : [];
  const incomingLevels = Array.isArray(incoming.spellLevels)
    ? (incoming.spellLevels as Record<string, unknown>[])
    : [];

  const usedOf = (level: unknown) =>
    incomingLevels.find((l) => l?.level === level)?.slotsUsed;

  // `cantripsKnown` e `spellsKnown` também saem da tabela da classe numa ficha
  // ligada; gravá-los deixaria um número que a próxima leitura contradiz.
  const { cantripsKnown, spellsKnown, ...rest } = incoming;
  void cantripsKnown;
  void spellsKnown;

  return {
    ...rest,
    spellLevels: storedLevels.map((level) => {
      const used = usedOf(level?.level);
      return used === undefined ? level : { ...level, slotsUsed: used };
    }),
  };
}

const SYSTEM: IAuditActor = { username: 'sistema' };

/** Edição do app, por slug: audita o que mudou (quem, antes → depois). */
export async function updatePlayer(
  slug: string,
  incoming: Partial<IPlayer>,
  actor?: IAuditActor
) {
  const found = await PlayerModel.findOne({ slug })
    .select('_id')
    .lean<{ _id: unknown }>();
  const before = found ? await rawSheet(found._id) : null;
  const result = await updatePlayerWrite(
    slug,
    incoming,
    actor?.isStaff,
    before
  );
  if (found && result.success) {
    await recordAudit(
      found._id,
      before,
      () => rawSheet(found._id),
      actor ?? SYSTEM,
      'app-edit'
    );
  }
  return result;
}

async function updatePlayerWrite(
  slug: string,
  incoming: Partial<IPlayer>,
  isStaff = false,
  stored: Record<string, unknown> | null = null
) {
  const updateData = stripProgression(incoming);
  // Only `applyKitConPools` writes it, never the form.
  delete updateData.reserveHeld;
  // `updatedAt` is the version the form loaded: a condition, never a value.
  const sent = (updateData as { updatedAt?: unknown }).updatedAt;
  delete (updateData as { updatedAt?: unknown }).updatedAt;
  const loadedAt = sent ? new Date(String(sent)) : null;
  if (loadedAt && Number.isNaN(loadedAt.getTime())) {
    throw new SheetConflictError();
  }
  // Equipment holds the gil: without the loaded version, a stale form would
  // undo a purchase.
  if (!loadedAt && 'equipment' in updateData && stored?.updatedAt) {
    throw new SheetConflictError();
  }
  cleanLocationWrite(updateData);
  // The app editor is a staff edit too: what it changes lifts the creation cut.
  if (isStaff) {
    normalizeStats(updateData as unknown as Record<string, unknown>, stored);
    if (stored) {
      await applyKitConPools(
        stored,
        updateData as unknown as Record<string, unknown>
      );
    }
  }
  // O editor do app lê a ficha crua e não vê as características da classe, mas
  // a limpeza vale pelos dois caminhos de escrita: uma entrada de classe que
  // chegasse aqui seria gravada como cópia manual.
  if ('abilities' in updateData) {
    updateData.abilities = stripClassAbilities(updateData.abilities) ?? [];
  }
  if ('playerSpellcasting' in updateData) {
    updateData.playerSpellcasting = stripDerivedCasting(
      updateData.playerSpellcasting
    ) as IPlayer['playerSpellcasting'];
  }
  if ('archetype' in updateData) {
    updateData.archetype = stripDerivedArchetype(
      updateData.archetype
    ) as IPlayer['archetype'];
  }

  if ('combat' in updateData || 'proficiencies' in updateData) {
    const stored = await PlayerModel.findOne({ slug })
      .select(COMBAT_STORED_FIELDS)
      .lean();
    prepareCombatWrite(stored, updateData as Record<string, unknown>);
  }

  if ('equipment' in updateData) {
    const stored = await PlayerModel.findOne({ slug })
      .select('equipment')
      .lean<{ equipment?: unknown }>();
    await prepareEquipmentWrite(
      stored?.equipment,
      updateData as Record<string, unknown>
    );
  }

  if (
    'raceId' in updateData ||
    'raceChoice' in updateData ||
    'talents' in updateData ||
    'talentMilestones' in updateData ||
    'archetypeOrTalent' in updateData ||
    'archetype' in updateData ||
    'classId' in updateData ||
    'playerSpellcasting' in updateData ||
    typeof updateData.race === 'string'
  ) {
    const stored = await PlayerModel.findOne({ slug })
      .select(LINK_FIELDS)
      .lean<IStoredSheetLinks>();
    await prepareSheetLinksWrite(
      stored,
      updateData as Record<string, unknown>,
      {
        isStaff,
      }
    );
    const casting = updateData.playerSpellcasting as
      | { spellRefs?: unknown }
      | undefined;
    if (casting && 'spellRefs' in casting) {
      await assertSpellLimits({
        classId: 'classId' in updateData ? updateData.classId : stored?.classId,
        level: 'level' in updateData ? updateData.level : stored?.level,
        nextRefs: casting.spellRefs,
        storedRefs: stored?.playerSpellcasting?.spellRefs,
      });
    }
    const result = await writeBySlug(slug, updateData, loadedAt);
    const saved = result.data as unknown as { _id?: unknown } | undefined;
    if (saved?._id && (updateData.classId || updateData.raceId)) {
      await guardUniqueAfterWrite(String(saved._id), stored, updateData);
    }
    return result;
  }
  return writeBySlug(slug, updateData, loadedAt);
}

// A ficha embutida no fórum só conhece o `_id` (é o que a tag [ficha] carrega),
// enquanto `updatePlayer` é chaveado por slug. Mesma guarda de 24 hex de
// getPlayerById, e `$set` explícito: um update doc sem `$set` substituiria o
// subdocumento inteiro, então gravar `combat.ac` apagaria `combat.hp`.
/**
 * `options` serve a aprovação com ajustes: o filtro extra (o estado de origem),
 * o que gravar junto (o novo `status`) e o que acrescentar ao histórico de
 * revisão, tudo NA MESMA escrita dos campos. Sem match (o estado mudou), devolve
 * `null`.
 */
export interface IUpdateByIdOptions {
  where?: Record<string, unknown>;
  set?: Record<string, unknown>;
  /** Campos a remover, na mesma escrita. */
  unset?: Record<string, unknown>;
  push?: Record<string, unknown>;
  /** Poder de staff nesta escrita: libera talento travado por pré-requisito. */
  isStaff?: boolean;
  /** O que desfazer, além dos vínculos, se a guarda da raça/classe única perder. */
  revert?: { set?: Record<string, unknown>; pull?: Record<string, unknown> };
}

export async function updatePlayerById(
  id: string,
  incoming: Record<string, unknown>,
  options: IUpdateByIdOptions = {}
) {
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const updateData = stripProgression(incoming);
  cleanLocationWrite(updateData);
  // Escolher a classe grava `classId` e `class` juntos; o texto bate por
  // construção e não há vínculo a desligar.
  if (!('classId' in updateData)) await unlinkClassIfRenamed(id, updateData);

  // A leitura funde as características da classe na lista; o editor devolve a
  // lista inteira. Sem tirá-las aqui, o vínculo viraria cópia embutida.
  if ('abilities' in updateData) {
    updateData.abilities = stripClassAbilities(updateData.abilities) ?? [];
  }

  // Só a escolha é gravada; o nome do arquétipo e o número de vagas saem da
  // tabela da classe a cada leitura.
  if ('archetype' in updateData) {
    updateData.archetype = stripDerivedArchetype(updateData.archetype);
  }

  if ('combat' in updateData || 'proficiencies' in updateData) {
    const stored = await PlayerModel.findById(id)
      .select(COMBAT_STORED_FIELDS)
      .lean();
    prepareCombatWrite(stored, updateData);
  }

  if ('equipment' in updateData) {
    const stored = await PlayerModel.findById(id)
      .select('equipment')
      .lean<{ equipment?: unknown }>();
    await prepareEquipmentWrite(stored?.equipment, updateData);
  }

  let prevLinks: IStoredSheetLinks | null = null;
  if (
    'raceId' in updateData ||
    'raceChoice' in updateData ||
    'talents' in updateData ||
    'talentMilestones' in updateData ||
    'archetypeOrTalent' in updateData ||
    'archetype' in updateData ||
    'classId' in updateData ||
    typeof updateData.race === 'string'
  ) {
    prevLinks = await PlayerModel.findById(id)
      .select(LINK_FIELDS)
      .lean<IStoredSheetLinks>();
    await prepareSheetLinksWrite(prevLinks, updateData, {
      isStaff: options.isStaff,
    });
  }

  if ('playerSpellcasting' in updateData) {
    const stored = await PlayerModel.findById(id)
      .select('classId level playerSpellcasting')
      .lean<{
        classId?: unknown;
        level?: unknown;
        playerSpellcasting?: Record<string, unknown>;
      }>();

    const clean = stripDerivedCasting(updateData.playerSpellcasting);
    if (clean && 'spellRefs' in clean) {
      await assertSpellLimits({
        classId: 'classId' in updateData ? updateData.classId : stored?.classId,
        level: 'level' in updateData ? updateData.level : stored?.level,
        nextRefs: clean.spellRefs,
        storedRefs: stored?.playerSpellcasting?.spellRefs,
      });
    }
    // `classId` pode ter acabado de ser desligado acima; o que vale é o estado
    // final, porque é ele que diz de quem são os círculos.
    // Class 2.0 has no casting table: its circles and hand-written spells
    // are the sheet's own.
    const linked =
      updateData.classId === null || !stored?.classId
        ? false
        : (await loadClass(updateData.classId ?? stored.classId))?.edition !==
          2;

    updateData.playerSpellcasting =
      clean && linked
        ? mergeSpellcastingForWrite(stored?.playerSpellcasting, clean)
        : clean;
  }

  const $set = { ...updateData, ...(options.set ?? {}) };
  const player = await PlayerModel.findOneAndUpdate(
    { _id: id, ...(options.where ?? {}) },
    {
      ...(Object.keys($set).length ? { $set } : {}),
      ...(Object.keys(options.unset ?? {}).length
        ? { $unset: options.unset }
        : {}),
      ...(options.push ? { $push: options.push } : {}),
    },
    { returnDocument: 'after', runValidators: true }
  )
    .select(PLAYER_PUBLIC_FIELDS.join(' '))
    .lean<IPublicPlayer>();
  if (player && (updateData.classId || updateData.raceId)) {
    await guardUniqueAfterWrite(id, prevLinks, updateData, options.revert);
  }
  return hideRefusal(await resolveLinks(player));
}

/** Exclusão: a ficha inteira fica guardada na auditoria antes de sumir. */
export async function deletePlayer(slug: string, actor?: IAuditActor) {
  const found = await PlayerModel.findOne({ slug })
    .select('_id')
    .lean<{ _id: unknown }>();
  const snapshot = found ? await rawSheet(found._id) : null;
  const result = await service.remove(slug);
  if (found && result.success) {
    // The sheet is already gone: a failure here must not say it is not.
    try {
      await removeSummonsOfPlayer(found._id);
    } catch (error) {
      console.error('Falha ao apagar os vínculos de invocação', error);
    }
  }
  if (found && snapshot && result.success) {
    const isDraft = ['blank', 'draft'].includes(String(snapshot.status ?? ''));
    await recordAudit(
      found._id,
      snapshot,
      null,
      actor ?? SYSTEM,
      'app-delete',
      {
        snapshot: JSON.parse(JSON.stringify(snapshot)),
        force: true,
        // Rascunho: só o fato, os valores ficam no snapshot privado.
        factOnly: isDraft,
        reason: isDraft
          ? 'Ficha excluída'
          : `Ficha excluída: ${String(snapshot.name ?? snapshot.slug ?? '')}`,
      }
    );
  }
  return result;
}
