/** Attribute and statistic tables into one form's sheet. */
import type { ISummonSheet, TSpeedMode } from '../../db/summons/summon';
import { fold } from '../raceDoc/text';
import { modifierOf, type AttributeKey } from '../stats';
import { isAbsent, isNegation, tailOf } from './fields';
import { ATTRIBUTE_NAMES, translateFormula } from './formulas';
import {
  columnOf,
  MESSAGES,
  onceIn,
  rowsOf,
  type IContext,
  type TTable,
} from './tables';

const KEYS: Record<string, AttributeKey> = {
  for: 'str',
  des: 'dex',
  con: 'con',
  int: 'int',
  sab: 'wis',
  car: 'cha',
};

/** "força", "for" or "força (for)", and nothing else. */
const attributeOf = (text: string): AttributeKey | undefined => {
  const [, word, short] =
    /^([a-z]*) *(?:\( *(for|des|con|int|sab|car) *\))?$/.exec(text.trim()) ??
    [];
  const name = word ? ATTRIBUTE_NAMES[word] : short;
  return name && (!short || short === name) ? KEYS[name] : undefined;
};

export function readAttributes(
  table: TTable,
  sheet: Partial<ISummonSheet>,
  section: string,
  { report, names }: IContext
) {
  const valueAt = columnOf(table, 'valor', 1);
  const modifierAt = columnOf(table, 'mod');
  const once = onceIn(report, section);
  for (const row of table.rows) {
    const [label = ''] = row;
    const value = row[valueAt] ?? '';
    const modifier = row[modifierAt] ?? '';
    const line = `${label}: ${value}`;
    const attribute = attributeOf(fold(label));
    if (!attribute) {
      report.add(section, MESSAGES.row, row.join(' | '));
      continue;
    }
    const written = /^[+\-−–]?\d{1,3}$/.exec(modifier)?.[0];
    const read = isAbsent(value) ? null : translateFormula(value, names);
    const number = !!read?.ok && /^\d{1,3}$/.test(read.formula);
    const first = once(
      attribute,
      isAbsent(modifier) ? line : `${line} (${modifier})`
    );
    if (!first) continue;
    if (!isAbsent(modifier) && !(written && number)) {
      report.add(
        section,
        'O modificador escrito não foi importado; o cadastro calcula o modificador pelo valor.',
        `${label}: ${modifier}`
      );
    }
    if (!read) continue;
    if (!read.ok) {
      report.add(section, MESSAGES.formula, `${line} (${read.reason})`);
      continue;
    }
    sheet.stats = { ...sheet.stats, [attribute]: read.formula };

    if (written && number) {
      const expected = modifierOf(Number(read.formula));
      if (Number(written.replace(/[−–]/, '-')) !== expected) {
        report.add(
          section,
          'O modificador escrito não bate com o valor; o cadastro calcula o modificador pelo valor.',
          `${label}: ${value} com modificador ${modifier}`
        );
      }
    }
  }
}

const SPEEDS: [RegExp, TSpeedMode][] = [
  [/^deslocamento(?: terrestre| base)?$/, 'walk'],
  [/^deslocamento (?:de |em )?vo[oa]/, 'fly'],
  [/^deslocamento (?:de |em )?(?:natacao|nado)/, 'swim'],
  [/^deslocamento (?:de |em )?escalada/, 'climb'],
  [/^deslocamento (?:de |em )?escavacao/, 'burrow'],
];

const DEFENSES = [
  [/^resistencias?(?: a dano)?$/, 'resistances'],
  [/^vulnerabilidades?(?: a dano)?$/, 'vulnerabilities'],
  [/^imunidades?(?: a dano)?$/, 'damageImmunities'],
  [/^imunidades? a condic/, 'conditionImmunities'],
] as const;

const SENSES = [
  [/^visao no escuro:? (\d{1,4}) ?m?$/, 'darkvision'],
  [/^(?:visao|percepcao) as cegas:? (\d{1,4}) ?m?$/, 'blindsight'],
  [
    /^(?:sentido sismico|percepcao de tremores):? (\d{1,4}) ?m?$/,
    'tremorsense',
  ],
  [/^visao verdadeira:? (\d{1,4}) ?m?$/, 'truesight'],
  [/^percepcao passiva:? (\d{1,4})$/, 'passivePerception'],
] as const;

/** "DES e CON" → the attributes; null when a part is something else. */
function attributesIn(value: string): AttributeKey[] | null {
  const parts = fold(value)
    .replace(/\.$/, '')
    .split(/,| e |\/|\+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const found = parts.map(attributeOf);
  return found.every((a) => a !== undefined) ? found : null;
}

export interface IStats {
  turn?: string;
}

export function readStats(
  table: TTable,
  sheet: Partial<ISummonSheet>,
  section: string,
  { report, names }: IContext
): IStats {
  const out: IStats = {};
  const rows = rowsOf(table);
  const warn = (message: string, text: string) =>
    report.add(section, message, text);
  const once = onceIn(report, section);
  /** The identity table may have said it already. */
  const free = (field: 'size' | 'area', line: string) => {
    if (sheet[field] === undefined) return true;
    warn(MESSAGES.repeated, line);
    return false;
  };

  for (const { label, key, value, line } of rows) {
    if (isAbsent(value)) continue;
    const folded = fold(value).replace(/\.$/, '');
    const speed = SPEEDS.find(([r]) => r.test(key))?.[1];
    const defense = DEFENSES.find(([r]) => r.test(key))?.[1];
    // Only the free text fields can keep "Nenhum …, mas …" as written.
    if (
      isNegation(value) &&
      !/^(?:iniciativa|idiomas?$|tamanho|area)/.test(key)
    ) {
      warn(MESSAGES.negation, line);
      continue;
    }

    if (/^nivel (?:de |do )?vinculo/.test(key)) {
      // This is what `nivel` means in a formula; anything else is said.
      const owners = ['invocador', 'personagem', 'classe'];
      if (names.className) owners.push(fold(names.className));
      const bond = folded.replace(/ que possui o (?:pacto|laco|vinculo)$/, '');
      if (
        !owners.some((o) =>
          [`nivel atual do ${o}`, `nivel atual da ${o}`].includes(bond)
        )
      ) {
        warn(MESSAGES.row, line);
      }
    } else if (/^proficiencia/.test(key)) {
      if (folded !== 'bonus de proficiencia do invocador') {
        warn(MESSAGES.row, line);
      }
    } else if (
      /^(?:pv|pontos de vida|ca|classe de armadura)\b/.test(key) &&
      !/temporari|recupera|regenera|bonus/.test(key)
    ) {
      const stat = /^(?:pv|pontos)/.test(key) ? 'hp' : 'ac';
      if (!once(stat, line)) continue;
      const read = translateFormula(value, names);
      if (read.ok) sheet[stat] = { formula: read.formula };
      else warn(MESSAGES.formula, `${line} (${read.reason})`);
    } else if (/^dado de vida/.test(key)) {
      if (!/^nao utiliza(?: dado de vida)?$/.test(folded)) {
        warn(MESSAGES.row, line);
      }
    } else if (speed) {
      if (!once(speed, line)) continue;
      const meters = /^(\d{1,5}(?:[.,]\d{1,2})?) ?m\b/.exec(value);
      const read = meters ? null : translateFormula(value, names, false);
      if (meters) {
        const rest = tailOf(value.slice(meters[0].length));
        const before = sheet.speed?.note;
        // The note is one for every mode: each says which it is about.
        const said = speed === 'walk' && !before ? rest : `${label}: ${rest}`;
        sheet.speed = {
          ...sheet.speed,
          [speed]: meters[1],
          ...(rest ? { note: before ? `${before}; ${said}` : said } : {}),
        };
      } else if (read?.ok) {
        sheet.speed = { ...sheet.speed, [speed]: read.formula };
      } else warn(MESSAGES.formula, line);
    } else if (key === 'salvaguardas proficientes') {
      if (!once('savingThrows', line)) continue;
      const found = attributesIn(value);
      if (!found) {
        warn(MESSAGES.value, line);
        continue;
      }
      sheet.savingThrows = [...new Set(found)].map((attribute) => {
        const short = Object.keys(KEYS).find((k) => KEYS[k] === attribute);
        return {
          attribute,
          formula: `mod_${short}_criatura + proficiencia`,
        };
      });
    } else if (key === 'salvaguardas sem proficiencia') {
      const found = attributesIn(value);
      const proficient = attributesIn(
        rows.find((r) => r.key === 'salvaguardas proficientes')?.value ?? ''
      );
      if (!found || found.some((a) => proficient?.includes(a))) {
        warn(MESSAGES.value, line);
      }
    } else if (/^pericias/.test(key)) {
      for (const part of value.replace(/\.$/, '').split(/[,;]/)) {
        const found = /^([^+:\d]+?)(?::| (?=\+))(.+)$/.exec(part.trim());
        const read = found
          ? translateFormula(found[2].trim().replace(/^\+/, ''), names)
          : null;
        if (found && read?.ok) {
          sheet.skills = [
            ...(sheet.skills ?? []),
            { name: found[1].trim(), formula: read.formula },
          ];
        } else if (part.trim())
          warn(MESSAGES.value, `Perícias: ${part.trim()}`);
      }
    } else if (/^iniciativa/.test(key)) {
      if (once('turn', line)) out.turn = value;
    } else if (/^idiomas?$/.test(key)) {
      if (once('languages', line)) sheet.languages = [value];
    } else if (defense) {
      if (!once(defense, line)) continue;
      sheet.defenses = {
        ...sheet.defenses,
        [defense]: value
          .replace(/\.$/, '')
          .split(/[,;]/)
          .map((v) => v.trim())
          .filter(Boolean),
      };
    } else if (/^(?:sentidos|visao no escuro|percepcao passiva)/.test(key)) {
      const parts = (key.startsWith('sentidos') ? folded : `${key} ${folded}`)
        .split(/[,;]/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of parts) {
        const sense = SENSES.map(([r, name]) => ({
          found: r.exec(part),
          name,
        })).find((s) => s.found);
        if (sense?.found) {
          if (!once(sense.name, line)) continue;
          sheet.senses = {
            ...sheet.senses,
            [sense.name]: Number(sense.found[1]),
          };
        } else warn(MESSAGES.value, line);
      }
    } else if (/^tamanho/.test(key)) {
      if (free('size', line)) sheet.size = value;
    } else if (/^area/.test(key)) {
      if (free('area', line)) sheet.area = value;
    } else {
      warn(MESSAGES.row, line);
    }
  }
  return out;
}
