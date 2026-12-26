import type { IPlayerSpellRef } from '../db/citizens/citizen';
import type { IClassKit, IKitCastingRule } from '../db/classDrafts/classKit.d';
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import SpellModel from '../db/spells/spells';
import {
  opensAt,
  whyNotLearn,
  type ICastingLimits,
} from '../lib/classRules/casting';
import { isPublicClass } from '../lib/classView/visibility';
import { rawSheet, recordAudit } from './sheetAudit';
import {
  LevelUpError,
  auditActor,
  loadClass,
  loadPlayer,
  type IActor,
} from './levelUp.service';

/**
 * Known spells of a class 2.0 archetype that casts. They live in
 * `playerSpellcasting`: `spellRefs` for the grimoire, `spellLevels[].spells`
 * for the ones written by hand. No slots and no preparation.
 */

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const castingRuleOf = (
  kit: IClassKit | undefined,
  archetypeSlug: string | undefined
): IKitCastingRule | undefined =>
  kit?.archetypes.find((a) => a.id === archetypeSlug && a.status !== 'reserved')
    ?.casting;

interface ICatalogSpell {
  _id?: unknown;
  name: string;
  circle: number;
  protection?: boolean;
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
  const fromCatalog = (next.spellRefs ?? []).flatMap((ref) => {
    const id = String(ref.spellId);
    const spell = had.has(id) ? undefined : byId.get(id);
    return spell && whyNotLearn(spell, limits) ? [spell.name] : [];
  });
  const held = handKeys(stored);
  const byHand = (next.spellLevels ?? []).flatMap((l) =>
    (l.spells ?? [])
      .filter((s) => !s.spellId && !held.has(`${l.level}:${s.name}`))
      .filter(() => whyNotLearn({ circle: l.level, protection: true }, limits))
      .map((s) => String(s.name))
  );
  return [...fromCatalog, ...byHand];
}

/** Names the staff draft adds outside the rules, read from the database. */
export async function staffOutsideSpells(
  before: Record<string, unknown>,
  data: Record<string, unknown>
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
    .select('name circle protection')
    .lean<ICatalogSpell[]>();
  return outsideAdditions(
    before.playerSpellcasting as IStoredCasting | undefined,
    next,
    catalog,
    {
      level: Number(before.level) || 1,
      opensAt: opensAt(rule),
      only: rule.only,
    }
  );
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
    .select('name circle protection')
    .lean<ICatalogSpell>();
  if (!spell) throw new LevelUpError('Magia não encontrada.', 404);

  const casting = (player.playerSpellcasting ?? {}) as IStoredCasting;
  const refs = casting.spellRefs ?? [];
  const refusal = learnRefusal(
    spell,
    {
      level: Number(player.level) || 1,
      opensAt: opensAt(rule),
      only: rule.only,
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
