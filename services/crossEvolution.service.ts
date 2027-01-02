// No 'use server': the raw documents carry the trigger.

import CrossEvolutionModel from '../db/crossEvolutions/crossEvolutions';
import CreationRollModel from '../db/playerProgress/creationRolls';
import {
  offerApplies,
  toPublicEvolution,
  type ICrossEvolution,
  type ICrossEvolutionPublic,
  type ISheetCrossEvolution,
  type ISheetOriginCity,
} from '../lib/crossEvolution';
import { originBySlug } from '../lib/originCities';
import { PlayerSheetError } from './playerSheetLinks.service';

type Doc = Record<string, unknown>;

/** For the public race pages. */
export async function getCrossEvolutions(): Promise<ICrossEvolutionPublic[]> {
  const docs = await CrossEvolutionModel.find({})
    .sort({ name: 1 })
    .lean<ICrossEvolution[]>();
  return docs.map(toPublicEvolution);
}

export async function findCrossEvolution(
  slug: unknown
): Promise<ICrossEvolutionPublic | null> {
  if (typeof slug !== 'string' || !slug) return null;
  const doc = await CrossEvolutionModel.findOne({
    slug,
  }).lean<ICrossEvolution>();
  return doc ? toPublicEvolution(doc) : null;
}

/** The evolution the sheet's ROLL offers, with its trigger; server only. */
export async function offeredEvolution(sheet: {
  sex?: unknown;
  originCity?: ISheetOriginCity;
}): Promise<ICrossEvolution | null> {
  if (sheet.originCity?.by !== 'roll' || !sheet.sex) return null;
  const doc = await CrossEvolutionModel.findOne({
    'trigger.origin': sheet.originCity.slug,
    'trigger.sex': sheet.sex,
  }).lean<ICrossEvolution>();
  return doc && offerApplies(sheet, doc) ? doc : null;
}

export const hasOfferRecords = async () =>
  !!(await CrossEvolutionModel.exists({
    'trigger.origin': { $type: 'string' },
  }));

/**
 * The staff's `fields.originCity` (a city slug; null or '' clears it) and
 * `fields.crossEvolution` (a slug grants; null removes, recorded as refused;
 * '' clears the decision) as the write they become. The bonus of a sheet that
 * is not recalculated stays in the staff's hands.
 *
 * Clearing the city of a rolled sheet is marked (`creation.originCleared`):
 * without it, `rollOrigin` would take the empty field for a lost write and
 * bring the rolled city back.
 */
export async function planStaffOrigin(
  sheet: Doc,
  fields: Doc
): Promise<{ set: Doc; unset: Doc }> {
  const set: Doc = {};
  const unset: Doc = {};

  if ('originCity' in fields) {
    const value = fields.originCity;
    const stored = sheet.originCity as ISheetOriginCity | undefined;
    if (value === null || value === '') {
      if (stored) unset.originCity = '';
      const rolled = await CreationRollModel.exists({
        playerId: String(sheet._id),
        kind: 'origin',
      });
      // A chosen city gave the die up: removing it does not give it back.
      if (rolled || stored?.by === 'choice') {
        set['creation.originCleared'] = true;
      }
    } else {
      const city = originBySlug(value);
      if (!city) throw new PlayerSheetError('Cidade de origem inválida.');
      if (city.slug !== stored?.slug) {
        set.originCity = { slug: city.slug, by: 'staff' };
      }
    }
  }

  if ('crossEvolution' in fields) {
    const value = fields.crossEvolution;
    const stored = sheet.crossEvolution as ISheetCrossEvolution | undefined;
    if (value === '') {
      if (stored) unset.crossEvolution = '';
    } else {
      if (value !== null && !(await findCrossEvolution(value))) {
        throw new PlayerSheetError('Evolução desconhecida.');
      }
      if (!stored || stored.slug !== value) {
        set.crossEvolution = { slug: value, by: 'staff' };
      }
    }
  }

  return { set, unset };
}
