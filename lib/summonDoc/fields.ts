/**
 * One table cell each: what an activation, a cost, a limit or a measure says.
 * What a reader cannot take returns null, and the caller reports it.
 */
import type {
  ISummonCost,
  ISummonDuration,
  ISummonLimit,
  TSummonActor,
} from '../../db/summons/summon';
import type { IKitActivation } from '../../db/classes/classKit.d';
import { classifyActivation } from '../classDoc/activation';
import { LIMIT_PERIODS } from '../classDoc/limits';
import { fold, stripParens } from '../raceDoc/text';
import { translateFormula, type IFormulaNames } from './formulas';

const NEGATION =
  /^(?:nenhum|nenhuma|nenhuns|nenhumas|nao aplicavel|nao se aplica|ainda nao)\b/;
const ONLY_NEGATION =
  /^(?:nenhum|nenhuma|nenhuns|nenhumas|nao aplicavel|nao se aplica|ainda nao(?: (?:fornecid|definid|informad)[oa])?) ?\.?$/;

/** The cell is empty, a dash or only a negation: there is nothing to keep. */
export const isAbsent = (text: string) => {
  const folded = fold(text);
  return !folded || /^[-–—]+$/.test(folded) || ONLY_NEGATION.test(folded);
};

/** A negation followed by something else, which must not be lost. */
export const isNegation = (text: string) =>
  !isAbsent(text) && NEGATION.test(fold(text));

/** Separators left over at the start of a sentence's tail. */
export const tailOf = (text: string) => {
  let from = 0;
  while (from < text.length && ' ;,.:-–—'.includes(text[from])) from += 1;
  return text.slice(from).trim();
};

const PARENS = /\(([^()]*)\)/g;
const ACTOR =
  /^(?:(?:do|da) )?(invocador|criatura|invocacao|espirito)(?![a-z])/;
const TWO_ACTORS =
  /\b(?:ou|e) (?:(?:o|a) )?(?:invocador|criatura|invocacao|espirito)\b/;
const ACTIVATION_WORDS =
  /\b(?:acao (?:padrao|bonus|completa|combinada)|reacao|movimentacao|passiva|(?:ativacao )?(?:condicional|livre|narrativa)|ou|e)\b|[\s+/().]/g;

/** `partial` = the cell says more than the activation that was read. */
export function readActivation(label: string): {
  activations: IKitActivation[];
  activationMode?: 'or' | 'and';
  actor?: TSummonActor;
  partial: boolean;
} | null {
  let actor: TSummonActor | undefined;
  let partial = false;
  const bare = label
    .replace(PARENS, (group, inside: string) => {
      const text = fold(inside);
      const who = ACTOR.exec(text);
      // "invocador ou criatura" does not say who: nothing is guessed.
      if (!who || TWO_ACTORS.test(text)) return group;
      actor ??= who[1] === 'invocador' ? 'summoner' : 'summon';
      if (who[0] !== text) partial = true;
      return '';
    })
    .replace(/\s+/g, ' ')
    .replace(/ ;/g, ';')
    .trim();
  const head = bare.split(';')[0].trim();
  for (const candidate of [bare, head, stripParens(head)]) {
    const found = classifyActivation(candidate);
    if ('reason' in found || !found.activations) continue;
    const extra = fold(candidate).replace(ACTIVATION_WORDS, '');
    return {
      activations: found.activations,
      ...(found.activationMode ? { activationMode: found.activationMode } : {}),
      ...(actor ? { actor } : {}),
      partial: partial || candidate !== bare || !!extra,
    };
  }
  return null;
}

const RESOURCE = /\b(MP|PC|PM)\b/i;

/** `complete` is false when the amount could not be read. */
export function readCost(
  value: string,
  names: IFormulaNames
): { cost: ISummonCost; complete: boolean } | null {
  const found = RESOURCE.exec(value);
  if (!found) return null;
  const resource = found[1].toUpperCase();
  const amount = translateFormula(value.slice(0, found.index).trim(), names);
  if (!amount.ok) {
    return { cost: { resource, text: value }, complete: false };
  }
  const rest = tailOf(value.slice(found.index + found[0].length));
  return {
    cost: {
      resource,
      amount: amount.formula,
      ...(rest && fold(rest) !== 'do invocador' ? { text: rest } : {}),
    },
    complete: true,
  };
}

const PERIOD_NAMES = new Map<string, ISummonLimit['per']>([
  ...Object.entries(LIMIT_PERIODS).map(
    ([per, words]) =>
      [fold(words).replace(/^(?:por|no) /, ''), per] as [
        string,
        ISummonLimit['per'],
      ]
  ),
  ['turno proprio', 'own-turn'],
  ['proprio turno', 'own-turn'],
]);

/** "1/turno próprio", "2 vezes por combate", "1 utilização por X (máximo …)". */
export function readLimit(value: string): ISummonLimit | null {
  const found =
    /^(\d{1,4}) *(?:(?:vez(?:es)?|usos?|utiliza(?:ção|ções)|ativa(?:ção|ções))? *(\/|por |a cada ))(.+)$/i.exec(
      value
    );
  if (!found) return null;
  const [, max, joint, tail] = found;
  const open = tail.indexOf('(');
  const close = tail.trimEnd().endsWith(')');
  const extra =
    open > 0 && close
      ? tail
          .slice(open + 1)
          .trimEnd()
          .slice(0, -1)
      : '';
  const period = (extra ? tail.slice(0, open) : tail).trim();
  const known = PERIOD_NAMES.get(
    fold(period)
      .replace(/\.$/, '')
      // The turn of the summoner is the default; the creature's is not.
      .replace(/ do invocador$/, '')
  );
  if (known) {
    return { max, per: known, ...(extra ? { reset: extra } : {}) };
  }
  return {
    max,
    per: 'custom',
    label: `${/^a cada/i.test(joint) ? 'a cada' : 'por'} ${period}`,
    ...(extra ? { reset: extra } : {}),
  };
}

const METERS = /(?<![\d,.])(\d{1,5}(?:[.,]\d{1,2})?) ?m(?![\p{L}\d])/gu;

/** The one distance in meters of a text; null with none or several. */
export function metersOf(value: string): string | null {
  const found = [...value.matchAll(METERS)];
  return found.length === 1 ? found[0][1] : null;
}

const UNITS: [RegExp, ISummonDuration['unit']][] = [
  [/^(?:rodadas?|turnos?)\b/, 'round'],
  [/^minutos?\b/, 'minute'],
  [/^horas?\b/, 'hour'],
  [/^dias?\b/, 'day'],
];

export function readDuration(value: string): ISummonDuration {
  const found = /^(\d{1,5}) +([^\s;,.]+)/.exec(value);
  const unit = found && UNITS.find(([r]) => r.test(fold(found[2])))?.[1];
  if (!found || !unit) return { unit: 'custom', note: value };
  const rest = tailOf(value.slice(found[0].length));
  return { formula: found[1], unit, ...(rest ? { note: rest } : {}) };
}
