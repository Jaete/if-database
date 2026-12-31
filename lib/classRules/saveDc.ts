/** Whether a power is resolved against its archetype's save DC, from its text. */

import type { IKitPower } from '../../db/classes/classKit.d';
import { plainOf } from '../gameText/plain';

const dcText = (power: IKitPower) =>
  [
    power.summary ?? '',
    power.description,
    ...(power.tables ?? []).flatMap((t) => t.rows.flat()),
  ]
    // Marks must not hide a wording ("Falha em **DES**").
    .map((text) => plainOf(text))
    .join('\n');

const ATTR = '(?:FOR|DES|CON|INT|SAB|CAR)';

/** Wordings that only a save against the class DC uses. */
const SAVE_TEXT = new RegExp(
  [
    '\\bcontra CD\\b',
    '\\bCD d[eo] (?:criador|Elemental)\\b',
    `[Rr]esistência de ${ATTR}\\b`,
    `\\b${ATTR}\\s*[;:,]\\s*falha`,
    `[Ff]alhar(?:em)? (?:no teste de|em) ${ATTR}\\b`,
    `[Ff]alh(?:a|am|em|ar|arem) ${ATTR}\\b`,
  ].join('|')
);

const DC_FORMULA = new RegExp(
  `8\\s*\\+\\s*(?:bônus de )?proficiência\\s*\\+\\s*(?:modificador de )?(${ATTR}(?:\\s*ou\\s*${ATTR})?)`,
  'g'
);

/**
 * Whether the archetype's DC is the one this power is resolved against. The
 * kit's own mark wins; without it, only unambiguous wordings count. A text
 * with a formula of another attribute speaks for itself.
 */
export function usesArchetypeDc(power: IKitPower, dcLine: string): boolean {
  const text = dcText(power);
  const foreign = [...text.matchAll(DC_FORMULA)].some(([, attrs]) =>
    attrs.split(/\s*ou\s*/).some((abbr) => !dcLine.includes(abbr))
  );
  return !foreign && (power.usesDc ?? SAVE_TEXT.test(text));
}

/** The wordings of a power's text that weigh on `usesArchetypeDc`. */
export function saveDcWordings(power: IKitPower): string[] {
  const text = dcText(power);
  return [SAVE_TEXT, DC_FORMULA].flatMap((re) =>
    [...text.matchAll(new RegExp(re.source, 'g'))].map((m) => m[0])
  );
}
