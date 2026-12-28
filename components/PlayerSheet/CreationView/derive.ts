import type { IPublicPlayer } from '@/db/players/publicFields';
import { mergeStaffSpeed } from '@/lib/hybrid/sheet';
import {
  emptyGrantPicks,
  type ICreationGrantPicks,
  ATTRIBUTES,
  attributeCap,
  attributeTotals,
  canFitAttributeCap,
  capAttributeTotals,
  castingNumbers,
  checkBase,
  level1Hp,
  type Base,
  type IAttrLine,
  type WizardStepId,
} from '@/lib/creation';
import type { EvolutionBonus } from '@/lib/crossEvolution';
import {
  checkRacialPicks,
  effectiveSubrace,
  raceBonus,
  raceLanguages,
  racialGrants,
  raceSpeed,
  type ISpeedChoice,
  type ISpeedSpec,
  subraceRule,
  sumGrants,
  type IBonusSpec,
  type IGrantEntry,
  type IGrantTotals,
  type SubraceRule,
} from '@/lib/raceRules';
import type { AttributeKey } from '@/lib/stats';
import { modifierOf } from '@/lib/stats';
import type { CreationPayload } from '../CreationContext';

export interface IDerived {
  race: CreationPayload['context']['race'];
  klass: CreationPayload['context']['klass'];
  rule: SubraceRule | null;
  subrace?: string;
  spec: IBonusSpec;
  picksOk: boolean;
  base: Base;
  totals: Record<AttributeKey, IAttrLine>;
  /** Staff-granted bonus, outside the cap (see `attributeCap`). */
  exempt: EvolutionBonus;
  /** Bonus of the accepted or granted evolution. */
  evolution: EvolutionBonus;
  /** Name of that evolution, when there is one. */
  evolutionName: string;
  /** Some assignment keeps every total within the cap. */
  fits: boolean;
  /** Attributes above the cap that redistributing can fix. */
  over: AttributeKey[];
  /** Todos os seis atributos têm valor. */
  placed: boolean;
  baseComplete: boolean;
  locked: string[];
  hp: number | null;
  casting: { saveDC: number; attackBonus: number } | null;
  rollSums: number[] | null;
  /** O que a raça concede na criação, o total e o que já foi escolhido. */
  grantEntries: IGrantEntry[];
  grantTotals: IGrantTotals;
  grants: ICreationGrantPicks;
  /** O deslocamento que a raça (ou a sub-raça) dá. */
  speed: ISpeedSpec;
  /** As perícias da classe escolhidas. */
  classSkills: string[];
}

/** Tudo o que a tela mostra ao vivo, com as MESMAS regras do servidor. */
export function derive(data: CreationPayload, player: IPublicPlayer): IDerived {
  const { race, klass, parents } = data.context;
  const creation = data.creation;
  const base: Base = creation.base ?? {};
  const choice = player.raceChoice as ISpeedChoice | undefined;
  // Point-based heritage: the server sends what needs the matrix.
  const hybrid = data.context.hybrid;
  // Mestiço: o bônus de atributo vem das duas origens.
  const blood = hybrid
    ? {
        origins: hybrid.origins.flatMap(({ slug, subrace, dominant }) => {
          const origin = parents.find((p) => p.slug === slug);
          return origin ? [{ race: origin, subrace, dominant }] : [];
        }),
      }
    : undefined;
  const subrace = race ? effectiveSubrace(race, choice?.subrace) : undefined;
  const spec = raceBonus(race ?? undefined, subrace, blood);
  const picks = creation.racialPicks ?? [];
  const roll = data.rolls.find((r) => r.kind === 'attributes');
  const rollSums = roll ? roll.sums : null;
  const evolution = data.origin.bonus;
  // A bonus the staff granted rides on top of the player's cap.
  const exempt = data.origin.decision?.by === 'staff' ? evolution : {};
  const fits = canFitAttributeCap({
    method: creation.method,
    rollSums: rollSums ?? undefined,
    race: race ?? undefined,
    subrace,
    blood,
    evolution: data.origin.decision?.by === 'staff' ? {} : evolution,
  });
  const totals = capAttributeTotals(
    attributeTotals(base, race ?? undefined, subrace, picks, blood, evolution),
    fits,
    exempt
  );
  const grantEntries =
    hybrid?.grantEntries ?? racialGrants(race ?? undefined, subrace);
  const placed = ATTRIBUTES.every((k) => base[k] !== undefined);
  const check = checkBase(creation.method, base, rollSums ?? undefined);
  const hp =
    klass?.hitDie && placed ? level1Hp(klass.hitDie, totals.con.total) : null;
  const ability = klass?.spellcastingAbility;
  return {
    race,
    klass,
    rule: race ? subraceRule(race) : null,
    subrace,
    spec,
    picksOk: checkRacialPicks(spec, picks).complete,
    base,
    totals,
    evolution,
    exempt,
    evolutionName: data.origin.decision?.evolution?.name ?? '',
    fits,
    over: ATTRIBUTES.filter(
      (k) => base[k] !== undefined && totals[k].total > attributeCap(k, exempt)
    ),
    placed,
    baseComplete: check.complete,
    locked: hybrid?.languages ?? (race ? raceLanguages(race, subrace) : []),
    hp,
    casting:
      klass?.caster && ability && placed
        ? castingNumbers(totals[ability].total, klass.proficiencyBonus)
        : null,
    rollSums,
    grantEntries,
    grantTotals: sumGrants(grantEntries),
    grants: { ...emptyGrantPicks(), ...(creation.grants ?? {}) },
    speed:
      hybrid?.speed ??
      mergeStaffSpeed(
        raceSpeed(race ?? undefined, subrace, choice?.traitOptions),
        creation.staffSpeed
      ),
    classSkills: creation.classSkills ?? [],
  };
}

export { modifierOf };
export type { WizardStepId };
