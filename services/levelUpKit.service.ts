import { randomInt, randomUUID } from 'node:crypto';
import PlayerModel from '../db/players/players';
import CharacterClassModel from '../db/classes/classes';
import RaceModel from '../db/races/races';
import HpRollModel from '../db/playerProgress/hpRolls';
import EnergyRollModel from '../db/playerProgress/energyRolls';
import ManaRollModel from '../db/playerProgress/manaRolls';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassKit } from '../db/classes/classKit.d';
import type { IClassPicks } from '../db/players/player.d';
import {
  archetypeEligibility,
  dueChoices,
  staffChoices,
  fixedHpGain,
  isTechnique,
  manaRuleOf,
  hpDieOf,
  openSlots,
  pickChoice,
  pickTechnique,
  sheetPendings,
  slotLevels,
  techniqueCatalog,
  type IClassSheet,
} from '../lib/classRules';
import { raceSizeOf } from '../lib/classRules/size';
import { readerView } from '../lib/classRules/readerView';
import { isTechniquePick } from '../lib/classRules/shape';
import type { IClassViewPower } from '../lib/classView/types';
import { isPublicClass } from '../lib/classView/visibility';
import {
  KitRuleError,
  WEAPON_FAMILY_SET,
  applyPicks,
  attrModOf,
  conModOf,
  freeGoneSlots,
  gainsAt,
  hasOpenLevel,
  kitSheetOf,
  kitStateOf,
  openSealedLevel,
  picksOf,
  poolDie,
  poolDieAt,
  rebalancePools,
  sealKitLevel,
  shiftEnergyMax,
  shiftHpMax,
  shiftManaMax,
  staffTechnique,
  takeLateArchetype,
  theoreticalMana,
  undoKitLock,
  withWeaponFamilies,
  withoutGone,
  type IKitRace,
  type IKitRoll,
  type IKitSealContext,
  type IKitState,
  type IVisibleIds,
  type TPool,
} from '../lib/levelUpKit';
import { carryFaith, type IFaithSource } from '../lib/classRules/faith';
import { opensAt } from '../lib/classRules/casting';
import { classEnergyAttribute, energyAttributeAt } from '../lib/classRules/hp';
import {
  raceLacksChi,
  withoutChiDie,
  type IRaceEnergySource,
} from '../lib/classRules/raceEnergy';
import {
  ATTRIBUTE_KEYS,
  rollDie,
  type IKitArchetypeOption,
  type IKitLevelPlan,
  type IKitPicksView,
  type IKitPlanChoice,
  type IKitPlanPool,
  type IKitTechniqueState,
  type ILevelLock,
  type INovelty,
  type IPlanTalent,
} from '../lib/levelUp';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
} from '../lib/talentLock';
import { earnedLevel, xpToNext, MAX_LEVEL } from '../lib/xp';
import { withDevotion } from './devotion.service';
import { loadWeaponFamilies } from './kitCreation.service';
import { lostSpells } from './kitSpells.service';
import { getTalentOptions } from './talent.service';
import { deriveGrantsFor } from './playerSheetLinks.service';
import { rawSheet, recordAudit } from './sheetAudit';
import {
  LevelUpError,
  auditActor,
  loadClass,
  loadPlayer,
  withEvent,
  type IActor,
} from './levelUp.service';

/**
 * Level-up and picks of a class 2.0 (`edition === 2`). The rules are in
 * `lib/levelUpKit.ts` and `lib/classRules`; here only what reads and writes.
 * `levelUp.service.ts` sends a class 2.0 here after its own permission checks.
 */

type Doc = Record<string, unknown>;
type TTechnique = Parameters<typeof staffTechnique>[1];
type PlayerDoc = Awaited<ReturnType<typeof loadPlayer>>;
type ClassDoc = ICharacterClass & Doc;

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Rule refusals become 400; anything else goes on. */
function judged<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof KitRuleError) throw new LevelUpError(error.message);
    throw error;
  }
}

// ── Load ─────────────────────────────────────────────────

interface IKitContext {
  klass: ClassDoc;
  kit: IClassKit;
  race: IKitRace;
  visible: IVisibleIds;
  powers: IClassViewPower[];
  view: ReturnType<typeof readerView>;
}

async function contextOf(
  player: PlayerDoc,
  klass: ClassDoc,
  actor: Pick<IActor, 'isStaff'>
): Promise<IKitContext> {
  if (!klass.kit) throw new LevelUpError('A classe não tem conteúdo.', 409);
  // An unfinished class is the staff's alone: nothing of it may leak.
  if (!actor.isStaff && !isPublicClass(klass)) {
    throw new LevelUpError(
      'Esta classe está em reformulação e ainda não sobe de nível.',
      409
    );
  }
  const needsFamilies = klass.kit.choiceSets.some(
    (s) => s.id === WEAPON_FAMILY_SET
  );
  const raceId = String(player.raceId ?? '');
  const [families, devoted, race] = await Promise.all([
    needsFamilies ? loadWeaponFamilies() : null,
    withDevotion(klass.kit),
    OBJECT_ID.test(raceId)
      ? RaceModel.findById(raceId)
          .select('slug size traits subraces')
          .lean<IRaceEnergySource & { slug?: string }>()
      : null,
  ]);
  const full = families ? withWeaponFamilies(devoted, families) : devoted;
  const choice = player.raceChoice as IKitRace['choice'];
  const noChi = raceLacksChi(race, choice?.subrace);
  const size = raceSizeOf(race, choice);
  const kit = noChi ? withoutChiDie(full) : full;
  const view = readerView(kit);
  const powers = [
    ...view.abilities,
    ...view.techniques,
    ...view.archetypes.flatMap((a) => [...a.abilities, ...a.techniques]),
  ];
  return {
    klass,
    kit,
    race: {
      slug: race?.slug,
      choice,
      ...(noChi ? { noChi } : {}),
      ...(size ? { size } : {}),
    },
    view,
    powers: [...new Map(powers.map((p) => [p.id, p])).values()],
    visible: {
      powers: new Set(powers.map((p) => p.id)),
      archetypes: new Set(view.archetypes.map((a) => a.id)),
    },
  };
}

const poolOf = (p: PlayerDoc) => Number(p.experience?.current) || 0;

/** The sheet as read: any write in between makes the update miss (409). */
const guardOf = (player: PlayerDoc) => ({
  _id: player._id,
  ...(player.level !== undefined ? { level: player.level } : {}),
  ...(player.updatedAt ? { updatedAt: player.updatedAt } : {}),
});

function fieldsOf(state: IKitState, extra: Doc): Doc {
  return {
    level: state.level,
    ...(state.proficiencyBonus !== undefined
      ? { proficiencyBonus: state.proficiencyBonus }
      : {}),
    ...(state.hp !== undefined ? { 'combat.hp.value': state.hp } : {}),
    ...(state.chi ? { chi: state.chi } : {}),
    ...(state.mana ? { mana: state.mana } : {}),
    ...(Object.keys(state.stats).length ? { playerStats: state.stats } : {}),
    talents: state.talents,
    archetype: state.archetypeSlug ? { slug: state.archetypeSlug } : null,
    classPicks: state.picks,
    ...(state.skills.length ? { 'proficiencies.skills': state.skills } : {}),
    levelLocks: state.locks,
    ...extra,
  };
}

/**
 * `fieldsOf` only writes a reserve that exists: this clears a lost one and
 * stores what the reserves hold out of sight.
 */
const reserveMemory = (player: PlayerDoc, state: IKitState): Doc => ({
  ...(player.mana && !state.mana ? { mana: null } : {}),
  ...(state.held || player.reserveHeld
    ? { reserveHeld: state.held ?? null }
    : {}),
});

/** A change of the maximum Faith goes with the points held, in one write. */
const write = (kit: IClassKit, player: PlayerDoc, fields: Doc) => () => {
  const before = player as unknown as IFaithSource;
  const after = { ...player, ...fields };
  const stored = kitStateOf(player).held?.faith;
  const { faith, held } = carryFaith(
    kit,
    before,
    after as unknown as IFaithSource,
    stored,
    hasOpenLevel(kitStateOf(after))
  );
  const set: Doc = { ...fields, ...(faith ? { faith } : {}) };
  if (faith && (held !== undefined || stored !== undefined)) {
    const reserve = {
      ...((('reserveHeld' in fields ? fields : player).reserveHeld ??
        {}) as Doc),
    };
    delete reserve.faith;
    if (held !== undefined) reserve.faith = held;
    set.reserveHeld = Object.keys(reserve).length ? reserve : null;
  }
  return PlayerModel.findOneAndUpdate(
    guardOf(player),
    { $set: set },
    { returnDocument: 'after' }
  ).lean<PlayerDoc>();
};

const noveltiesWith = (
  player: PlayerDoc,
  added: Omit<INovelty, 'at'>[]
): INovelty[] => {
  const at = new Date().toISOString();
  return [
    ...asArray<INovelty>(player.novelties).filter(
      (n) => !added.some((x) => x.key === n.key)
    ),
    ...added.map((n) => ({ ...n, at })),
  ];
};

// ── Rolls ────────────────────────────────────────────────

const POOLS: Record<TPool, { model: typeof HpRollModel; label: string }> = {
  hp: { model: HpRollModel, label: 'vida' },
  energy: { model: EnergyRollModel, label: 'Chi' },
  mana: { model: ManaRollModel, label: 'Mana' },
};

interface IStoredRoll {
  rollId: string;
  result: number;
  die: number;
  at: Date;
  byUsername: string;
}

const rollView = (r: IStoredRoll) => ({
  rollId: r.rollId,
  result: r.result,
  die: r.die,
  at: new Date(r.at).toISOString(),
  byUsername: r.byUsername,
});

const storedRoll = (player: PlayerDoc, pool: TPool, level: number) =>
  POOLS[pool].model
    .findOne({ playerId: player._id, level })
    .lean<IStoredRoll>();

async function storedRolls(
  player: PlayerDoc,
  kit: IClassKit,
  level: number
): Promise<Partial<Record<TPool, IKitRoll>>> {
  const out: Partial<Record<TPool, IKitRoll>> = {};
  const hasMana =
    !!manaRuleOf(kit, null) ||
    kit.archetypes.some((a) => manaRuleOf(kit, a.id));
  for (const pool of ['hp', 'energy', 'mana'] as const) {
    if (pool === 'mana' ? !hasMana : !poolDie(kit, pool)) continue;
    const roll = await storedRoll(player, pool, level);
    if (roll) out[pool] = rollView(roll);
  }
  return out;
}

/**
 * The archetype a Chi or Mana roll may count on when the sheet has none: the one in the
 * draft, only if it could be taken at `level`. The staff take any of the class.
 */
function draftArchetype(
  ctx: IKitContext,
  state: IKitState,
  level: number,
  archetypeId: string,
  actor: IActor
) {
  const { kit, visible } = ctx;
  const refuse = () =>
    new LevelUpError('Este arquétipo não pode ser escolhido neste nível.', 409);
  const archetype = kit.archetypes.find((a) => a.id === archetypeId);
  if (
    !archetype ||
    kit.archetypeLevel === undefined ||
    level < kit.archetypeLevel
  ) {
    throw refuse();
  }
  if (actor.isStaff) return archetype.id;
  const sheet = kitSheetOf(kit, state, ctx.race, level);
  if (
    !visible.archetypes.has(archetype.id) ||
    !archetypeEligibility(kit, sheet, archetype).eligible
  ) {
    throw refuse();
  }
  return archetype.id;
}

/**
 * One server roll per sheet, level and pool: asking again returns the stored
 * one. The caller checked the permission. `sealed` names a sealed level the
 * staff is editing; without it the die is the next level's. `archetypeId` is
 * the archetype of the draft, which may change the Chi die or give a Mana one.
 */
export async function rollKitPool(
  player: PlayerDoc,
  klass: ClassDoc,
  pool: TPool,
  actor: IActor,
  sealed?: number,
  archetypeId?: string
) {
  const state = kitStateOf(player);
  const level = sealed ?? state.level + 1;
  if (sealed !== undefined) {
    if (!actor.isStaff) throw new LevelUpError('Não autorizado', 403);
    sealedLock(state, sealed);
  } else if (earnedLevel(state.level, poolOf(player)) < level) {
    throw new LevelUpError('Ainda não há nível para subir.', 409);
  }
  // A result is only shown after the sheet is touched: a seal that did not see
  // the roll then misses its guard. If the level was sealed first, refuse.
  const touch = async () => {
    const { matchedCount } = await PlayerModel.updateOne(
      { _id: player._id, level: player.level ?? null },
      { $set: { updatedAt: new Date() } }
    );
    return matchedCount > 0;
  };
  const changed = () =>
    new LevelUpError('A ficha mudou. Recarregue e tente de novo.', 409);
  const stored = async (roll: IStoredRoll) => {
    if (!(await touch())) throw changed();
    return { ...rollView(roll), alreadyRolled: true };
  };

  // A stored roll comes back whatever the draft says now.
  const existing = await storedRoll(player, pool, level);
  if (existing) return stored(existing);

  const { model, label } = POOLS[pool];
  const ctx = await contextOf(player, klass, actor);
  // The draft archetype changes the HP die only in a class where one does.
  const counts = pool !== 'hp' || ctx.kit.archetypes.some((a) => !!a.hitDie);
  // A staff edit of a sealed level may be swapping the Mana or HP die.
  const swapping =
    pool !== 'energy' && counts && sealed !== undefined && !!archetypeId;
  const slug =
    (swapping ? null : state.archetypeSlug) ??
    (counts && archetypeId
      ? draftArchetype(ctx, state, level, archetypeId, actor)
      : null);
  const die = poolDieAt(ctx.kit, pool, level, slug);
  if (!die)
    throw new LevelUpError(`Esta classe não tem dado de ${label}.`, 409);

  // The unique (sheet, level) index must exist before the first roll.
  await model.init();
  try {
    const created = await model.create({
      rollId: `rol-${randomUUID().slice(0, 8)}`,
      playerId: player._id,
      level,
      die,
      result: rollDie(die, () => randomInt(0, 1_000_000) / 1_000_000),
      byUsername: actor.username,
      byForumUserId: actor.forumUserId,
      at: new Date(),
    });
    if (!(await touch())) {
      // Never shown, so it must not bind the level if it is reopened.
      await model.deleteOne({ rollId: created.rollId });
      throw changed();
    }
    return { ...rollView(created), alreadyRolled: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const winner = await storedRoll(player, pool, level);
      if (winner) return stored(winner);
    }
    throw error;
  }
}

// ── What may be picked ───────────────────────────────────

/** General talents for the universal slot of a level, locked ones included. */
async function talentOptionsFor(
  player: PlayerDoc,
  kit: IClassKit,
  state: IKitState,
  level: number
): Promise<IPlanTalent[]> {
  const options = await getTalentOptions();
  const { granted } = await deriveGrantsFor(
    {
      level,
      talents: state.talents,
      raceId: player.raceId,
      raceChoice: player.raceChoice,
    },
    null
  );
  const known = buildKnownTalentNames(options.map((o) => o.name));
  const owned = ownedTalentNames(state.talents, granted);
  const held = new Set(state.talents.map((t) => t.key));
  return options.map((o) => {
    const missing = talentLockReasons(o, {
      level,
      className: kit.name,
      known,
      owned,
    });
    if (!o.stackable && held.has(o.key)) missing.push('já escolhido');
    return {
      stackable: !!o.stackable,
      key: o.key,
      name: o.name,
      scope: o.scope,
      description: o.description ?? '',
      prerequisites: o.prerequisites ?? '',
      ok: missing.length === 0,
      missing,
    };
  });
}

const choicesOf = (ctx: IKitContext, sheet: IClassSheet): IKitPlanChoice[] =>
  dueChoices(ctx.kit, sheet, true).flatMap(
    ({ set, due, missing, chosen, options, within }) =>
      missing
        ? [
            {
              setId: set.id,
              name: set.name,
              ...(set.archetypeId ? { archetypeId: set.archetypeId } : {}),
              due,
              missing,
              chosen,
              options,
              freeText: !!set.freeText,
              ...(set.powerId ? { powerId: set.powerId } : {}),
              ...(within ? { within } : {}),
            },
          ]
        : []
  );

/** One technique as seen from one slot, hidden ones left out. */
const techniqueStates = (
  ctx: IKitContext,
  sheet: IClassSheet,
  level: number,
  retraining = false
): IKitTechniqueState[] =>
  techniqueCatalog(ctx.kit, sheet, level, retraining).flatMap((t) => {
    const { kit, visible } = ctx;
    if (!visible.powers.has(t.power.id)) return [];
    const archetype =
      t.power.origin === 'exclusive'
        ? kit.archetypes.find((a) => a.id === t.power.archetypeId)
        : undefined;
    return [
      {
        powerId: t.power.id,
        eligible: t.eligible,
        reasons: t.reasons,
        notes: t.notes,
        ...(t.options
          ? {
              options: t.options.filter(
                // A set drawn from techniques may list hidden ones.
                (o) =>
                  !kit.powers.some((k) => k.id === o.id) ||
                  visible.powers.has(o.id)
              ),
            }
          : {}),
        ...(t.optionSet ? { optionSet: t.optionSet } : {}),
        freeText: t.freeText,
        ...(archetype && visible.archetypes.has(archetype.id)
          ? { archetypeId: archetype.id, archetypeName: archetype.name }
          : {}),
      },
    ];
  });

const archetypeStates = (
  ctx: IKitContext,
  sheet: IClassSheet
): IKitArchetypeOption[] =>
  ctx.view.archetypes.flatMap((shown) => {
    const archetype = ctx.kit.archetypes.find((a) => a.id === shown.id);
    if (!archetype || shown.reserved) return [];
    const { eligible, reasons, notes } = archetypeEligibility(
      ctx.kit,
      sheet,
      archetype
    );
    const taken: IClassSheet = {
      ...sheet,
      archetype: { id: shown.id, chosenAtLevel: sheet.level },
    };
    return [
      {
        id: shown.id,
        name: shown.name,
        eligible,
        reasons,
        notes,
        choices: choicesOf(ctx, taken).filter(
          (c) => c.archetypeId === shown.id
        ),
        abilities: shown.abilities,
        techniques: shown.techniques,
        ...(shown.image ? { image: shown.image } : {}),
        roles: shown.roles,
        ...(archetype.casting
          ? { casting: { opensAt: opensAt(archetype.casting) } }
          : {}),
        ...(shown.quote ? { quote: shown.quote } : {}),
        description: shown.description,
      },
    ];
  });

/**
 * What each archetype does to the pools of the sheet, for the before/after of
 * taking it. Only what changes is returned.
 */
function poolChanges(
  kit: IClassKit,
  state: IKitState,
  archetypeSlug: string
): Pick<
  IKitArchetypeOption,
  'hpMax' | 'hitDie' | 'chiMax' | 'chiDie' | 'mana'
> {
  const taken = { ...state, archetypeSlug };
  const hp = shiftHpMax(kit, state, taken).hp;
  const hpDie = hpDieOf(kit, archetypeSlug);
  const ownHpDie = poolDie(kit, 'hp');
  const chi = shiftEnergyMax(kit, state, taken).chi?.max;
  const classDie = poolDie(kit, 'energy');
  const rule = kit.archetypes
    .find((a) => a.id === archetypeSlug)
    ?.energy?.find((e) => e.pool === 'chi');
  const die = rule && poolDieAt(kit, 'energy', rule.fromLevel, archetypeSlug);
  // The class's own reserve does not change with the archetype.
  const ownMana = kit.archetypes
    .find((a) => a.id === archetypeSlug)
    ?.energy?.some((e) => e.pool === 'mana');
  const reserve = ownMana ? manaRuleOf(kit, archetypeSlug) : null;
  const own = classEnergyAttribute(state.picks?.choices);
  return {
    ...(state.hp && hp !== undefined && hp !== state.hp
      ? { hpMax: { from: state.hp, to: hp } }
      : {}),
    ...(hpDie && ownHpDie && hpDie !== ownHpDie
      ? { hitDie: { from: ownHpDie, to: hpDie } }
      : {}),
    ...(state.chi && chi !== undefined && chi !== state.chi.max
      ? { chiMax: { from: state.chi.max, to: chi } }
      : {}),
    ...(rule && classDie && die && die !== classDie
      ? {
          chiDie: {
            from: classDie,
            to: die,
            fromLevel: rule.fromLevel,
            ...(rule.attribute !== own
              ? {
                  swap: {
                    attribute: rule.attribute,
                    mod: attrModOf(state.stats, rule.attribute),
                    from: own,
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(reserve
      ? {
          mana: {
            from: state.mana?.max ?? 0,
            to: shiftManaMax(kit, state, taken).mana?.max ?? 0,
            die: reserve.die,
            attribute: reserve.attribute,
            mod: attrModOf(state.stats, reserve.attribute),
            fromLevel: reserve.fromLevel,
          },
        }
      : {}),
  };
}

/**
 * The repertoire and the choices seen from `sheet`. `preview` is an archetype
 * the reader is considering: it counts only if it may be taken.
 */
function picksView(
  ctx: IKitContext,
  sheet: IClassSheet,
  preview?: string | null
): IKitPicksView {
  const { kit, visible } = ctx;
  const canChoose =
    !sheet.archetype &&
    kit.archetypeLevel !== undefined &&
    sheet.level >= kit.archetypeLevel;
  const wanted = canChoose
    ? kit.archetypes.find(
        (a) => a.id === preview && visible.archetypes.has(a.id)
      )
    : undefined;
  const seen: IClassSheet =
    wanted && archetypeEligibility(kit, sheet, wanted).eligible
      ? {
          ...sheet,
          archetype: { id: wanted.id, chosenAtLevel: sheet.level },
        }
      : sheet;
  const open = openSlots(kit, seen);
  const retrain = canChoose && !sheet.retrainClosed;
  // Retraining looks at the filled slots too.
  const levels = new Set(
    retrain
      ? [...slotLevels(kit, sheet.level, seen.archetype?.id), ...open]
      : open
  );

  return {
    archetypeId:
      seen.archetype && visible.archetypes.has(seen.archetype.id)
        ? seen.archetype.id
        : null,
    techniques: {
      openSlots: open,
      ...(sheet.race.noChi ? { noChi: true } : {}),
      current: sheet.techniques.filter((t) => visible.powers.has(t.powerId)),
      powers: ctx.powers.filter((p) =>
        kit.powers.some((k) => k.id === p.id && isTechnique(k))
      ),
      bySlot: Object.fromEntries(
        [...levels].map((level) => [level, techniqueStates(ctx, seen, level)])
      ),
      ...(retrain
        ? {
            retrainBySlot: Object.fromEntries(
              [...levels].map((level) => [
                level,
                techniqueStates(ctx, seen, level, true),
              ])
            ),
          }
        : {}),
    },
    choices: choicesOf(ctx, seen),
    archetype: canChoose
      ? {
          retrain,
          options: archetypeStates(ctx, sheet),
        }
      : null,
  };
}

// ── Plan ─────────────────────────────────────────────────

/** `state` is the sheet without the effects of `level`. */
async function planFor(
  player: PlayerDoc,
  ctx: IKitContext,
  state: IKitState,
  level: number,
  preview?: string | null
): Promise<IKitLevelPlan> {
  const { kit } = ctx;
  const row = kit.progression.find((r) => r.level === level);
  if (!row) {
    throw new LevelUpError(
      `A classe ${kit.name} não tem tabela para o nível ${level}.`,
      409
    );
  }
  const original = kitStateOf(player);
  const sheet = kitSheetOf(kit, state, ctx.race, level);
  const picks = picksView(ctx, sheet, preview);

  const gains = gainsAt(kit, level);
  const universal =
    gains.abilityScorePoints || gains.generalTalents
      ? {
          attributePoints: gains.abilityScorePoints,
          generalTalents: gains.generalTalents,
          talentOptions: await talentOptionsFor(player, kit, state, level),
        }
      : null;

  const attributes = {} as IKitLevelPlan['attributes'];
  for (const key of ATTRIBUTE_KEYS) {
    const stat = state.stats[key];
    attributes[key] = {
      total: Number(stat?.total ?? stat?.base ?? 10),
      base: Number(stat?.base ?? stat?.total ?? 10),
    };
  }

  const rolls = await storedRolls(player, kit, level);
  // With the archetype the sheet has, or else the one being previewed.
  const slug = sheet.archetype?.id ?? picks.archetypeId;
  const pool = (name: TPool, max: number): IKitPlanPool | null => {
    const die = poolDieAt(kit, name, level, slug);
    if (!die) return null;
    const roll = rolls[name];
    return {
      die,
      fixed: fixedHpGain(die),
      conMod: conModOf(state.stats),
      max,
      roll: roll ? { byUsername: String(player.name), ...roll } : null,
    };
  };
  const hp = pool('hp', original.hp ?? 0);
  if (!hp) throw new LevelUpError('A classe não tem dado de vida.', 409);
  // What the previewed archetype's die adds to the levels already concluded.
  const hpRetro =
    !state.archetypeSlug && slug && state.hp
      ? (shiftHpMax(kit, state, { ...state, archetypeSlug: slug }).hp ?? 0) -
        state.hp
      : 0;
  const energy = pool('energy', original.chi?.max ?? 0);
  const ownAttribute = classEnergyAttribute(state.picks?.choices);
  const chiAttribute = energyAttributeAt(
    kit,
    slug,
    level,
    state.picks?.choices
  );
  const chiRule =
    chiAttribute === ownAttribute
      ? undefined
      : kit.archetypes
          .find((a) => a.id === slug)
          ?.energy?.find((e) => e.pool === 'chi');
  const mana = (): IKitLevelPlan['mana'] => {
    const rule = manaRuleOf(kit, slug);
    if (!rule || level < rule.fromLevel) return null;
    const first = level === rule.fromLevel;
    const roll = first ? undefined : rolls.mana;
    // What the previewed archetype gives for the levels already concluded.
    const retro =
      state.archetypeSlug || manaRuleOf(kit, null)
        ? 0
        : (theoreticalMana(kit, {
            ...state,
            level: level - 1,
            archetypeSlug: slug,
          }) ?? 0);
    return {
      die: rule.die,
      fixed: fixedHpGain(rule.die),
      conMod: attrModOf(state.stats, rule.attribute),
      attribute: rule.attribute,
      fromLevel: rule.fromLevel,
      first,
      label: 'Mana',
      max: original.mana?.max ?? 0,
      roll: roll ? { byUsername: String(player.name), ...roll } : null,
      ...(retro ? { retro } : {}),
    };
  };
  // What the previewed archetype adds to the levels already concluded.
  const retro =
    !state.archetypeSlug && slug && state.chi
      ? (shiftEnergyMax(kit, state, { ...state, archetypeSlug: slug }).chi
          ?.max ?? 0) - state.chi.max
      : 0;

  // Granted by the level itself, with the archetype the sheet already has.
  const archetype = sheet.archetype?.id;
  const autoFeatures = ctx.powers.filter((shown) =>
    kit.powers.some(
      (p) =>
        p.id === shown.id &&
        p.status !== 'reserved' &&
        (p.level ?? 1) === level &&
        (p.origin === 'base' ||
          (p.origin === 'archetype' && p.archetypeId === archetype))
    )
  );
  const proficiency = (at: number) =>
    kit.progression.find((r) => r.level === at)?.proficiencyBonus ?? null;

  return {
    edition: 2,
    ...picks,
    level,
    earned: earnedLevel(original.level, poolOf(player)),
    className: kit.name,
    playerName: String(player.name),
    proficiency: { from: proficiency(level - 1), to: proficiency(level) },
    autoFeatures,
    universal,
    attributes,
    hp: { ...hp, ...(hpRetro ? { retro: hpRetro } : {}) },
    energy: energy
      ? {
          ...energy,
          label: 'Chi',
          converts: true,
          ...(chiAttribute === 'con'
            ? {}
            : {
                attribute: chiAttribute,
                conMod: attrModOf(state.stats, chiAttribute),
              }),
          ...(chiRule
            ? {
                conMod: attrModOf(state.stats, chiAttribute),
                swap: {
                  attribute: chiAttribute,
                  fromLevel: chiRule.fromLevel,
                  earlier: ownAttribute,
                  earlierMod: attrModOf(state.stats, ownAttribute),
                },
              }
            : {}),
          ...(retro ? { retro } : {}),
        }
      : null,
    mana: mana(),
    sealed: original.locks.find((l) => l.level === level) ?? null,
  };
}

export async function getKitLevelPlan(
  player: PlayerDoc,
  klass: ClassDoc,
  actor: IActor,
  preview?: string | null
) {
  const state = kitStateOf(player);
  const target = state.level + 1;
  if (earnedLevel(state.level, poolOf(player)) < target) {
    throw new LevelUpError('Ainda não há nível para subir.', 409);
  }
  const ctx = await contextOf(player, klass, actor);
  return planFor(player, ctx, state, target, preview);
}

const sealedLock = (state: IKitState, level: number) => {
  const lock = state.locks.find(
    (l) => l.level === level && l.status === 'sealed'
  );
  if (!lock) throw new LevelUpError('Este nível não está selado.', 404);
  return lock;
};

export async function getKitSealedPlan(
  player: PlayerDoc,
  klass: ClassDoc,
  level: number,
  actor: IActor,
  preview?: string | null
) {
  const state = kitStateOf(player);
  const lock = sealedLock(state, level);
  const ctx = await contextOf(player, klass, actor);
  return planFor(
    player,
    ctx,
    openSealedLevel(ctx.kit, state, lock).undone,
    level,
    preview
  );
}

// ── Seal, reopen, edit ───────────────────────────────────

async function sealContext(
  player: PlayerDoc,
  ctx: IKitContext,
  state: IKitState,
  level: number,
  isStaff: boolean
): Promise<IKitSealContext> {
  return {
    kit: ctx.kit,
    race: ctx.race,
    level,
    visible: ctx.visible,
    talentOptions: await talentOptionsFor(player, ctx.kit, state, level),
    rolls: await storedRolls(player, ctx.kit, level),
    isStaff,
  };
}

export async function sealKit(
  player: PlayerDoc,
  klass: ClassDoc,
  choices: unknown,
  actor: IActor
) {
  const state = kitStateOf(player);
  const level = state.level + 1;
  const xp = poolOf(player);
  if (earnedLevel(state.level, xp) < level || level > MAX_LEVEL) {
    throw new LevelUpError('Não há XP para este nível.', 409);
  }
  const ctx = await contextOf(player, klass, actor);
  const seal = await sealContext(player, ctx, state, level, actor.isStaff);
  const sealed = judged(() => sealKitLevel(seal, state, choices));
  const lock: ILevelLock = {
    ...sealed.lock,
    sealedAt: new Date().toISOString(),
    byUsername: actor.username,
    byForumUserId: actor.forumUserId,
  };
  const next = rebalancePools(ctx.kit, state, {
    ...sealed.state,
    level,
    locks: [...state.locks.filter((l) => l.level !== level), lock],
  });
  lock.hp.gain = state.hp
    ? (next.hp ?? 0) - state.hp
    : Math.max(1, lock.hp.base + lock.hp.conMod);

  const saved = await withEvent(
    player._id,
    'seal',
    actor,
    { level, reason: `Nível ${level} selado: ${lock.summary}` },
    write(
      ctx.kit,
      player,
      fieldsOf(next, {
        ...reserveMemory(player, next),
        // The threshold is spent: XP counts from the start of the new level.
        experience: {
          current: xp - (xpToNext(state.level) ?? 0),
          nextLevel: xpToNext(level) ?? 0,
        },
        novelties: noveltiesWith(player, sealed.novelties),
      })
    )
  );
  return {
    level,
    earned: earnedLevel(level, poolOf(saved)),
    summary: lock.summary,
    hpGain: lock.hp.gain,
  };
}

export async function reopenKit(
  player: PlayerDoc,
  klass: ClassDoc,
  level: number,
  why: string,
  actor: IActor
) {
  const state = kitStateOf(player);
  const lock = sealedLock(state, level);
  if (level !== state.level) {
    throw new LevelUpError(
      'Só o último nível selado pode ser reaberto. Para os anteriores, edite as escolhas.',
      409
    );
  }
  const ctx = await contextOf(player, klass, actor);
  const undone = undoKitLock(ctx.kit, state, lock);
  const next = rebalancePools(ctx.kit, state, {
    ...undone,
    level: level - 1,
    locks: [
      ...undone.locks,
      {
        ...lock,
        status: 'reopened',
        reopened: {
          byUsername: actor.username,
          at: new Date().toISOString(),
          reason: why,
        },
      },
    ],
  });
  await withEvent(
    player._id,
    'reopen',
    actor,
    { level, reason: `Nível ${level} reaberto: ${why}` },
    write(
      ctx.kit,
      player,
      fieldsOf(next, {
        ...reserveMemory(player, next),
        experience: {
          current: poolOf(player) + (xpToNext(level - 1) ?? 0),
          nextLevel: xpToNext(level - 1) ?? 0,
        },
      })
    )
  );
  return { level: level - 1 };
}

/** Staff only: the choices of a sealed level are replaced, with no rule. */
export async function editKitLevel(
  player: PlayerDoc,
  klass: ClassDoc,
  level: number,
  choices: unknown,
  why: string,
  actor: IActor
) {
  const state = kitStateOf(player);
  const lock = sealedLock(state, level);
  const ctx = await contextOf(player, klass, actor);
  const { undone, replay } = openSealedLevel(ctx.kit, state, lock);
  const seal = {
    ...(await sealContext(player, ctx, undone, level, true)),
    isEdit: true,
    heldMana: lock.mana?.mode,
    held: [
      ...(lock.choices.kit?.techniques ?? []),
      ...(lock.choices.kit?.retrain ?? []),
    ],
  };
  const sealed = judged(() => sealKitLevel(seal, undone, choices));
  const edited: ILevelLock = {
    ...sealed.lock,
    sealedAt: lock.sealedAt,
    byUsername: lock.byUsername,
    byForumUserId: lock.byForumUserId,
    editedBy: { byUsername: actor.username, at: new Date().toISOString() },
  };
  const replayed = replay(sealed.state, sealed.lock.undo.kit);
  const next = rebalancePools(ctx.kit, state, {
    ...sealed.state,
    picks: replayed.picks,
    // Editing a level changes neither the sheet's level nor today's bonus.
    level: state.level,
    proficiencyBonus: state.proficiencyBonus,
    skills: state.skills,
    locks: [...replayed.locks, edited].sort((a, b) => a.level - b.level),
  });
  edited.hp.gain = lock.hp.gain + (next.hp ?? 0) - (state.hp ?? next.hp ?? 0);

  // A swapped Domain takes the spells only it authorized.
  const refs =
    (player.playerSpellcasting as { spellRefs?: { spellId: unknown }[] })
      ?.spellRefs ?? [];
  const lost = await lostSpells(
    String(player.classId ?? ''),
    player,
    {
      level: next.level,
      archetype: next.archetypeSlug ? { slug: next.archetypeSlug } : null,
      classPicks: next.picks,
    },
    refs.map((r) => String(r.spellId))
  );
  const gone = new Set(lost.map((s) => s.id));
  const spells = lost.length
    ? {
        'playerSpellcasting.spellRefs': refs.filter(
          (r) => !gone.has(String(r.spellId))
        ),
      }
    : {};
  const removed = lost.length
    ? `. Magias removidas: ${lost.map((s) => s.name).join(', ')}`
    : '';

  await withEvent(
    player._id,
    'edit',
    actor,
    { level, reason: `Escolhas do nível ${level} editadas: ${why}${removed}` },
    write(
      ctx.kit,
      player,
      fieldsOf(next, { ...reserveMemory(player, next), ...spells })
    )
  );
  return { level };
}

// ── Outside the level-up ─────────────────────────────────

/** The owner's own door, for an approved sheet of a class 2.0. */
async function loadOwned(playerId: string, actor: IActor) {
  if (!actor.isOwner) {
    throw new LevelUpError(
      actor.isStaff
        ? 'A staff corrige pelo modo de edição da ficha.'
        : 'Só o dono da ficha pode fazer esta escolha.',
      403
    );
  }
  const player = await loadPlayer(playerId);
  const klass = await loadClass(player);
  if (klass.edition !== 2) {
    throw new LevelUpError('Esta classe não usa este tipo de escolha.', 409);
  }
  return { player, ctx: await contextOf(player, klass, actor) };
}

async function writeOwned(
  kit: IClassKit,
  player: PlayerDoc,
  fields: Doc,
  actor: IActor,
  reason: string
) {
  const before = await rawSheet(player._id);
  const saved = await write(kit, player, fields)();
  if (!saved) {
    throw new LevelUpError('A ficha mudou. Recarregue e tente de novo.', 409);
  }
  await recordAudit(
    player._id,
    before,
    () => rawSheet(player._id),
    auditActor(actor),
    'pending-pick',
    { reason }
  );
}

/** Archetype after its level, with the optional retraining, in one write. */
export async function chooseLateArchetype(
  playerId: string,
  body: unknown,
  actor: IActor
) {
  const { player, ctx } = await loadOwned(playerId, actor);
  const loadedAt = isRecord(body) ? body.updatedAt : undefined;
  if (
    !loadedAt ||
    !player.updatedAt ||
    new Date(loadedAt as string | Date).getTime() !==
      new Date(player.updatedAt).getTime()
  ) {
    throw new LevelUpError('A ficha mudou. Recarregue e tente de novo.', 409);
  }
  const state = kitStateOf(player);
  const next = judged(() =>
    takeLateArchetype(ctx.kit, state, ctx.race, ctx.visible, body)
  );
  const name =
    ctx.kit.archetypes.find((a) => a.id === next.archetypeSlug)?.name ?? '';
  await writeOwned(
    ctx.kit,
    player,
    {
      archetype: { slug: next.archetypeSlug },
      classPicks: next.picks,
      levelLocks: next.locks,
      ...(next.hp !== undefined && next.hp !== state.hp
        ? { 'combat.hp.value': next.hp }
        : {}),
      ...(next.chi ? { chi: next.chi } : {}),
      ...(next.mana ? { mana: next.mana } : {}),
      ...reserveMemory(player, next),
      novelties: noveltiesWith(player, [
        {
          key: `arch:${next.archetypeSlug}`,
          section: 'habilidades',
          label: name,
        },
      ]),
    },
    actor,
    `Arquétipo escolhido: ${name}`
  );
  return { archetypeId: next.archetypeSlug };
}

/**
 * What a class 2.0 sheet still has to decide at its level; `null` for any
 * other class, and for an unfinished one seen by a player.
 */
export async function getKitPending(
  playerId: string,
  actor: IActor,
  preview?: string | null
) {
  const player = await loadPlayer(playerId);
  if (!player.classId) return null;
  const klass = await CharacterClassModel.findById(
    player.classId
  ).lean<ClassDoc>();
  if (klass?.edition !== 2 || !klass.kit) return null;
  if (!actor.isStaff && !isPublicClass(klass)) return null;
  const ctx = await contextOf(player, klass, actor);
  const state = kitStateOf(player);
  const sheet = kitSheetOf(ctx.kit, state, ctx.race);
  const { sheet: free, gone } = withoutGone(ctx.kit, sheet);
  const view = picksView(ctx, free, preview);
  return {
    level: state.level,
    updatedAt: player.updatedAt,
    pendings: sheetPendings(ctx.kit, sheet),
    gone,
    ...view,
    manaByRule: theoreticalMana(ctx.kit, state),
    archetype: view.archetype && {
      ...view.archetype,
      // The archetype may change the pools of the levels already taken.
      options: view.archetype.options.map((option) => ({
        ...option,
        ...poolChanges(ctx.kit, state, option.id),
      })),
    },
  };
}

/**
 * What the staff edit picks from: every slot reached, every archetype and every
 * level choice, with the reasons that would lock a player. `archetype` is the
 * one in the draft.
 */
export async function getKitStaffOptions(
  playerId: string,
  actor: IActor,
  draft?: string | null
) {
  if (!actor.isStaff) throw new LevelUpError('Não autorizado', 403);
  const player = await loadPlayer(playerId);
  const klass = await loadClass(player);
  if (klass.edition !== 2) return null;
  const ctx = await contextOf(player, klass, actor);
  const { kit } = ctx;
  const state = kitStateOf(player);
  const stored = kitSheetOf(kit, state, ctx.race);
  const sheet: IClassSheet =
    draft && ctx.visible.archetypes.has(draft)
      ? { ...stored, archetype: { id: draft, chosenAtLevel: stored.level } }
      : stored;
  const slots = slotLevels(kit, sheet.level, sheet.archetype?.id);
  const levels = [...new Set(slots)];
  return {
    level: state.level,
    archetypeId: sheet.archetype?.id ?? null,
    manaByRule: theoreticalMana(kit, {
      ...state,
      archetypeSlug: sheet.archetype?.id ?? null,
    }),
    picks: state.picks,
    slots,
    powers: ctx.powers.filter((p) =>
      kit.powers.some((k) => k.id === p.id && isTechnique(k))
    ),
    bySlot: Object.fromEntries(
      levels.map((level) => [level, techniqueStates(ctx, sheet, level)])
    ) as Record<number, IKitTechniqueState[]>,
    // As if none were taken: the staff swaps it, so "already chosen" says
    // nothing and only the real requirements stay.
    archetypes: archetypeStates(ctx, { ...stored, archetype: undefined }),
    choices: staffChoices(kit, sheet).map(
      ({ set, due, chosen, options, within }): IKitPlanChoice => ({
        setId: set.id,
        name: set.name,
        ...(set.archetypeId ? { archetypeId: set.archetypeId } : {}),
        due,
        missing: due,
        chosen: [],
        // The staff draft replaces the whole list: what this set holds is not
        // taken. Other locks stay, to be justified.
        options: options.map((o) =>
          chosen.includes(o.id)
            ? { id: o.id, name: o.name, locked: false, of: o.of }
            : o
        ),
        freeText: !!set.freeText,
        ...(within ? { within } : {}),
        ...(set.powerId ? { powerId: set.powerId } : {}),
      })
    ),
  };
}

/** Techniques and level choices left open, answered by the owner. */
export async function answerKitPicks(
  playerId: string,
  body: unknown,
  actor: IActor
) {
  const { player, ctx } = await loadOwned(playerId, actor);
  const raw = isRecord(body) ? body : {};
  const techniques = asArray<unknown>(raw.techniques).slice(0, 50);
  const choices = asArray<unknown>(raw.choices).slice(0, 50);
  if (techniques.length + choices.length === 0) {
    throw new LevelUpError('Nenhuma escolha enviada.');
  }
  const state = kitStateOf(player);
  let sheet = kitSheetOf(ctx.kit, state, ctx.race);
  sheet = freeGoneSlots(
    ctx.kit,
    sheet,
    techniques.flatMap((p) => (isRecord(p) ? [Number(p.slotLevel)] : []))
  );
  for (const item of choices) {
    const { setId, optionId } = isRecord(item) ? item : ({} as Doc);
    const result = pickChoice(
      ctx.kit,
      sheet,
      String(setId),
      optionId as string
    );
    if (!result.ok) throw new LevelUpError(result.errors.join(' '));
    sheet = result.sheet;
  }
  for (const item of techniques) {
    if (!isTechniquePick(item)) {
      throw new LevelUpError('Escolha de técnica inválida.');
    }
    const pick = item as Parameters<typeof pickTechnique>[2];
    if (!ctx.visible.powers.has(pick.powerId)) {
      throw new LevelUpError('Técnica inexistente nesta classe.');
    }
    const result = pickTechnique(ctx.kit, sheet, pick);
    if (!result.ok) throw new LevelUpError(result.errors.join(' '));
    sheet = result.sheet;
  }
  // Answering the energy attribute late moves the Chi already there.
  const picks = picksOf(sheet);
  const { chi } = shiftEnergyMax(ctx.kit, state, { ...state, picks });
  await writeOwned(
    ctx.kit,
    player,
    {
      classPicks: picks,
      ...(chi && chi.max !== state.chi?.max ? { chi } : {}),
    },
    actor,
    'Escolhas pendentes da classe'
  );
}

/**
 * `classPicks` sent by the staff edit: no rule applies, only that every new
 * entry is well formed and exists in the class. What `stored` already holds
 * passes as it is, even after it left the class. Returns what to store.
 */
export function staffClassPicks(
  kit: IClassKit,
  raw: unknown,
  stored?: IClassPicks | null
): IClassPicks | null {
  if (raw === null) return null;
  if (!isRecord(raw)) throw new KitRuleError('Escolhas da classe inválidas.');
  const state: IKitState = {
    level: MAX_LEVEL,
    archetypeSlug: null,
    picks: {},
    talents: [],
    stats: {},
    skills: [],
    locks: [],
  };
  const empty = kitSheetOf(kit, state, {});
  const held = [...(stored?.techniques ?? [])];
  const techniques = asArray<Doc>(raw.techniques).map((t) => {
    if (!isTechniquePick(t)) {
      throw new KitRuleError('Escolha de técnica inválida.');
    }
    const pick = t as unknown as TTechnique;
    const at = held.findIndex(
      (h) =>
        h.slotLevel === pick.slotLevel &&
        h.powerId === pick.powerId &&
        (h.option ?? '') === (pick.option ?? '')
    );
    return at < 0 ? staffTechnique(kit, pick) : held.splice(at, 1)[0];
  });
  const choices = asArray<Doc>(raw.choices).map((c) => {
    if (typeof c?.setId !== 'string' || typeof c?.optionId !== 'string') {
      throw new KitRuleError('Escolha inválida.');
    }
    return { setId: c.setId, optionId: c.optionId };
  });
  // Only to judge the new ones.
  applyPicks(
    kit,
    empty,
    {
      choices: choices.filter(
        (c) =>
          !stored?.choices?.some(
            (h) => h.setId === c.setId && h.optionId === c.optionId
          )
      ),
    },
    { powers: new Set(), archetypes: new Set() },
    true
  );
  const chosenAt = Number(raw.archetypeChosenAtLevel);
  return {
    // The slot level is the learning one unless the staff says otherwise.
    techniques: techniques.map((t, i) => {
      const sent = Number(
        (raw.techniques as Doc[])[i]?.acquiredAtLevel ?? t.slotLevel
      );
      return {
        ...t,
        acquiredAtLevel: Number.isInteger(sent) ? sent : t.slotLevel,
      };
    }),
    choices,
    ...(Number.isInteger(chosenAt) ? { archetypeChosenAtLevel: chosenAt } : {}),
    ...(raw.retrainClosed === true ? { retrainClosed: true } : {}),
  };
}
