/**
 * Pure logic of the mixed race builder of the creation: what a change drops,
 * why a purchase is unavailable and what is still to be done. The rules are
 * `evaluateHybrid`'s; this only reads them for the screen.
 */

import type { IHybridRow } from '../../db/hybridMatrix/hybridRow.d';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../../db/citizens/citizen.d';
import { sameContent } from '../../services/raceTraits.service';
import {
  hybridBonus,
  isMixed,
  type IRaceRulesInput,
  type ISpeedSpec,
} from '../raceRules';
import { matrixKey } from './matrix';
import { originEntries } from './origins';
import {
  evaluateHybrid,
  hybridPointsOf,
  REVIEW_PREFIX,
  splitStaffPurchases,
  type IHybridIssue,
  type IHybridOffer,
  type IHybridRace,
  type IHybridResult,
  type THybridLevel,
  type THybridStep,
} from './rules';
import { hybridSpeedIssue, NO_WALKING_SPEED_MESSAGE } from './sheet';

export interface IBuilderBook {
  races: Map<string, IHybridRace>;
  rows: IHybridRow[];
  points: number;
}

export const BUILDER_PARTS = [
  { id: 'origens', label: 'Origens' },
  { id: 'sangue', label: 'Sangue Forte' },
  { id: 'heranca', label: 'Herança' },
  // Staff only: hidden from everyone else.
  { id: 'concessoes', label: 'Concessões' },
  { id: 'atributos', label: 'Atributos' },
  { id: 'resumo', label: 'Resumo' },
] as const;

export type TBuilderPart = (typeof BUILDER_PARTS)[number]['id'];

export interface IBuilderNote {
  level: THybridLevel;
  text: string;
  part: TBuilderPart;
}

export const evaluateChoice = (
  choice: ICitizenRaceChoice,
  book: IBuilderBook
): IHybridResult => evaluateHybrid({ choice, ...book });

export const pointsText = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

/**
 * Whether there is a point-based Mestiço to be built. Without one, the mixed
 * race cannot be put together anywhere.
 */
export const hasPointMixed = (
  catalog: (IRaceRulesInput & Parameters<typeof hybridPointsOf>[0])[]
) => catalog.some((r) => isMixed(r) && hybridPointsOf(r) !== null);

/** Both origins, their sub-races and the strong blood are chosen. */
export const hasBothOrigins = (result: IHybridResult) =>
  result.origins.length === 2 &&
  result.origins.every((o) => o.subrace || o.race.subraces.length === 0);

export const isBloodReady = (result: IHybridResult) =>
  hasBothOrigins(result) && result.origins.some((o) => o.dominant);

/**
 * For the staff, a purchase just added that breaks a rule or the budget is a
 * grant, as the server would store it.
 */
function grantExtras(
  choice: ICitizenRaceChoice,
  before: ICitizenRaceChoice,
  book: IBuilderBook
): ICitizenRaceChoice {
  const had = new Set((before.hybridTraits ?? []).map(matrixKey));
  const { outside } = splitStaffPurchases(
    { choice, ...book },
    (choice.hybridTraits ?? []).filter((ref) => !had.has(matrixKey(ref)))
  );
  if (outside.length === 0) return choice;
  const moved = new Set(outside.map(matrixKey));
  return {
    ...choice,
    hybridTraits: (choice.hybridTraits ?? []).filter(
      (ref) => !moved.has(matrixKey(ref))
    ),
    staffTraits: [...(choice.staffTraits ?? []), ...outside],
  };
}

/**
 * Revokes a staff grant; the empty list is what tells the server. A purchase of
 * the same trait (a released anatomy) stays bought.
 */
export function dropGrant(
  choice: ICitizenRaceChoice,
  ref: ICitizenRaceTraitRef
): ICitizenRaceChoice {
  const key = matrixKey(ref);
  return {
    ...choice,
    staffTraits: (choice.staffTraits ?? []).filter((r) => matrixKey(r) !== key),
  };
}

/**
 * Drops what stopped being valid after a change: the strong blood of a removed
 * origin, its choices, and the purchases that are no longer offered, repeated
 * or above the budget. Staff grants are never touched. `staffBefore` is the
 * choice before a change by the staff, who may add outside the rules.
 */
export function cleanChoice(
  raw: ICitizenRaceChoice,
  book: IBuilderBook,
  staffBefore?: ICitizenRaceChoice
): { choice: ICitizenRaceChoice; removed: string[] } {
  const choice = staffBefore ? grantExtras(raw, staffBefore, book) : raw;
  const parents = choice.parents ?? [];
  const next: ICitizenRaceChoice = { ...choice };
  const keys = new Set(originEntries(choice).map((e) => e.key));
  if (next.dominantParent && !keys.has(next.dominantParent)) {
    delete next.dominantParent;
  }
  next.parentChoices = Object.fromEntries(
    Object.entries(choice.parentChoices ?? {}).filter(([key]) => keys.has(key))
  );
  const reachable = new Set([
    ...parents,
    ...(choice.staffTraits ?? []).map((ref) => ref.race),
  ]);
  next.traitOptions = (choice.traitOptions ?? []).filter((o) =>
    reachable.has(o.ref.race)
  );

  const base = evaluateChoice({ ...next, hybridTraits: [] }, book);
  const removed: string[] = [];
  const kept: IHybridOffer[] = [];
  let spent = 0;
  next.hybridTraits = (choice.hybridTraits ?? []).filter((ref) => {
    const key = matrixKey(ref);
    const offer = base.offers.find((o) => matrixKey(o.ref) === key);
    const inherited = base.traits.some(
      (t) => t.via === 'strongBlood' && matrixKey(t.ref) === key
    );
    if (
      !offer ||
      offer.cost === null ||
      spent + offer.cost > book.points ||
      kept.some((k) => sameContent(k.trait, offer.trait))
    ) {
      removed.push(inherited ? `${ref.name} (já vem de graça)` : ref.name);
      return false;
    }
    spent += offer.cost;
    kept.push(offer);
    return true;
  });
  return { choice: next, removed };
}

export interface IOfferState {
  /** Why it cannot be picked now. A picked one is never blocked here. */
  why?: string;
  /** The reason is a rule, not just the lack of points. */
  rule: boolean;
  /** Warnings and narrator reviews it has, or would have if picked. */
  notes: IHybridIssue[];
  /** The staff may give it despite `why`. */
  grant?: boolean;
}

export function describeOffer(
  choice: ICitizenRaceChoice,
  result: IHybridResult,
  offer: IHybridOffer,
  book: IBuilderBook,
  staff = false
): IOfferState {
  const state = offerState(choice, result, offer, book);
  if (!staff || offer.bought || !state.why) return state;
  // What the character already holds would only be discarded.
  const { redundant } = splitStaffPurchases(
    {
      choice: toggleTrait(choice, offer.ref),
      ...book,
    },
    [offer.ref]
  );
  return { ...state, grant: redundant.length === 0 };
}

function offerState(
  choice: ICitizenRaceChoice,
  result: IHybridResult,
  offer: IHybridOffer,
  book: IBuilderBook
): IOfferState {
  const relevant = (issues: IHybridIssue[]) =>
    issues.filter(
      (i) =>
        (i.level === 'warning' || i.level === 'review') &&
        i.message.includes(`"${offer.ref.name}"`)
    );
  if (offer.bought) {
    return {
      ...(offer.blocked ? { why: offer.blocked } : {}),
      rule: !!offer.blocked,
      notes: relevant(result.issues),
    };
  }
  if (offer.blocked || offer.cost === null) {
    return { why: offer.blocked, rule: true, notes: [] };
  }
  const left = result.points - result.spent;
  const preview = evaluateChoice(
    {
      ...choice,
      hybridTraits: [...(choice.hybridTraits ?? []), offer.ref],
    },
    book
  );
  const known = new Set(result.issues.map((i) => i.message));
  const added = preview.issues.filter((i) => !known.has(i.message));
  const notes = relevant(added);
  if (offer.cost > left) {
    return {
      why:
        left > 0
          ? `Custa ${pointsText(offer.cost)} e só resta ${left}.`
          : `Seus ${pointsText(result.points)} já foram gastos. Desmarque uma para trocar.`,
      rule: false,
      notes,
    };
  }
  const block = added.find((i) => i.level === 'block');
  return block
    ? { why: block.message, rule: true, notes }
    : { rule: false, notes };
}

/** The choice with one purchase added or removed. */
export function toggleTrait(
  choice: ICitizenRaceChoice,
  ref: ICitizenRaceTraitRef
): ICitizenRaceChoice {
  const key = matrixKey(ref);
  const picked = choice.hybridTraits ?? [];
  return {
    ...choice,
    hybridTraits: picked.some((r) => matrixKey(r) === key)
      ? picked.filter((r) => matrixKey(r) !== key)
      : [...picked, ref],
  };
}

export const plainIssue = (message: string) => {
  const text = message.replace(`${REVIEW_PREFIX} `, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const PART_OF: Record<Exclude<THybridStep, 'opcoes'>, TBuilderPart> = {
  origens: 'origens',
  subraca: 'origens',
  linhagem: 'origens',
  sangue: 'sangue',
  heranca: 'heranca',
};

const LEVEL_ORDER: Record<THybridLevel, number> = {
  block: 0,
  incomplete: 1,
  warning: 2,
  review: 3,
};

/** Everything to solve or to know, worst first, with the part that fixes it. */
export function builderNotes(
  result: IHybridResult,
  rows: IHybridRow[],
  picks: readonly string[],
  staffSpeed?: ISpeedSpec | null,
  staff = false
): IBuilderNote[] {
  const chosen = result.origins.some((o) => o.dominant);
  const speed = hybridSpeedIssue(result, rows, staffSpeed);
  const partOf = (issue: IHybridIssue): TBuilderPart => {
    const about = (t: IHybridResult['traits'][number]) =>
      issue.message.includes(`"${t.ref.name}"`);
    // What the staff solves in its own part.
    if (
      staff &&
      (issue.message === NO_WALKING_SPEED_MESSAGE ||
        result.traits.some(
          (t) =>
            about(t) &&
            ((issue.level === 'review' && t.pendingAnatomy) ||
              (issue.step === 'opcoes' && t.via === 'staff'))
        ))
    ) {
      return 'concessoes';
    }
    if (issue.step !== 'opcoes') return PART_OF[issue.step];
    return result.traits.some(
      (t) =>
        t.via === 'strongBlood' && issue.message.includes(`"${t.ref.name}"`)
    )
      ? 'sangue'
      : 'heranca';
  };
  const notes: IBuilderNote[] = [...result.issues, ...(speed ? [speed] : [])]
    // Unspent points mean nothing before there is anything to buy.
    .filter(
      (i) =>
        !(
          result.spent < result.points &&
          /^Sobram? \d/.test(i.message) &&
          (result.origins.length < 2 || !chosen)
        )
    )
    .map((i) => ({
      level: i.level,
      text: plainIssue(i.message),
      part: partOf(i),
    }));
  if (isBloodReady(result)) {
    const missing = hybridBonus(result).free.filter((_, i) => !picks[i]).length;
    if (missing > 0) {
      notes.push({
        level: 'incomplete',
        text: `Distribua ${pointsText(missing)} de atributo.`,
        part: 'atributos',
      });
    }
  }
  return notes.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}

/** Which parts of the trail have nothing missing or blocked. */
export function doneParts(
  result: IHybridResult,
  notes: IBuilderNote[]
): Record<TBuilderPart, boolean> {
  const bad = (part: TBuilderPart) =>
    notes.some(
      (n) =>
        n.part === part && (n.level === 'incomplete' || n.level === 'block')
    );
  const origens = !bad('origens');
  const chosen = result.origins.some((o) => o.dominant);
  const sangue = chosen && !bad('sangue');
  const heranca = chosen && origens && !bad('heranca');
  const atributos =
    isBloodReady(result) && !bad('atributos') && origens && !bad('sangue');
  // Optional: marked only once it holds something.
  const concessoes =
    !bad('concessoes') && result.traits.some((t) => t.via === 'staff');
  return {
    origens,
    sangue,
    heranca,
    concessoes,
    atributos,
    resumo: origens && sangue && heranca && atributos && !bad('concessoes'),
  };
}
