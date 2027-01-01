import type { IPlayerSpellRef } from '../db/citizens/citizen';
import type { IClassKit, IKitCastingRule } from '../db/classes/classKit.d';
import CharacterClassModel from '../db/classes/classes';
import { LISTED } from '../db/compendium/fields';
import PlayerModel from '../db/players/players';
import SpellModel from '../db/spells/spells';
import {
  castingRuleOf,
  isOnClassList,
  knownBudget,
  opensAt,
  whyNotLearn,
  type ICastingLimits,
  type IListedSpell,
} from '../lib/classRules/casting';
import type { IPlayerClassSource } from '../lib/classRules/fromPlayer';
import { isPublicClass } from '../lib/classView/visibility';
import { creationSheetOf } from '../lib/creationKit';
import { hasDevotion } from '../lib/pantheon/devotionRules';
import { modifierOf } from '../lib/stats';
import type { ICreationKit } from '../db/players/player.d';
import { loadGrantedSpells } from './devotion.service';
import { rawSheet, recordAudit } from './sheetAudit';
import {
  LevelUpError,
  auditActor,
  loadClass,
  loadPlayer,
  type IActor,
} from './levelUp.service';

/**
 * Known spells of a class 2.0 that casts, by itself or through the archetype.
 * They live in
 * `playerSpellcasting`: `spellRefs` for the grimoire, `spellLevels[].spells`
 * for the ones written by hand. No slots and no preparation.
 */

const OBJECT_ID = /^[0-9a-f]{24}$/i;

interface ICatalogSpell extends IListedSpell {
  _id?: unknown;
  name: string;
  circle: number;
  protection?: boolean;
  status?: string;
}

const CATALOG_FIELDS = 'name slug circle protection classIds access status';

type TStats = Record<string, { total?: number; base?: number } | undefined>;

/** The limits of a sheet under a casting rule. */
export function castingLimitsOf(
  rule: IKitCastingRule,
  sheet: {
    level?: unknown;
    playerStats?: unknown;
    classId?: unknown;
    /** Class and archetype slugs, for the spells of the archetype alone. */
    classSlug?: string;
    archetypeId?: string;
    /** What the Order and Domains authorize (`loadGrantedSpells`). */
    granted?: Record<string, string[]>;
  }
): ICastingLimits {
  const level = Number(sheet.level) || 1;
  const stat = (sheet.playerStats as TStats | undefined)?.[rule.attribute];
  const budget = knownBudget(
    rule,
    level,
    modifierOf(Number(stat?.total ?? stat?.base ?? 10))
  );
  return {
    level,
    opensAt: opensAt(rule),
    ...(rule.only ? { only: rule.only } : {}),
    ...(rule.list
      ? {
          classId: String(sheet.classId),
          ...(sheet.granted ? { granted: sheet.granted } : {}),
          ...(sheet.classSlug && sheet.archetypeId
            ? {
                archetype: {
                  classSlug: sheet.classSlug,
                  archetypeId: sheet.archetypeId,
                },
              }
            : {}),
        }
      : {}),
    ...(budget ? { budget } : {}),
  };
}

/** Why the owner may not learn this spell; empty when they may. */
export function learnRefusal(
  spell: ICatalogSpell,
  limits: ICastingLimits,
  knownIds: readonly string[]
): string {
  if (knownIds.includes(String(spell._id))) return 'Magia já conhecida.';
  return whyNotLearn(spell, limits);
}

interface IStoredSpell {
  spellId?: string;
  name?: string;
}

interface IStoredCasting {
  spellRefs?: IPlayerSpellRef[];
  spellLevels?: { level: number; spells?: IStoredSpell[] }[];
}

const handKeys = (casting: IStoredCasting | undefined) =>
  new Set(
    (casting?.spellLevels ?? []).flatMap((l) =>
      (l.spells ?? [])
        .filter((s) => !s.spellId)
        .map((s) => `${l.level}:${s.name}`)
    )
  );

/**
 * What a staff draft adds beyond the rules: catalog spells the archetype may
 * not learn, and hand-written ones in a circle that is not open.
 */
export function outsideAdditions(
  stored: IStoredCasting | undefined,
  next: IStoredCasting,
  catalog: ICatalogSpell[],
  limits: ICastingLimits
): string[] {
  const had = new Set((stored?.spellRefs ?? []).map((r) => String(r.spellId)));
  const byId = new Map(catalog.map((s) => [String(s._id), s]));
  const hadByHand = handKeys(stored);
  // What stays takes its room first; each addition then takes one more.
  const held = [
    ...(next.spellRefs ?? []).flatMap((ref) => {
      const id = String(ref.spellId);
      return had.has(id) ? (byId.get(id)?.circle ?? []) : [];
    }),
    ...(next.spellLevels ?? []).flatMap((l) =>
      (l.spells ?? [])
        .filter((s) => !s.spellId && hadByHand.has(`${l.level}:${s.name}`))
        .map(() => l.level)
    ),
  ];
  const refused = (spell: Parameters<typeof whyNotLearn>[0]) => {
    const why = whyNotLearn(spell, { ...limits, held });
    held.push(spell.circle);
    return why;
  };
  const fromCatalog = (next.spellRefs ?? []).flatMap((ref) => {
    const id = String(ref.spellId);
    const spell = had.has(id) ? undefined : byId.get(id);
    return spell && refused(spell) ? [spell.name] : [];
  });
  const byHand = (next.spellLevels ?? []).flatMap((l) =>
    (l.spells ?? [])
      .filter((s) => !s.spellId && !hadByHand.has(`${l.level}:${s.name}`))
      .filter(() =>
        refused({ circle: l.level, protection: true, byHand: true })
      )
      .map((s) => String(s.name))
  );
  return [...fromCatalog, ...byHand];
}

/** Names the staff draft adds outside the rules, read from the database. */
export async function staffOutsideSpells(
  before: Record<string, unknown>,
  data: Record<string, unknown>,
  /** The picks the same save stores, when it changes them. */
  classPicks: unknown = before.classPicks
): Promise<string[]> {
  const next = data.playerSpellcasting as IStoredCasting | undefined;
  const classId = String(before.classId ?? '');
  if (!next || !OBJECT_ID.test(classId)) return [];
  const klass = await CharacterClassModel.findById(classId)
    .select('edition kit')
    .lean<{ edition?: number; kit?: IClassKit }>();
  if (klass?.edition !== 2) return [];
  const archetype = (data.archetype ?? before.archetype) as
    | { slug?: string }
    | null
    | undefined;
  const rule = castingRuleOf(klass.kit, archetype?.slug);
  if (!rule) return [];
  const ids = (next.spellRefs ?? [])
    .map((r) => String(r.spellId))
    .filter((id) => OBJECT_ID.test(id));
  const catalog = await SpellModel.find({ _id: { $in: ids } })
    .select(CATALOG_FIELDS)
    .lean<ICatalogSpell[]>();
  const granted = klass.kit
    ? await loadGrantedSpells(klass.kit, {
        level: before.level,
        archetype,
        classPicks,
      })
    : undefined;
  return outsideAdditions(
    before.playerSpellcasting as IStoredCasting | undefined,
    next,
    catalog,
    castingLimitsOf(rule, {
      level: before.level,
      playerStats: data.playerStats ?? before.playerStats,
      classId,
      classSlug: klass.kit?.slug,
      archetypeId: archetype?.slug,
      granted,
    })
  );
}

const isUnlisted = (spell: ICatalogSpell) =>
  LISTED.status.$nin.includes(String(spell.status));

/** Circles of everything the sheet already knows. */
async function heldCircles(casting: IStoredCasting): Promise<number[]> {
  const ids = (casting.spellRefs ?? []).map((r) => String(r.spellId));
  const docs = ids.length
    ? await SpellModel.find({ _id: { $in: ids } })
        .select('circle')
        .lean<ICatalogSpell[]>()
    : [];
  return [
    ...docs.map((d) => d.circle),
    ...(casting.spellLevels ?? []).flatMap((l) =>
      (l.spells ?? []).filter((s) => !s.spellId).map(() => l.level)
    ),
  ];
}

/** The casting a class itself grants from level 1 with a fixed repertoire. */
async function classRepertoire(classId: string) {
  if (!OBJECT_ID.test(classId)) return undefined;
  const klass = await CharacterClassModel.findById(classId)
    .select('edition kit')
    .lean<{ edition?: number; kit?: IClassKit }>();
  if (klass?.edition !== 2 || !isPublicClass(klass)) return undefined;
  const rule = klass.kit?.casting;
  return rule?.known ? { rule, kit: klass.kit! } : undefined;
}

/** The picks of a level 1 sheet still in creation, as `toClassSheet` reads. */
export const creationSource = (
  picks: ICreationKit | undefined
): IPlayerClassSource => ({
  level: 1,
  classPicks: creationSheetOf({}, picks),
});

/**
 * The known spells that only the Order or Domains held `before` authorized and
 * `after` no longer does. What the staff added beyond the rules is not here.
 */
export async function lostSpells(
  classId: string,
  before: IPlayerClassSource,
  after: IPlayerClassSource,
  ids: string[]
): Promise<{ id: string; name: string }[]> {
  if (!ids.length || !OBJECT_ID.test(classId)) return [];
  const klass = await CharacterClassModel.findById(classId)
    .select('kit')
    .lean<{ kit?: IClassKit }>();
  if (!klass?.kit || !hasDevotion(klass.kit)) return [];
  const [was, granted] = await Promise.all([
    loadGrantedSpells(klass.kit, before),
    loadGrantedSpells(klass.kit, after),
  ]);
  if (!was) return [];
  const docs = await SpellModel.find({ _id: { $in: ids } })
    .select(CATALOG_FIELDS)
    .lean<ICatalogSpell[]>();
  const archetypeId = String(after.archetype?.slug ?? '');
  const limits = {
    classId,
    granted,
    ...(archetypeId
      ? { archetype: { classSlug: klass.kit.slug, archetypeId } }
      : {}),
  };
  return docs
    .filter(
      (s) => Object.hasOwn(was, String(s.slug)) && !isOnClassList(s, limits)
    )
    .map((s) => ({ id: String(s._id), name: s.name }));
}

/** Known grimoire spells neither listed for the class nor authorized now. */
export async function unlistedKnownSpells(
  kit: IClassKit,
  player: Record<string, unknown>
): Promise<string[]> {
  const source = player as IPlayerClassSource;
  const archetypeId = source.archetype?.slug as string | undefined;
  const refs =
    (player.playerSpellcasting as IStoredCasting | undefined)?.spellRefs ?? [];
  if (!refs.length || !hasDevotion(kit)) return [];
  if (!castingRuleOf(kit, archetypeId)?.list) return [];
  const [granted, docs] = await Promise.all([
    loadGrantedSpells(kit, source),
    SpellModel.find({ _id: { $in: refs.map((r) => String(r.spellId)) } })
      .select(CATALOG_FIELDS)
      .lean<ICatalogSpell[]>(),
  ]);
  const limits = {
    classId: String(player.classId),
    granted,
    ...(archetypeId ? { archetype: { classSlug: kit.slug, archetypeId } } : {}),
  };
  return docs.filter((s) => !isOnClassList(s, limits)).map((s) => s.name);
}

/**
 * The spells a player picks while creating a level 1 sheet. `false` when the
 * class takes no pick at creation; throws on a spell the rules refuse.
 */
export async function assertCreationSpells(
  classId: string,
  sheet: {
    playerStats?: unknown;
    playerSpellcasting?: unknown;
    creation?: { kit?: ICreationKit };
  },
  nextRefs: IPlayerSpellRef[] | null
): Promise<boolean> {
  const repertoire = await classRepertoire(classId);
  if (!repertoire) return false;
  const { rule, kit } = repertoire;
  if (!nextRefs) return true;
  const stored = sheet.playerSpellcasting as IStoredCasting | undefined;
  const had = new Set((stored?.spellRefs ?? []).map((r) => String(r.spellId)));
  const ids = nextRefs.map((r) => String(r.spellId));
  if (new Set(ids).size !== ids.length) {
    throw new LevelUpError('Magia repetida.', 400);
  }
  const catalog = await SpellModel.find({ _id: { $in: ids } })
    .select(CATALOG_FIELDS)
    .lean<ICatalogSpell[]>();
  const byId = new Map(catalog.map((s) => [String(s._id), s]));
  const missing = ids.some((id) => {
    const spell = byId.get(id);
    return !had.has(id) && (!spell || isUnlisted(spell));
  });
  if (missing) throw new LevelUpError('Magia não encontrada.', 400);
  const outside = outsideAdditions(
    stored,
    { spellRefs: nextRefs, spellLevels: stored?.spellLevels },
    catalog,
    castingLimitsOf(rule, {
      level: 1,
      playerStats: sheet.playerStats,
      classId,
      granted: await loadGrantedSpells(
        kit,
        creationSource(sheet.creation?.kit)
      ),
    })
  );
  if (outside.length) {
    throw new LevelUpError(
      `Fora das regras da classe: ${outside.join(', ')}.`,
      400
    );
  }
  return true;
}

/** Published spells of a class per creation bucket, for what may be demanded. */
export async function listedRepertoire(classId: string, maxCircle: number) {
  const [cantrips, spells] = await Promise.all([
    SpellModel.countDocuments({ ...LISTED, classIds: classId, circle: 0 }),
    SpellModel.countDocuments({
      ...LISTED,
      classIds: classId,
      circle: { $gte: 1, $lte: maxCircle },
    }),
  ]);
  return { cantrips, spells };
}

/** The owner learns one spell of the catalog; only the staff removes it. */
export async function learnSpell(id: string, spellId: string, actor: IActor) {
  if (!actor.isOwner) {
    throw new LevelUpError(
      actor.isStaff
        ? 'A staff adiciona magias pelo modo de edição da ficha.'
        : 'Só o dono da ficha pode aprender magias.',
      403
    );
  }
  const player = await loadPlayer(id);
  const klass = await loadClass(player);
  const rule =
    klass.edition === 2 && isPublicClass(klass)
      ? castingRuleOf(
          klass.kit,
          (player.archetype as { slug?: string } | undefined)?.slug
        )
      : undefined;
  if (!rule) {
    throw new LevelUpError('Esta ficha não aprende magias assim.', 409);
  }
  if (!OBJECT_ID.test(spellId)) {
    throw new LevelUpError('Magia não encontrada.', 404);
  }
  const spell = await SpellModel.findById(spellId)
    .select(CATALOG_FIELDS)
    .lean<ICatalogSpell>();
  // A draft or archived spell does not exist for a player.
  if (!spell || isUnlisted(spell)) {
    throw new LevelUpError('Magia não encontrada.', 404);
  }

  const casting = (player.playerSpellcasting ?? {}) as IStoredCasting;
  const refs = casting.spellRefs ?? [];
  const limits = castingLimitsOf(rule, {
    level: player.level,
    playerStats: player.playerStats,
    classId: player.classId,
    classSlug: klass.kit?.slug,
    archetypeId: (player.archetype as { slug?: string } | undefined)?.slug,
    granted: klass.kit ? await loadGrantedSpells(klass.kit, player) : undefined,
  });
  const refusal = learnRefusal(
    spell,
    {
      ...limits,
      ...(limits.budget ? { held: await heldCircles(casting) } : {}),
    },
    refs.map((r) => String(r.spellId))
  );
  if (refusal) throw new LevelUpError(refusal, 409);

  const before = await rawSheet(player._id);
  // Guarded by `updatedAt`: any write in between makes this one miss.
  const written = await PlayerModel.findOneAndUpdate(
    {
      _id: player._id,
      ...(player.updatedAt ? { updatedAt: player.updatedAt } : {}),
    },
    {
      $set: {
        playerSpellcasting: {
          ...casting,
          spellRefs: [...refs, { spellId, prepared: true }],
        },
      },
    },
    { returnDocument: 'after' }
  )
    .select('_id')
    .lean();
  if (!written) {
    throw new LevelUpError('A ficha mudou. Recarregue e tente de novo.', 409);
  }
  await recordAudit(
    player._id,
    before,
    () => rawSheet(player._id),
    auditActor(actor),
    'spell-learn'
  );
}
