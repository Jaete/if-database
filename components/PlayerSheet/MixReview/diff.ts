/**
 * What a review changes: the sheet as stored against the draft. Nothing is
 * recalculated on a sheet already sent, so part of it is a to-do by hand.
 */

import type { ICitizenRaceChoice } from '@/db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { matrixKey } from '@/lib/hybrid/matrix';
import type {
  IHybridRace,
  IHybridResult,
  THybridVia,
} from '@/lib/hybrid/rules';
import type { IHybridRow } from '@/db/hybridMatrix/hybridRow.d';
import {
  hybridGrants,
  hybridLanguages,
  hybridSpeed,
  racialGrantsFor,
  sheetSpeed,
} from '@/lib/hybrid/sheet';
import {
  effectiveSubrace,
  profileLanguages,
  type IGrantEntry,
  type ISpeedSpec,
} from '@/lib/raceRules';
import { buildLineage } from '@/services/raceLineage';
import { resolveRaceTraits } from '@/services/raceTraits.service';
import {
  fixedAttributes,
  grantText,
  speedText,
} from '../CreationView/HybridBuilder/format';

interface ITrait {
  key: string;
  name: string;
  via: THybridVia | 'race';
  option?: string;
  /** Bought, and then released by the staff. */
  released?: boolean;
}

export interface ISide {
  traits: ITrait[];
  speed: ISpeedSpec;
  attributes: string[];
  skills: string[];
  languages: string[];
  talents: string[];
}

export const EMPTY_SIDE: ISide = {
  traits: [],
  speed: {},
  attributes: [],
  skills: [],
  languages: [],
  talents: [],
};

function grantLists(entries: IGrantEntry[]) {
  const of = (...kinds: IGrantEntry['kind'][]) =>
    entries.filter((e) => kinds.includes(e.kind)).map(grantText);
  return {
    skills: of('fixedSkill', 'skills', 'versatile'),
    languages: of('languages'),
    talents: of('talents'),
  };
}

/** A point-based mix. */
export function mixSide(
  mixed: Pick<IHybridRace, 'creationGrants'>,
  result: IHybridResult,
  rows: IHybridRow[],
  staffSpeed?: ISpeedSpec
): ISide {
  const grants = grantLists(hybridGrants(mixed, result));
  return {
    traits: result.traits.map((t) => ({
      key: matrixKey(t.ref),
      name: t.ref.name,
      via: t.via,
      option: t.option,
      released:
        t.via === 'staff' &&
        result.offers.some(
          (o) => o.bought && matrixKey(o.ref) === matrixKey(t.ref)
        ),
    })),
    speed: hybridSpeed(result, rows, staffSpeed),
    attributes: result.origins.flatMap((o) =>
      o.subrace ? [`+1 ${fixedAttributes(o.race, o.subrace)}`] : []
    ),
    skills: grants.skills,
    languages: [
      ...(result.origins.length > 0 ? hybridLanguages(result) : []),
      ...grants.languages,
    ],
    talents: grants.talents,
  };
}

/** Any other race, or the mix of the older rules. */
export function raceSide(
  race: IRaceCatalogEntry,
  choice: ICitizenRaceChoice,
  bySlug: Map<string, IRaceCatalogEntry>,
  staffSpeed?: ISpeedSpec
): ISide {
  const traits = resolveRaceTraits(race, choice, bySlug);
  const slug = effectiveSubrace(race, choice.subrace);
  const sub = race.subraces.find((s) => s.slug === slug);
  const own = profileLanguages(sub);
  const base = own.length > 0 ? own : profileLanguages(race);
  const grants = grantLists(
    racialGrantsFor(race, choice, { races: bySlug, rows: [] })
  );
  return {
    traits: traits.map((t) => ({
      key: matrixKey(t.ref),
      name: t.name,
      via: t.staffGranted ? 'staff' : 'race',
      option: t.chosen?.name,
    })),
    speed: sheetSpeed(race, choice.subrace, undefined, staffSpeed),
    attributes: buildLineage(race, choice, bySlug, traits).abilityScoreIncrease,
    skills: grants.skills,
    languages: [...(base.length > 0 ? base : ['Comum']), ...grants.languages],
    talents: grants.talents,
  };
}

const VIA: Record<ITrait['via'], string> = {
  strongBlood: 'Sangue Forte',
  heritage: 'Herança',
  staff: 'concedida',
  race: 'da raça',
};

/** What `from` has and `to` does not, counting repeats. */
function missing(from: string[], to: string[]) {
  const left = [...to];
  return from.filter((item) => {
    const at = left.indexOf(item);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

export interface IReviewLine {
  label: string;
  text: string;
}

export function reviewDiff(before: ISide, after: ISide) {
  const gains: IReviewLine[] = [];
  for (const trait of after.traits) {
    const old = before.traits.find((t) => t.key === trait.key);
    if (!old) gains.push({ label: trait.name, text: VIA[trait.via] });
    else if (old.via !== trait.via) {
      gains.push({
        label: trait.name,
        text: trait.released
          ? 'liberada pela staff'
          : `era ${VIA[old.via]}, agora ${VIA[trait.via]}`,
      });
    } else if (old.option !== trait.option) {
      gains.push({
        label: trait.name,
        text: `opção: ${trait.option ?? 'a escolher'}`,
      });
    }
  }
  const removes: IReviewLine[] = before.traits
    .filter((t) => !after.traits.some((a) => a.key === t.key))
    .map((t) => ({ label: t.name, text: VIA[t.via] }));
  const speedBefore = speedText(before.speed);
  const speedAfter = speedText(after.speed);
  if (speedBefore !== speedAfter) {
    gains.push({
      label: 'Deslocamento',
      text: `${speedBefore || 'sem registro'} → ${speedAfter || 'a staff confirma'}`,
    });
  }

  const hand: IReviewLine[] = [];
  const compare = (label: string, a: string[], b: string[]) => {
    const out = missing(a, b);
    const into = missing(b, a);
    const text = [
      out.length > 0 && `sai ${out.join(', ')}`,
      into.length > 0 && `entra ${into.join(', ')}`,
    ]
      .filter(Boolean)
      .join('; ');
    if (text) hand.push({ label, text });
  };
  compare('Atributos', before.attributes, after.attributes);
  compare('Perícias', before.skills, after.skills);
  compare('Idiomas', before.languages, after.languages);
  compare('Talentos', before.talents, after.talents);

  return { gains, removes, hand };
}

export type TReviewDiff = ReturnType<typeof reviewDiff>;
