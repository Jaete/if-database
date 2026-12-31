/**
 * Staff side of spells and talents: listing every status, saving from the
 * form and importing in batch. Not `'use server'`: nothing here may become a
 * server action, the routes are the guard.
 */
import type { Model } from 'mongoose';
import SpellModel from '../db/spells/spells';
import TalentModel from '../db/talents/talents';
import CharacterClassModel from '../db/classes/classes';
import type ISpell from '../db/spells/spell.d';
import type ITalentDoc from '../db/talents/talent.d';
import { LISTED } from '../db/compendium/fields';
import { spellSlug } from '../db/l10n/spells';
import { normalize } from '../lib/gameText/normalize';
import {
  planImport,
  type IImportContext,
  type TCompendiumKind,
  type TRecord,
} from '../lib/compendiumBatch';
import { linkSpellsToClasses } from './classLink.service';
import { talentSlug } from './talentCatalog';

/** A refusal the person can fix. */
export class CompendiumError extends Error {
  name = 'CompendiumError';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const modelOf = (kind: TCompendiumKind): Model<any> =>
  kind === 'spells' ? SpellModel : TalentModel;

export const listSpells = (all: boolean) =>
  SpellModel.find(all ? {} : LISTED)
    .select('-__v')
    .lean<ISpell[]>();

export const listTalents = (all: boolean) =>
  TalentModel.find({
    ...(all ? {} : LISTED),
    classSlug: { $in: [null, ''] },
  })
    .select('-__v')
    .lean<ITalentDoc[]>();

export async function importContext(
  kind: TCompendiumKind
): Promise<IImportContext> {
  const classes = await CharacterClassModel.find()
    .select('slug kit.archetypes.id kit.archetypes.name')
    .lean();
  return {
    slugOf: kind === 'spells' ? spellSlug : talentSlug,
    classes: new Map(classes.map((c) => [c.slug, c.kit?.archetypes ?? []])),
  };
}

export const loadRecords = async (kind: TCompendiumKind) =>
  JSON.parse(
    JSON.stringify(await modelOf(kind).find().sort({ slug: 1 }).lean())
  ) as TRecord[];

/** The preview, and the write when `apply` is set and nothing is wrong. */
export async function runImport(
  kind: TCompendiumKind,
  entries: unknown,
  apply: boolean
) {
  const model = modelOf(kind);
  const plan = planImport(
    kind,
    entries,
    await loadRecords(kind),
    await importContext(kind)
  );
  if (!apply || plan.errors.length > 0) return { ...plan, applied: false };

  // Everything is cast before the first write, so a bad value stops the batch.
  for (const data of plan.create) await new model(data).validate();
  for (const item of plan.update) model.castObject(item.set);

  for (const data of plan.create) await model.create(data);
  for (const item of plan.update) {
    await model.updateOne(
      { _id: item.id },
      { $set: item.set },
      { runValidators: true }
    );
  }
  // The class screens read `classIds`, not `access`.
  if (kind === 'spells') await linkSpellsToClasses({ slugs: plan.slugs });
  return { ...plan, applied: true };
}

/** The long texts of spells and talents, which are shown formatted. */
const TEXT_FIELDS = ['description', 'benefit', 'normal', 'special'];

/** The form's body, checked like an import entry (`access` gets resolved). */
export async function checkedBody(kind: TCompendiumKind, raw: TRecord) {
  const body = { ...raw };
  for (const key of TEXT_FIELDS) {
    const value = body[key];
    if (typeof value === 'string') body[key] = normalize(value);
  }
  const context = await importContext(kind);
  // Alone, so every field is validated as if new.
  const plan = planImport(
    kind,
    // A partial spell body has no circle; a new record requires one.
    [kind === 'spells' ? { circle: 0, ...body } : body],
    [],
    context
  );
  if (plan.errors.length > 0) throw new CompendiumError(plan.errors.join(' '));
  return 'access' in body ? { ...body, access: plan.create[0].access } : body;
}
