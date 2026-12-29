/** The tables of the pact and of each ability, and the texts that follow. */
import type {
  ISummoning,
  ISummonPower,
  ISummonUsage,
  ISummonValue,
  TSummonActor,
  TSummonSection,
} from '../../db/summons/summon';
import { fold } from '../raceDoc/text';
import {
  isAbsent,
  isNegation,
  metersOf,
  readActivation,
  readCost,
  readDuration,
  readLimit,
  tailOf,
} from './fields';
import { translateFormula } from './formulas';
import {
  MESSAGES,
  onceIn,
  rowsOf,
  type IContext,
  type IRow,
  type TTable,
} from './tables';

/** What the labelled paragraphs around a table say. */
export interface ITexts {
  summary: string[];
  description: string[];
  example: string[];
  origin: string[];
}

const SPENDS_NOTHING = ['conditional', 'free', 'passive'];

/** The rows a pact and an ability have in common. */
function readUsage(
  row: IRow,
  usage: ISummonUsage & { actor?: TSummonActor },
  section: string,
  { report, names }: IContext,
  once: ReturnType<typeof onceIn>
): boolean {
  const { key, value, line } = row;
  if (key === 'ativacao') {
    if (!once('activation', line)) return true;
    const found = readActivation(value);
    if (!found) {
      report.add(section, MESSAGES.value, line);
      return true;
    }
    const { partial, ...read } = found;
    Object.assign(usage, read);
    if (partial) report.add(section, MESSAGES.partial, line);
  } else if (/^(?:gatilho|janela)/.test(key)) {
    if (once('trigger', line)) usage.trigger = value;
  } else if (/^custo/.test(key)) {
    if (isNegation(value)) {
      report.add(section, MESSAGES.negation, line);
      return true;
    }
    const found = readCost(value, names);
    if (found) usage.costs = [...(usage.costs ?? []), found.cost];
    if (!found?.complete) report.add(section, MESSAGES.value, line);
  } else return false;
  return true;
}

const measure = (value: string) => {
  const meters = metersOf(value);
  if (!meters) return { note: value };
  return {
    formula: meters,
    ...(value === `${meters} m` ? {} : { note: value }),
  };
};

export function readSummoning(
  table: TTable,
  section: string,
  context: IContext
): ISummoning {
  const { report } = context;
  const out: ISummoning & { actor?: TSummonActor } = {};
  const once = onceIn(report, section);
  for (const row of rowsOf(table)) {
    const { key, value, line } = row;
    // "0 MP" and "Nenhum" differ: a cost of zero is written down.
    if (isAbsent(value) || readUsage(row, out, section, context, once)) {
      // A pact has no "who acts": only the summoner goes without saying.
      if (key === 'ativacao' && out.actor === 'summon') {
        // A partial reading has already quoted the line.
        if (!readActivation(value)?.partial) {
          report.add(section, MESSAGES.partial, line);
        }
        delete out.actor;
      }
      continue;
    }
    if (/^(?:alcance|onde)/.test(key)) {
      if (once('castRange', line)) out.castRange = measure(value);
    } else if (/^distancia/.test(key)) {
      if (once('maxDistance', line)) out.maxDistance = measure(value);
    } else if (/^duracao/.test(key)) {
      if (once('duration', line)) out.duration = readDuration(value);
    } else if (/^limite/.test(key)) {
      const count = /^(\d{1,4}) +(.*)$/.exec(value);
      const limit = /ativ[oa]/.test(fold(value)) ? null : readLimit(value);
      if (limit) out.limits = [...(out.limits ?? []), limit];
      else if (count) {
        if (!once('activeLimit', line)) continue;
        out.activeLimit = { formula: count[1], note: count[2] };
      } else report.add(section, MESSAGES.value, line);
    } else if (/^requisitos?/.test(key)) {
      if (once('requirements', line)) out.requirements = value;
    } else if (/^(?:termino|encerra)/.test(key)) {
      if (once('endsWhen', line)) out.endsWhen = value;
    } else if (/^dispensa/.test(key)) {
      if (once('dismissal', line)) out.dismissal = value;
    } else report.add(section, MESSAGES.row, line);
  }
  delete out.actor;
  return out;
}

export interface IAbility {
  power: ISummonPower;
  /** "Origem:", which says whose the ability is. */
  origin: string;
}

export function readAbility(
  table: TTable,
  name: string,
  section: string,
  context: IContext,
  /** Who acts when the sheet does not say; without it the sheet is asked. */
  defaultActor?: TSummonActor
): ISummonPower {
  const { report, names } = context;
  const usage: ISummonUsage & {
    actor?: TSummonActor;
    target?: string;
    duration?: string;
    requirements?: string;
  } = {};
  const ranges: IRow[] = [];
  const values: ISummonValue[] = [];
  const once = onceIn(report, section);

  for (const row of rowsOf(table)) {
    const { key, label, value, line } = row;
    if (isAbsent(value) || readUsage(row, usage, section, context, once)) {
      continue;
    }
    if (/^limite/.test(key)) {
      const limit = readLimit(value);
      if (limit) usage.limits = [...(usage.limits ?? []), limit];
      else report.add(section, MESSAGES.value, line);
    } else if (/^alcance/.test(key)) {
      ranges.push(row);
    } else if (/^alvo/.test(key)) {
      if (once('target', line)) usage.target = value;
    } else if (/^duracao/.test(key)) {
      if (once('duration', line)) usage.duration = value;
    } else if (/^requisitos?/.test(key)) {
      if (once('requirements', line)) usage.requirements = value;
    } else if (/^deslocamento/.test(key)) {
      const found = /^(?:até )?(\d{1,5}(?:[.,]\d{1,2})?) ?m\b/i.exec(value);
      if (!found) {
        report.add(section, MESSAGES.value, line);
        continue;
      }
      const rest = tailOf(value.slice(found[0].length));
      values.push({
        label: rest ? `${label} (${rest})` : label,
        formula: found[1],
        unit: 'm',
      });
    } else if (/^(?:reducao de dano|dano|cura|bonus de ca)\b/.test(key)) {
      const read = translateFormula(
        value.replace(/,? *em valor fixo\.?$/i, ''),
        names,
        false
      );
      if (read.ok) values.push({ label, formula: read.formula });
      else {
        report.add(section, MESSAGES.formula, `${line} (${read.reason})`);
      }
    } else report.add(section, MESSAGES.row, line);
  }

  const kinds = (usage.activations ?? []).map((a) => a.kind);
  const spendsNothing =
    !!kinds.length && kinds.every((k) => SPENDS_NOTHING.includes(k));
  const actor: TSummonActor =
    usage.actor ?? (spendsNothing ? 'none' : (defaultActor ?? 'none'));
  if (!usage.actor && !spendsNothing && !defaultActor) {
    report.add(
      section,
      'O documento não diz quem gasta a ação: confira "quem age" e a seção da habilidade.',
      name
    );
  }
  let place: TSummonSection = 'trait';
  if (!spendsNothing) {
    if (/^comando\b/.test(fold(name)) || actor === 'summoner') {
      place = 'command';
    } else if (actor === 'summon') {
      place = kinds.includes('reaction')
        ? 'reaction'
        : kinds.includes('bonus')
          ? 'bonusAction'
          : 'action';
    }
  }

  // A qualified label ("Alcance de …") says which reach it is: it stays.
  const range =
    ranges.length === 1 && ranges[0].key === 'alcance'
      ? ranges[0].value
      : ranges.map((r) => r.line).join('; ');
  return {
    ...usage,
    id: '',
    name,
    section: place,
    actor,
    ...(range ? { range } : {}),
    ...(values.length ? { values } : {}),
  };
}

const SENTENCE = /(?<=[.!?]) +(?=\p{Lu})/u;

export const sentencesOf = (text: string) =>
  text
    .split('\n')
    .flatMap((line) => line.split(SENTENCE))
    .filter(Boolean);

/** Sentences of the pact that also answer a field of their own. */
const PACT_SENTENCES = [
  ['endsWhen', /\b(?:termina|encerra-se|se encerra) se\b/],
  ['dismissal', /\bdispensa-l[ao] voluntariamente\b|^(?:para )?dispensar\b/],
  ['afterDismissal', /\bbanid[ao]\b/],
  ['afterDefeat', /\bderrota a 0 pv\b|\b0 pv impede\b/],
] as const;

export function fillFromPact(summoning: ISummoning, description: string) {
  const sentences = sentencesOf(description);
  for (const [field, pattern] of PACT_SENTENCES) {
    const text = sentences.filter((s) => pattern.test(fold(s))).join(' ');
    if (!text) continue;
    if (field === 'endsWhen' || field === 'dismissal') {
      summoning[field] ??= text;
    } else {
      summoning.resummon = { [field]: text, ...summoning.resummon };
    }
  }
}
