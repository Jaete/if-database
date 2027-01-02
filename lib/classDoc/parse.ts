import type {
  IClassKit,
  IKitArchetype,
  IKitLevel,
  IKitPower,
  IKitTable,
} from '../../db/classes/classKit.d';
import { clean, fold, slugify } from '../raceDoc/text';
import { isCompact, parseCompact } from './compact';
import { isFlat, parseFlat } from './flat';
import { tableOf, type IBlock, type ISection } from './lines';
import {
  applyFields,
  parseCosts,
  readPower,
  typeFromText,
  type IPowerText,
} from './powers';
import { isRecords, parseRecords } from './records';
import { isTabular, parseTabular } from './tabular';
import { isTitled, parseTitled } from './titled';
import type { IClassDocIssue } from './types';

const UNSETTLED = /conferir/i;

export interface IParseContext {
  kit: IClassKit;
  issues: IClassDocIssue[];
  used: Set<number>;
  ignored: Map<number, string>;
  /** name (folded) → image URL, from the media table. */
  media: Map<string, string>;
  /** Extra headings (from the overlay) whose powers are base abilities. */
  baseSections?: string[];
  /** "Ativação" column or line of a power, classified instead of `type`. */
  activationLabels: Map<IKitPower, string>;
  /** name (folded) → image URL, from inline images. */
  inline: Map<string, string>;
  /** Overview rows, by folded archetype name. */
  overview: Map<
    string,
    { index: string; name: string; roles: string[]; availability: string }
  >;
}

export const imageOf = (name: string, url: string) => ({
  sourceUrl: url,
  url,
  alt: name,
});

export const take = (ctx: IParseContext, block: IBlock) =>
  block.lines.forEach((i) => ctx.used.add(i));

export const skip = (ctx: IParseContext, lines: number[], reason: string) =>
  lines.forEach((i) => ctx.ignored.set(i, reason));

export const textOf = (block: IBlock) => clean(block.raw.join(' '));

const NUMBERED = /^\s*\d{1,3}[.)]\s/;

/** A note keeps the line breaks that carry its tables and lists. */
export function noteTextOf(block: IBlock): string {
  const perLine = block.kind === 'table' || block.kind === 'bullets';
  const numbered = NUMBERED.test(block.raw[0]);
  if (!perLine && !numbered) return textOf(block);
  // Lines that only wrap a numbered item stay with it.
  const groups: string[][] = [];
  for (const line of block.raw) {
    if (perLine || NUMBERED.test(line)) groups.push([line]);
    else groups[groups.length - 1].push(line);
  }
  return groups
    .map((lines) => {
      // The indent is what makes a sublist.
      const indent = /^ */.exec(lines[0])![0];
      return indent + clean(lines.join(' '));
    })
    .join('\n')
    .trim();
}

export const error = (
  ctx: IParseContext,
  where: string,
  message: string,
  line?: number
) => ctx.issues.push({ level: 'error', where, message, line });

/** Staff only: editorial control, never a rule of the game. */
export const note = (ctx: IParseContext, section: string, block: IBlock) => {
  ctx.kit.notes.push({ section, text: noteTextOf(block) });
  take(ctx, block);
};

const EDITORIAL_ONLY = /não publicar|nota editorial/i;

/**
 * Loose prose of a public section is something the player has to read: it goes
 * to the visible class rules, literally. Anything else stays with the staff.
 */
export const rule = (ctx: IParseContext, section: string, block: IBlock) => {
  const prose = block.kind === 'p' || block.kind === 'bullets';
  if (!prose || EDITORIAL_ONLY.test(textOf(block))) {
    note(ctx, section, block);
    return;
  }
  ctx.kit.sharedRules.push(
    ...(block.kind === 'bullets'
      ? block.raw.map((line) => clean(line.replace(/^ *- /, '')))
      : [textOf(block)])
  );
  take(ctx, block);
};

const splitRoles = (text: string) =>
  text
    .split(/[·•]/)
    .map((role) => role.trim())
    .filter((role) => role && role !== '—');

/** The labelled activation also fills `type`, when the layout gave none. */
export function labelActivation(
  ctx: IParseContext,
  power: IKitPower,
  label: string | undefined
) {
  const text = clean(label ?? '').replace(/\.$/, '');
  if (!text || text === '—') return;
  ctx.activationLabels.set(power, text);
  power.type ??= text;
}

/** A table row as folded column → cell. */
const recordOf = (head: string[], cells: string[]) =>
  Object.fromEntries(head.map((h, i) => [fold(h), cells[i]]));

// ── Front matter and class header ────────────────────────

export function preamble(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    const first = block.raw[0];
    const version = first.match(/^\*\*Versão:\*\* *(\S+)/);
    if (version) {
      ctx.kit.docVersion = version[1];
      block.lines.slice(0, 1).forEach((i) => ctx.used.add(i));
      skip(ctx, block.lines.slice(1), 'dados administrativos do documento');
    } else if (block.kind === 'quote') {
      const text = clean(
        block.raw.map((l) => l.replace(/^ *> ?/, '')).join(' ')
      );
      ctx.kit.notes.push({ section: 'nota-editorial', text });
      take(ctx, block);
    } else if (block.kind === 'image') {
      const image = first.match(/^!\[([^\]]*)\]\(([^)]+)\)/);
      if (!image) continue;
      ctx.inline.set('capa', image[2]);
      take(ctx, block);
    } else {
      skip(ctx, block.lines, 'cabeçalho do documento');
    }
  }
}

export function classHeader(ctx: IParseContext, section: ISection) {
  // "MAGO BRANCO" → "Mago Branco"; the linking words stay small.
  ctx.kit.name = section.title
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .map((word, i) =>
      i && /^d(?:[aeo]s?)$/.test(word)
        ? word
        : word.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'))
    )
    .join(' ');
  ctx.kit.slug = slugify(section.title);
  ctx.used.add(section.line);
  const [head, ...rest] = section.blocks;
  const parts = head.raw[0].split('|').map((p) => clean(p));
  ctx.kit.roles = splitRoles(parts[0] ?? '');
  ctx.kit.classType = parts[1];
  ctx.kit.resourceLabel = parts[2]?.replace(/^Recurso(?: principal)?: */, '');
  take(ctx, head);
  for (const block of rest) {
    // The selector art is a field of the class, not of the kit (see overlay).
    if (block.kind === 'image' && /^!\[Card\b/.test(block.raw[0])) {
      skip(ctx, block.lines, 'arte do card');
      continue;
    }
    if (block.kind !== 'p') continue;
    const text = textOf(block);
    if (text.startsWith('Identidade:')) {
      ctx.kit.identity = text.replace(/^Identidade: */, '');
    } else {
      ctx.kit.description.push(text);
    }
    take(ctx, block);
  }
}

/** Other spellings of the labels the class screen looks for. */
export const INFO_LABELS: Record<string, string> = {
  'Proficiência em armas': 'Proficiências em armas',
  'Proficiência em armaduras': 'Proficiências em armaduras',
  Armaduras: 'Proficiências em armaduras',
  'Armaduras e vestimentas': 'Proficiências em armaduras',
  Escudos: 'Proficiências em escudos',
};

/**
 * A joint "Armaduras e escudos" row, as the two rows other classes have. Only a
 * clause that starts with "escudos" is about shields.
 */
function splitShields([field, cell]: string[]): string[][] {
  if (field !== 'Armaduras e escudos') return [[field, cell]];
  const clauses = cell.split(/; */);
  const shields = clauses.find((c) => /^escudos /i.test(c));
  const armor = clauses.filter((c) => c !== shields).join('; ');
  const rows = [['Armaduras', armor]];
  if (shields) {
    const value = shields.replace(/^escudos /i, '');
    rows.push(['Escudos', value.charAt(0).toUpperCase() + value.slice(1)]);
  }
  return rows;
}

export function info(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      rule(ctx, section.title, block);
      continue;
    }
    for (const [field, cell] of tableOf(block.raw).rows.flatMap(splitShields)) {
      const label = INFO_LABELS[field] ?? field;
      // "(R)" marks a reconstructed value for the staff, never the reader.
      const value = cell.replace(/ *\(R\)/g, '');
      const pending = UNSETTLED.test(value) ? [`${label}: ${value}`] : [];
      ctx.kit.info.push({ label, value, pending });
      if (/^Dado de Vida/.test(label)) ctx.kit.hitDie = value;
      // A class that only spends Mana states its die under that name.
      if (/^Dado de (Energia|Mana)/.test(label)) ctx.kit.energyDie = value;
    }
    take(ctx, block);
  }
}

/** An empty cell of the progression table. */
const blank = (cell: string) => cell === '—' || cell === '-';

export function progression(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      rule(ctx, section.title, block);
      continue;
    }
    const { head, rows } = tableOf(block.raw);
    const column = (re: RegExp) => head.findIndex((h) => re.test(fold(h)));
    const at = {
      level: column(/^nivel/),
      // Also "Prof.".
      proficiency: column(/^prof/),
      picks: column(/^tecnicas/),
      archetype: column(/^arquetipo/),
      universal: column(/^desenvolvimento/),
      base: column(/^habilidades/),
    };
    if (Object.values(at).some((i) => i < 0)) {
      error(ctx, section.title, 'Colunas da progressão não reconhecidas.');
      return;
    }
    for (const row of rows) {
      const level = Number(row[at.level]);
      const universal = row[at.universal];
      const gains = universal.match(/^\+(\d+) atributos; (\d+) talento$/);
      const base = row[at.base];
      const pending: string[] = [];
      if (!blank(universal) && !gains) {
        pending.push(`Desenvolvimento universal: ${universal}`);
      }
      if (UNSETTLED.test(base)) pending.push(`Habilidades-base: ${base}`);
      const entry: IKitLevel = {
        level,
        techniquePicks: blank(row[at.picks]) ? 0 : Number(row[at.picks]),
        archetypeMilestone: !blank(row[at.archetype]),
        abilityScorePoints: gains ? Number(gains[1]) : 0,
        generalTalents: gains ? Number(gains[2]) : 0,
        status: pending.length ? 'pending' : 'draft',
        pending,
      };
      const proficiency = row[at.proficiency].match(/^\+(\d+)$/);
      if (proficiency) entry.proficiencyBonus = Number(proficiency[1]);
      if (!blank(base)) entry.baseAbilities = base;
      if (!level || Number.isNaN(entry.techniquePicks)) {
        error(ctx, section.title, `Linha inválida: ${row.join(' | ')}`);
      }
      ctx.kit.progression.push(entry);
    }
    take(ctx, block);
  }
}

function stances(ctx: IParseContext, section: ISection) {
  const unsettled: string[] = [];
  const prose: string[] = [];
  const add = ({ head, rows }: IKitTable) => {
    for (const [name, ...cells] of rows) {
      ctx.kit.stances.push({
        id: slugify(name),
        name,
        // One column per level range: each keeps its heading.
        summary:
          cells.length > 1
            ? cells.map((cell, i) => `${head[i + 1]}: ${cell}`).join(' ')
            : cells[0],
        status: 'draft',
        pending: [],
      });
    }
  };
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      add(tableOf(block.raw));
    } else if (block.kind === 'power') {
      // The stances are also a base ability, with this section as its text.
      const power = newPower(ctx, readPower(block.raw), 'base');
      ctx.kit.powers.push(power);
      power.tables?.forEach(add);
      prose.push(
        ...power.description
          .split('\n\n')
          .filter((p) => !p.startsWith('[[tabela:'))
      );
    } else {
      prose.push(textOf(block));
    }
    take(ctx, block);
  }
  const switching = prose.filter((p) => /altern|troca/i.test(p));
  const text = (switching.length ? switching : prose).join(' ');
  if (text) ctx.kit.stanceSwitch = { text };
  unsettled.push(...text.split(/(?<=\.) /).filter((s) => UNSETTLED.test(s)));
  if (unsettled.length) {
    for (const stance of ctx.kit.stances) {
      stance.pending.push(...unsettled);
      stance.status = 'pending';
    }
  }
}

// ── Base abilities ───────────────────────────────────────

interface IAbilityRow {
  level: number;
  type: string;
  cost: string;
  /** Every column, for the labelled ones past the first four. */
  fields: Record<string, string>;
}

type TBaseRows = Map<string, IAbilityRow>;

/** Extra columns of an ability table; its cost stays the fourth cell. */
function applyRow(ctx: IParseContext, power: IKitPower, row: IAbilityRow) {
  applyFields(power, { ...row.fields, custo: undefined });
  labelActivation(ctx, power, row.fields.ativacao);
}

function baseAbilities(
  ctx: IParseContext,
  section: ISection,
  table: TBaseRows
) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      const { head, rows } = tableOf(block.raw);
      if (fold(head[0]) !== 'nivel') continue;
      for (const cells of rows) {
        const [level, ability, type, cost] = cells;
        const fields = recordOf(head, cells);
        table.set(ability, { level: Number(level), type, cost, fields });
      }
      take(ctx, block);
    } else if (block.kind === 'power') {
      const power = newPower(ctx, readPower(block.raw), 'base');
      ctx.kit.powers.push(power);
      take(ctx, block);
    } else {
      const leveled = leveledPowers(block);
      if (!leveled) {
        rule(ctx, section.title, block);
        continue;
      }
      for (const text of leveled) {
        ctx.kit.powers.push(newPower(ctx, text, 'base'));
      }
      take(ctx, block);
    }
  }
}

/** "**Name — nível 2.** text", with no tags. */
const LEVELED = /^\*\*([^*]+?) — n[íi]ve(?:l|is) (\d[\d, e]*)\.\*\* */;
/** "Name I, II e III": one paragraph for several ranks. */
const RANKS = /^(.+?) ((?:[IVX]+, )*[IVX]+ e [IVX]+)$/;

/** A paragraph that is a base ability without the usual tagged header. */
function leveledPowers(block: IBlock): IPowerText[] | null {
  const header = block.kind === 'p' ? block.raw[0].match(LEVELED) : null;
  if (!header) return null;
  const [whole, title, list] = header;
  const levels = list.match(/\d+/g)!.map(Number);
  const ranked = title.match(RANKS);
  const names = ranked
    ? ranked[2].split(/, | e /).map((rank) => `${ranked[1]} ${rank}`)
    : [title];
  if (names.length !== levels.length) return null;
  const description = clean(
    [block.raw[0].slice(whole.length), ...block.raw.slice(1)].join(' ')
  );
  return names.map((name, i) => ({
    name,
    level: levels[i],
    tags: [],
    summaryOnly: false,
    labelled: false,
    description,
    tables: [],
  }));
}

/** The base table gives level, type and cost, whichever section has the text. */
function placeBaseAbilities(ctx: IParseContext, table: TBaseRows) {
  const base = ctx.kit.powers.filter((p) => p.origin === 'base');
  for (const power of base) {
    const row = table.get(power.name);
    if (!row) {
      error(ctx, power.name, 'Não está na tabela de habilidades-base.');
      continue;
    }
    if (power.level && power.level !== row.level) {
      error(ctx, power.name, 'Nível do título difere do nível da tabela.');
    }
    power.level = row.level;
    power.type = row.type;
    setCosts(ctx, power, row.cost);
    applyRow(ctx, power, row);
  }
  for (const name of table.keys()) {
    if (!base.some((p) => p.name === name)) {
      error(ctx, name, 'Está na tabela de habilidades-base mas não tem texto.');
    }
  }
}

function sharedRules(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) rule(ctx, section.title, block);
}

function fragments(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      note(ctx, section.title, block);
      continue;
    }
    for (const [ref, text] of tableOf(block.raw).rows) {
      ctx.kit.fragments.push({ ref, text });
    }
    take(ctx, block);
  }
}

// ── Archetypes ───────────────────────────────────────────

function overview(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      rule(ctx, 'arquetipos', block);
      continue;
    }
    const { head, rows } = tableOf(block.raw);
    // With no number column, the table's order numbers the archetypes.
    const unnumbered = fold(head[0]).startsWith('arquetipo');
    for (const [i, row] of rows.entries()) {
      const [index, name, roles, availability] = unnumbered
        ? [String(i + 1).padStart(2, '0'), ...row]
        : row;
      ctx.overview.set(fold(name), {
        index,
        name,
        roles: splitRoles(roles),
        availability: clean(availability),
      });
    }
    take(ctx, block);
  }
}

const PROFILE_KEYS = [
  'offense',
  'resistance',
  'control',
  'mobility',
  'protection',
] as const;

export function newPower(
  ctx: IParseContext,
  text: IPowerText,
  origin: IKitPower['origin']
) {
  const pending = text.summaryOnly
    ? ['O documento traz só o resumo; descrição completa a conferir.']
    : [];
  const power: IKitPower = {
    id: slugify(text.name),
    name: text.name,
    ...(text.ref ? { ref: text.ref } : {}),
    origin,
    ...(text.level ? { level: text.level } : {}),
    tags: text.tags,
    costs: [],
    ...(text.summary ? { summary: text.summary } : {}),
    description: text.description,
    status: 'draft',
    pending,
  };
  if (text.tables.length) power.tables = text.tables;
  for (const label of text.ambiguous ?? []) {
    error(
      ctx,
      text.ref ?? text.name,
      `"${label}:" seguido de texto sem linha em branco: não dá para saber se é continuação. Escreva o campo numa linha só ou separe o texto com uma linha em branco.`
    );
  }
  applyFields(power, text.fields ?? {});
  labelActivation(ctx, power, text.fields?.ativacao);
  if (!text.description) {
    error(ctx, text.ref ?? text.name, 'Habilidade sem texto.');
  }
  return power;
}

/**
 * A "Custo" cell. "3 PC; Ofensiva 2" is the usual cost and the one that
 * replaces it in that stance. Anything else after a ";" stays literal and open.
 */
function setCosts(ctx: IParseContext, power: IKitPower, cell: string) {
  const text = clean(cell);
  const dual = text.match(/^(\d+) (\p{L}+); (\p{L}+) (\d+)$/u);
  const stance =
    dual && ctx.kit.stances.find((s) => fold(s.name) === fold(dual[3]));
  if (dual && stance) {
    const [, amount, unit, , reduced] = dual;
    const [usual] = parseCosts(`${amount} ${unit}`);
    power.costs = [
      {
        ...usual,
        text: `${usual.text} (${reduced} ${unit} em postura ${stance.name})`,
        stance: { id: stance.id, amount: Number(reduced) },
      },
    ];
    return;
  }
  power.costs = parseCosts(text);
  const [, ...rest] = text.split(';');
  if (rest.length) {
    power.pending.push(
      `Custo com anotação que o documento não explica: "${rest.join(';').trim()}".`
    );
  }
}

/** A closing paragraph that names itself as about the whole archetype. */
const ABOUT_ARCHETYPE =
  /\b(os benefícios|as habilidades|as regras) (do|deste) arquétipo\b|^(este|o) arquétipo\b|^Desenvolvimento Energético\b/i;

/**
 * The last power block swallows what follows it. Only closing paragraphs that
 * are clearly about the archetype leave it; any other stays and is reported.
 */
function moveAside(ctx: IParseContext, power: IKitPower, entry: IKitArchetype) {
  const parts = power.description.split('\n\n');
  let end = parts.length;
  while (end > 1 && ABOUT_ARCHETYPE.test(parts[end - 1])) end--;
  entry.description.push(...parts.slice(end));
  power.description = parts.slice(0, end).join('\n\n');
  const kept = parts.slice(1, end).filter((p) => !p.startsWith('[[tabela:'));
  if (!kept.length) return;
  ctx.issues.push({
    level: 'warning',
    where: power.ref ?? power.name,
    message: `Parágrafo depois da "Descrição completa:" mantido na habilidade; conferir se é do arquétipo: "${kept[0].slice(0, 60)}".`,
  });
}

function archetype(
  ctx: IParseContext,
  section: ISection,
  index: string,
  title: string
) {
  const reserved = /\(reservado\)$/i.test(title);
  const name = title.replace(/ *\(reservado\)$/i, '');
  ctx.used.add(section.line);
  const id = slugify(name);
  const entry: IKitArchetype = {
    id,
    index,
    name,
    roles: [],
    description: [],
    profile: null,
    requires: [],
    notes: [],
    status: reserved ? 'reserved' : 'draft',
    pending: [],
  };
  ctx.kit.archetypes.push(entry);
  const row =
    ctx.overview.get(fold(name)) ??
    [...ctx.overview.values()].find((o) => o.index === index);
  if (!row || row.index !== index) {
    error(ctx, name, 'Arquétipo não confere com a tabela geral.', section.line);
  } else {
    entry.roles = row.roles;
    entry.availability = row.availability;
  }

  if (reserved) {
    for (const block of section.blocks) {
      if (block.kind === 'power') {
        error(ctx, name, 'Vaga reservada não pode ter habilidades.');
      }
      entry.notes.push(textOf(block));
      take(ctx, block);
    }
    return;
  }

  const table: TBaseRows = new Map();
  const powers: IKitPower[] = [];
  /** Whether the last power closed with a "Descrição completa:" paragraph. */
  let labelled = false;
  for (const block of section.blocks) {
    const first = block.raw[0];
    if (block.kind === 'image') {
      const image = first.match(/^!\[([^\]]*)\]\(([^)]+)\)/);
      if (!image) continue;
      ctx.inline.set(fold(name), image[2]);
      take(ctx, block);
    } else if (block.kind === 'power') {
      const text = readPower(block.raw);
      labelled = text.labelled;
      powers.push(newPower(ctx, text, 'archetype'));
      take(ctx, block);
    } else if (block.kind === 'table') {
      const { head, rows } = tableOf(block.raw);
      if (fold(head[0]) === 'ofensividade') {
        const values = (rows[0] ?? []).map((c) => c.split('■').length - 1);
        if (values.length === 5 && values.every((v) => v >= 1 && v <= 5)) {
          entry.profile = Object.fromEntries(
            PROFILE_KEYS.map((key, i) => [key, values[i]])
          ) as unknown as IKitArchetype['profile'];
        } else {
          entry.pending.push('Perfil incompleto.');
        }
      } else if (fold(head[0]) === 'nivel') {
        for (const cells of rows) {
          const [level, ability, type, cost] = cells;
          const fields = recordOf(head, cells);
          table.set(ability, { level: Number(level), type, cost, fields });
        }
      } else {
        continue;
      }
      take(ctx, block);
    } else if (/^\*[^*].*\*$/.test(first.trim()) && !entry.quote) {
      entry.quote = textOf(block);
      take(ctx, block);
    } else if (first.startsWith('**CD:**')) {
      entry.dc = textOf(block).replace(/^CD: */, '');
      take(ctx, block);
    } else if (first.startsWith('**Dependência')) {
      const text = textOf(block);
      entry.notes.push(text);
      entry.pending.push(text);
      take(ctx, block);
    } else if (/^Perfil /.test(first)) {
      entry.profileNote = textOf(block);
      take(ctx, block);
    } else if (!table.size) {
      entry.description.push(textOf(block));
      take(ctx, block);
    }
  }
  if (!entry.profile) entry.pending.push('Sem perfil.');
  if (entry.pending.length) entry.status = 'pending';

  const last = powers.at(-1);
  if (last && labelled) moveAside(ctx, last, entry);

  const seen = new Set<string>();
  for (const power of powers) {
    const line = table.get(power.name);
    power.archetypeId = id;
    if (line) {
      seen.add(power.name);
      power.level = line.level;
      power.type = line.type;
      setCosts(ctx, power, line.cost);
      applyRow(ctx, power, line);
    } else if (power.tags.length === 0) {
      power.origin = 'shared';
    } else {
      error(
        ctx,
        power.ref ?? power.name,
        `"${power.name}" não está na tabela de ${name}.`
      );
    }
    ctx.kit.powers.push(power);
  }
  for (const ability of table.keys()) {
    if (!seen.has(ability)) {
      error(ctx, name, `"${ability}" está na tabela mas não tem texto.`);
    }
  }
}

// ── Techniques ───────────────────────────────────────────

function techniques(
  ctx: IParseContext,
  section: ISection,
  archetypeName?: string
) {
  ctx.used.add(section.line);
  const owner = archetypeName
    ? ctx.kit.archetypes.find((a) => fold(a.name) === fold(archetypeName))
    : undefined;
  if (archetypeName && !owner) {
    error(ctx, section.title, 'Arquétipo desconhecido.', section.line);
  }
  const table = new Map<string, Record<string, string>>();
  const seen = new Set<string>();
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      const { head, rows } = tableOf(block.raw);
      if (!head.some((h) => fold(h) === 'tecnica')) continue;
      for (const cells of rows) {
        const row = recordOf(head, cells);
        // Unnumbered rows ("—", or no "P" column) are matched by name.
        table.set(/^\d+$/.test(row.p) ? `P${row.p}` : row.tecnica, row);
      }
      take(ctx, block);
    } else if (block.kind === 'power') {
      const power = newPower(
        ctx,
        readPower(block.raw),
        archetypeName ? 'exclusive' : 'general'
      );
      take(ctx, block);
      // A numbered power may sit in a table with no "P" column.
      const key = power.ref && table.has(power.ref) ? power.ref : power.name;
      const row = table.get(key);
      if (!row) {
        error(ctx, key, `"${power.name}" não está na tabela.`);
        continue;
      }
      seen.add(key);
      if (row.tecnica !== power.name) {
        error(
          ctx,
          key,
          `Nome da tabela ("${row.tecnica}") difere do texto ("${power.name}").`
        );
      }
      power.level = Number(row['nivel min.']);
      setCosts(ctx, power, row.custo);
      if (owner) power.archetypeId = owner.id;
      applyFields(power, { ...row, custo: undefined });
      if (row.tipo !== undefined) {
        power.type = row.tipo;
      }
      labelActivation(ctx, power, row.ativacao);
      if (row.tipo === undefined && !row.ativacao) {
        const type = typeFromText(power.description);
        if (type) {
          power.type = type;
          power.pending.push('Tipo de ação lido do texto, a conferir.');
        } else {
          power.pending.push('Tipo de ação não informado no documento.');
        }
      }
      ctx.kit.powers.push(power);
    } else {
      rule(ctx, section.title, block);
    }
  }
  for (const [ref, row] of table) {
    if (!seen.has(ref)) {
      error(ctx, ref, `"${row.tecnica}" está na tabela mas não tem texto.`);
    }
  }
}

// ── Media and checklist ──────────────────────────────────

function media(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      for (const [key, url] of tableOf(block.raw).rows) {
        // "Capa do Cavaleiro" is the art of the class itself.
        ctx.media.set(fold(key).replace(/^capa d[oae] /, ''), url);
      }
      take(ctx, block);
    } else {
      note(ctx, section.title, block);
    }
  }
}

/** Routes every section by its heading; unknown ones stay unconsumed. */
export function parseSections(ctx: IParseContext, sections: ISection[]) {
  if (isRecords(sections)) {
    parseRecords(ctx, sections);
    return;
  }
  if (isCompact(sections)) {
    parseCompact(ctx, sections);
    return;
  }
  if (isTitled(sections)) {
    parseTitled(ctx, sections);
    return;
  }
  if (isFlat(sections)) {
    parseFlat(ctx, sections);
    return;
  }
  if (isTabular(sections)) {
    parseTabular(ctx, sections);
    return;
  }
  let preambleOpen = true;
  const base: TBaseRows = new Map();
  let next = 0;
  /** The section with its subsections ("### Iniciantes") folded in. */
  const whole = (section: ISection): ISection => {
    const blocks = [...section.blocks];
    while (sections[next]?.depth > section.depth) {
      const child = sections[next++];
      ctx.used.add(child.line);
      blocks.push(...child.blocks);
    }
    return { ...section, blocks };
  };
  while (next < sections.length) {
    const section = sections[next++];
    const { title, depth } = section;
    const slot = title.match(/^(\d\d)\/\d\d — (.+)$/);
    const exclusive = title.match(/^Técnicas exclusivas: *(.+)$/);
    const header = section.blocks[0]?.raw[0] ?? '';
    const known = () => ctx.used.add(section.line);
    if (depth === 1 && /Recurso:/.test(header)) {
      preambleOpen = false;
      classHeader(ctx, section);
    } else if (preambleOpen) {
      if (section.line >= 0) {
        skip(ctx, [section.line], 'cabeçalho do documento');
      }
      preamble(ctx, section);
    } else if (slot) {
      archetype(ctx, section, slot[1], slot[2]);
    } else if (exclusive) {
      techniques(ctx, whole(section), exclusive[1]);
    } else if (/^Técnicas .*exclusivas de arquétipo$/.test(title)) {
      // One subsection per archetype, under its name.
      known();
      section.blocks.forEach((block) => rule(ctx, 'tecnicas', block));
      while (sections[next]?.depth > depth) {
        const child = sections[next++];
        techniques(ctx, child, child.title);
      }
    } else if (/^Apêndice administrativo/.test(title)) {
      known();
      whole(section).blocks.forEach((block) => note(ctx, title, block));
    } else if (/^Técnicas gerais/.test(title)) {
      techniques(ctx, whole(section));
    } else if (
      /^Habilidades-base/.test(title) ||
      ctx.baseSections?.includes(title)
    ) {
      baseAbilities(ctx, whole(section), base);
    } else if (/^Informações fundamentais/.test(title)) {
      known();
      info(ctx, section);
    } else if (/^Progressão$/.test(title)) {
      known();
      progression(ctx, section);
    } else if (/^Posturas/.test(title)) {
      known();
      stances(ctx, section);
    } else if (/^Regras compartilhadas/.test(title)) {
      known();
      sharedRules(ctx, section);
    } else if (/^Registro parcial/.test(title)) {
      known();
      fragments(ctx, section);
    } else if (/^Arquétipos d/.test(title)) {
      known();
      overview(ctx, section);
    } else if (/^Técnicas (Marciais|de )/.test(title)) {
      known();
      section.blocks.forEach((block) => rule(ctx, 'tecnicas', block));
    } else if (/^(Registro de mídia|Artes )/.test(title)) {
      known();
      media(ctx, section);
    } else if (/^Controle editorial/.test(title)) {
      known();
      section.blocks.forEach((block) => {
        if (block.kind === 'bullets') {
          for (const line of block.raw) {
            ctx.kit.notes.push({
              section: 'controle-editorial',
              text: clean(line.replace(/^ *- (\[.\] )?/, '')),
            });
          }
          take(ctx, block);
        } else if (block.kind === 'table') {
          for (const row of tableOf(block.raw).rows) {
            ctx.kit.notes.push({
              section: 'controle-editorial',
              text: clean(row.join(' — ')),
            });
          }
          take(ctx, block);
        } else {
          skip(ctx, block.lines, 'encerramento do documento');
        }
      });
    } else if (/\(não publicar\)$/i.test(title)) {
      known();
      section.blocks.forEach((block) => note(ctx, title, block));
    } else if (depth <= 2 && !section.blocks.length) {
      skip(ctx, [section.line], 'título sem conteúdo');
    }
  }
  placeBaseAbilities(ctx, base);
}
