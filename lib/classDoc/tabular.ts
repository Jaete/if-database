import type {
  IKitArchetype,
  IKitCost,
  IKitPower,
  IKitTable,
} from '../../db/classes/classKit.d';
import { clean, fold, slugify, upperFirst } from '../raceDoc/text';
import { tableOf, type IBlock, type ISection } from './lines';
import {
  classHeader,
  error,
  info,
  labelActivation,
  newPower,
  note,
  preamble,
  progression,
  rule,
  skip,
  take,
  textOf,
  type IParseContext,
} from './parse';
import { applyFields, limitOf, parseCosts } from './powers';

/**
 * The third document layout: numbered top sections, base abilities under
 * "XXX-B01 — Name (nível N)" headings with their data as bold labels, and
 * techniques as whole table rows carrying their own "ID" and fields. Archetype
 * abilities come either as rows too, or under "XXX-A01-N03 — …" headings like
 * the base ones. A subsection of an archetype ("####") belongs to the
 * description of the ability it is about; when the abilities have headings of
 * their own, it is text of the archetype itself. Techniques may have headings
 * too ("XXX-T01 - …"), with an index table that is only checked against them.
 * A heading may separate its number from the name with "—" or "-".
 * Numbers may also name the archetype by two letters ("XXX-YY-03",
 * "XXX-YY-T01"), archetype headings may read "4.1. NAME — 01/11", and each
 * archetype may open with a "Nível | Habilidade" index of its abilities.
 * Numbers may also carry a three letter code ("XXX-YYY-N03", "XXX-YYY-T01",
 * "XXX-TG-01"), under "4.1 Name — XXX-YYY" headings, whose opening lines are
 * "Especialidades:", "Requisito:" and "Barras:".
 */

export const BASE_HEADING = /^([A-Z]{2,5}-B\d+) [—-] (.+?) \(n[íi]vel (\d+)\)$/;
export const ABILITY_HEADING =
  /^([A-Z]{2,5}-(?:A\d+-N\d+|[A-Z]{2}-\d{2}|[A-Z]{3,4}-N\d+)) [—-] (.+?) \(n[íi]vel (\d+)\)$/;
export const TECHNIQUE_HEADING =
  /^([A-Z]{2,5}(?:-[A-Z]{2,3})?-T\d+|[A-Z]{2,5}-TG-\d+) [—-] (.+?) \(n[íi]vel (\d+)\)$/;
const TECHNIQUE_START = /^[A-Z]{2,5}(?:(?:-[A-Z]{2,3})?-T|-TG-)\d+/;
/** "01/11 — Name", or "4.1. NAME — 01/11". */
const SLOT = /^(\d\d)\/\d\d [—-] (.+)$/;
const NUMBERED_SLOT = /^\d+(?:\.\d+)+\.? (.+?) [—-] (\d\d)\/\d\d$/;
/** "4.1 Name", with no slot: numbered by the order in the document. */
const PLAIN_SLOT = /^\d+\.\d+ ([^—]+)$/;
/** "4.1 Name — XXX-YYY", numbered by the order in the document. */
const CODED_SLOT = /^\d+\.\d+ ([^—]+) — [A-Z]{2,5}-[A-Z]{3}$/;
/** The labelled lines that may open an archetype, in one paragraph. */
const OPENING = /^\*\*Especialidades:\*\* *(.+?) *$/;
const BARS =
  /^\*\*Barras:\*\* Ofensividade (\d)\/5 \| Resistência (\d)\/5 \| Controle de campo (\d)\/5 \| Mobilidade (\d)\/5 \| Proteção de aliados (\d)\/5\.? *$/;
/** "5.2.1. " in front of a heading. */
const SECTION_NUMBER = /^\d+(?:\.\d+)*\.? /;
/** Stated by the exclusivity itself. */
const SHARED_REQUIREMENT =
  /^(?:Requisito de todas: possuir o arquétipo |Requisito obrigatório: arquétipo .+ e habilidade específica listada no registro\.$)/;
/** Rule bullets that only speak to whoever registers the class. */
const REGISTRATION_BULLET = /^- \*\*(?:Campos|Retreino e publicação):\*\*/;
/** A frequency written as "1 por turno". */
const PER_LIMIT =
  /^(\d+) por (turno próprio|turno|rodada|combate|descanso curto ou longo|descanso longo)$/;

export const isTabular = (sections: ISection[]) =>
  sections.some((s) => s.depth === 3 && BASE_HEADING.test(s.title));

/** Column or line label → the field it fills. */
const FIELD_OF: Record<string, string> = {
  ativacao: 'ativacao',
  ativacoes: 'ativacao',
  gatilho: 'gatilho',
  'gatilho / janela': 'gatilho',
  'gatilho/janela': 'gatilho',
  custo: 'custo',
  limite: 'limite',
  duracao: 'duracao',
  alcance: 'alcance',
  'alcance/requisito': 'alcance',
  requisito: 'requisitos',
  requisitos: 'requisitos',
};

/** The summary some documents give beside the full text, column or label. */
const SUMMARY = 'resumo mecanico';

/** A limit cell that says nothing but the frequency. */
const SIMPLE_LIMIT =
  /^1\/(?:turno próprio|turno|rodada|combate|descanso curto ou longo|descanso longo)$/;

/** Only PC and MP are read from longer cells ("2 PC + munição"). */
function costsOf(cell: string): IKitCost[] {
  // A bare "0" in the cost column is no cost at all.
  if (cell === '0') return [];
  return parseCosts(cell).map((cost) => {
    if (cost.amount !== undefined) return cost;
    // "0 adicional; …" is free, whatever follows.
    if (/^0 adicional\b/.test(cost.text)) return { ...cost, amount: 0 };
    // "munição de cada resposta; sem PC adicionais" is not a PC price.
    if (/\b(?:sem|não) (?:PC|MP)\b/.test(cost.text)) return cost;
    const unit = /\bPC\b/.test(cost.text)
      ? 'pc'
      : /\bMP\b/.test(cost.text)
        ? 'pm'
        : undefined;
    if (!unit) return cost;
    // The price the text opens with, unless it is paid by the unit.
    const simple = cost.text.match(
      /^\+?(\d+) (?:PC|MP)\b(?!\/| por unidade| cada)/
    );
    if (simple) return { ...cost, resource: unit, amount: Number(simple[1]) };
    // "estabelecer 0 PC, ..." is free, not an unknown price.
    const amounts = [...cost.text.matchAll(/(\d+) (?:PC|MP)\b/g)];
    const free = amounts.length > 0 && amounts.every((m) => m[1] === '0');
    return { ...cost, resource: unit, ...(free ? { amount: 0 } : {}) };
  });
}

/** The labelled cells or lines of a power. */
function applyData(
  ctx: IParseContext,
  power: IKitPower,
  fields: Record<string, string>
) {
  const limit = clean(fields.limite ?? '').replace(/\.$/, '');
  applyFields(power, { ...fields, custo: undefined, limite: undefined });
  const costs = clean(fields.custo ?? '').replace(/\.$/, '');
  if (costs) power.costs = costsOf(costs);
  if (limit && limit !== '—') {
    const text = limit.replace(/^1\/(uso|ativação)$/, '');
    const per = text.match(PER_LIMIT);
    const limits = text
      ? limitOf(per ? `${per[1]}/${per[2]}` : limit)
      : undefined;
    if (!text) power.limits = [{ max: 1, per: 'activation' }];
    else if (limits) power.limits = limits;
    // Anything else in the cell is kept for whoever writes the overlay.
    if (text && !per && !SIMPLE_LIMIT.test(limit)) power.limitNote = limit;
  }
  labelActivation(ctx, power, fields.ativacao);
}

const powerText = (
  name: string,
  level: number,
  description: string,
  summary?: string
) => ({
  name,
  level,
  tags: [],
  ...(summary ? { summary } : {}),
  summaryOnly: false,
  labelled: false,
  description,
  tables: [],
});

// ── Headed abilities ───────────────────────────────────────

const LABELLED = /^\*\*Ativaç(?:ão|ões):\*\*/;
/** The flat layout opens its data with the name, repeating the heading. */
const NAMED = /^\*\*Nome:\*\*/;
/** Labels that may follow the text before them with no blank line between. */
const STARTS_OWN_PARAGRAPH =
  /^\*\*(?:Descrição completa|Estado editorial(?: \(admin\))?):\*\*/;
/** Editorial control of one record: never a rule of the game. */
const EDITORIAL_STATE = /^\*\*Estado editorial(?: \(admin\))?:\*\*/;

function ownParagraphs(block: IBlock): IBlock[] {
  if (block.kind !== 'p') return [block];
  const out: IBlock[] = [];
  block.raw.forEach((line, i) => {
    const last = out.at(-1);
    if (!last || STARTS_OWN_PARAGRAPH.test(line)) {
      out.push({ kind: 'p', lines: [block.lines[i]], raw: [line] });
    } else {
      last.lines.push(block.lines[i]);
      last.raw.push(line);
    }
  });
  return out;
}

/** A label whose bold marks are wrong would hide inside the previous field. */
const STRAY_LABEL =
  /\*\*|\b(?:Gatilho|Custo|Limite|Duração|Alcance|Requisitos?)\s*\**\s*:/i;

/** A power under a heading of its own: ability or technique. */
export function headedAbility(
  ctx: IParseContext,
  section: ISection,
  heading: RegExp,
  origin: IKitPower['origin'],
  archetypeId?: string,
  /** The data block repeats name and level, and labels the summary. */
  named?: boolean
) {
  const [, ref, name, level] = section.title.match(heading)!;
  ctx.used.add(section.line);
  const fields: Record<string, string> = {};
  const paragraphs: string[] = [];
  let summary: string | undefined;
  let labelled = false;
  const tables: IKitTable[] = [];
  for (const block of section.blocks.flatMap(ownParagraphs)) {
    // Lists and tables of the full text, in the layouts that name every power.
    if (named && labelled && block.kind === 'bullets') {
      paragraphs.push(block.raw.map(clean).join('\n'));
      take(ctx, block);
      continue;
    }
    if (named && labelled && block.kind === 'table') {
      paragraphs.push(`[[tabela:${tables.length}]]`);
      tables.push(tableOf(block.raw));
      take(ctx, block);
      continue;
    }
    if (block.kind !== 'p') {
      error(ctx, ref, 'Bloco não reconhecido na habilidade.');
      continue;
    }
    if (EDITORIAL_STATE.test(block.raw[0])) {
      skip(ctx, block.lines, 'estado editorial da habilidade');
      continue;
    }
    if ((named ? NAMED : LABELLED).test(block.raw[0])) {
      labelled = true;
      const parts = block.raw
        .join(' ')
        .split(/\*\*([^*:]+):\*\*/)
        .slice(1);
      for (let i = 0; i < parts.length; i += 2) {
        if (named) {
          const label = fold(parts[i]);
          const value = clean(parts[i + 1]);
          const repeated = { nome: name, 'nivel minimo': level }[label];
          if (repeated !== undefined) {
            if (value !== repeated) {
              error(ctx, ref, `"${parts[i]}" diverge do título.`);
            }
            continue;
          }
          if (label === 'resumo') {
            summary = value;
            continue;
          }
        }
        const field = FIELD_OF[fold(parts[i])];
        if (!field) error(ctx, ref, `Rótulo desconhecido: "${parts[i]}".`);
        else if (fields[field] !== undefined) {
          error(ctx, ref, `Rótulo repetido: "${parts[i]}".`);
        } else if (STRAY_LABEL.test(parts[i + 1])) {
          error(ctx, ref, `Rótulo sem negrito dentro de "${parts[i]}".`);
        } else fields[field] = clean(parts[i + 1]);
      }
    } else {
      const text = textOf(block);
      const short = text.match(
        named ? /^Resumo: *(.+)$/ : /^Resumo mecânico: *(.+)$/
      );
      const body = text.replace(/^Descrição completa: */, '');
      // The label may stand alone, in a paragraph of its own.
      if (!short) {
        if (body) paragraphs.push(body);
      } else if (summary) error(ctx, ref, 'Resumo repetido.');
      else summary = short[1];
    }
    take(ctx, block);
  }
  if (!labelled) error(ctx, ref, 'Habilidade sem a linha de dados.');
  else if (summary) {
    // Documents with summaries bring every label: a missing one is a loss.
    const absent = [...new Set(Object.values(FIELD_OF))].filter(
      (f) => fields[f] === undefined
    );
    if (absent.length) {
      error(ctx, ref, `Rótulos ausentes: ${absent.join(', ')}.`);
    }
  }
  // Written out in this layout; elsewhere a cost of nothing is "—".
  if (named && fields.custo === 'Nenhum') fields.custo = '—';
  const power = newPower(
    ctx,
    powerText(name, Number(level), paragraphs.join('\n\n'), summary),
    origin
  );
  power.ref = ref;
  if (tables.length) power.tables = tables;
  if (archetypeId) power.archetypeId = archetypeId;
  applyData(ctx, power, fields);
  ctx.kit.powers.push(power);
  return { power, fields };
}

// ── Technique index ──────────────────────────────────────

/** Index columns → position of what they must agree on. */
const INDEX_FIELDS: Record<string, number> = {
  tecnica: 0,
  nivel: 1,
  'nivel minimo': 1,
  'nivel min.': 1,
  ativacao: 2,
  custo: 3,
  // Named by some indexes, and not compared.
  limite: 4,
  arquetipo: 5,
  elegibilidade: 5,
};

/** An index names the technique and its level, and never its text. */
const isIndex = (head: string[]) =>
  head[0] === 'id' &&
  head.includes('tecnica') &&
  head.slice(1).every((h) => INDEX_FIELDS[h] !== undefined);

/** What an index row and the record it points to must agree on. */
const INDEX_COLUMNS = ['nome', 'nível', 'ativação', 'custo'];

const indexCell = (text = '') => clean(text).replace(/\.$/, '');

/** Index tables of the techniques, and the records read under headings. */
interface ITechniqueIndex {
  listed: Map<string, (string | undefined)[]>;
  records: Map<string, string[]>;
}

function readIndex(
  ctx: IParseContext,
  { listed }: ITechniqueIndex,
  block: IBlock
) {
  const { head, rows } = tableOf(block.raw);
  const columns = head.map((h) => INDEX_FIELDS[fold(h)]);
  for (const [ref, ...cells] of rows) {
    if (listed.has(ref)) error(ctx, ref, 'Técnica repetida no índice.');
    const row: (string | undefined)[] = [];
    cells.forEach((cell, i) => (row[columns[i + 1]] = indexCell(cell)));
    listed.set(ref, row);
  }
  take(ctx, block);
}

/** The index is never a source: it only has to match the records. */
function checkIndex(ctx: IParseContext, { listed, records }: ITechniqueIndex) {
  if (!listed.size) return;
  for (const [ref, record] of records) {
    const row = listed.get(ref);
    if (!row) {
      error(ctx, ref, 'Técnica fora do índice.');
      continue;
    }
    const differing = INDEX_COLUMNS.filter(
      (_, i) => row[i] !== undefined && row[i] !== record[i]
    );
    if (differing.length) {
      error(ctx, ref, `Índice diverge do registro: ${differing.join(', ')}.`);
    }
  }
  for (const ref of listed.keys()) {
    if (!records.has(ref)) error(ctx, ref, 'Técnica do índice sem registro.');
  }
}

// ── Rows ─────────────────────────────────────────────────

/** Every row of an "ID | …" table as a power. */
function rows(
  ctx: IParseContext,
  section: ISection,
  block: IBlock,
  nameColumn: 'habilidade' | 'tecnica',
  origin: IKitPower['origin'],
  archetypeId?: string
): IKitPower[] {
  const { head, rows } = tableOf(block.raw);
  const columns = head.map((h) => {
    const key = fold(h);
    return key.startsWith('nivel') ? 'nivel' : (FIELD_OF[key] ?? key);
  });
  const required = ['id', nameColumn, 'nivel', 'descricao completa'];
  const unknown = columns.filter(
    (c) =>
      c !== SUMMARY &&
      !required.includes(c) &&
      !Object.values(FIELD_OF).includes(c)
  );
  if (unknown.length || new Set(columns).size !== columns.length) {
    error(ctx, section.title, 'Colunas da tabela não reconhecidas.');
    return [];
  }
  // Every table of the layout brings all the fields: a missing one is a loss.
  const absent = [...required, ...new Set(Object.values(FIELD_OF))].filter(
    (c) => !columns.includes(c)
  );
  if (absent.length) {
    error(ctx, section.title, `Colunas ausentes: ${absent.join(', ')}.`);
    return [];
  }
  take(ctx, block);
  return rows.flatMap((row) => {
    const fields = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
    const level = Number(fields.nivel);
    if (row.length !== columns.length || !level) {
      error(ctx, section.title, `Linha inválida: ${row.join(' | ')}`);
      return [];
    }
    const power = newPower(
      ctx,
      powerText(
        fields[nameColumn],
        level,
        fields['descricao completa'],
        fields[SUMMARY]
      ),
      origin
    );
    power.ref = fields.id;
    if (archetypeId) power.archetypeId = archetypeId;
    applyData(ctx, power, fields);
    ctx.kit.powers.push(power);
    return [power];
  });
}

// ── Archetypes ───────────────────────────────────────────

const PROFILE_KEYS = [
  'offense',
  'resistance',
  'control',
  'mobility',
  'protection',
] as const;

/** The columns of the profile table, in the order of PROFILE_KEYS. */
const PROFILE_HEAD = [
  'ofensividade',
  'resistencia',
  'controle',
  'mobilidade',
  'protecao',
];

const LIST_LINE = /^(?:\d+\.|-) /;

/**
 * The abilities an auxiliary subsection may be about: the one its heading
 * names, else the one that cites the heading, else the one that points to
 * "its own table". More than one at the same step is ambiguous.
 */
function ownersOf(powers: IKitPower[], heading: string) {
  const title = fold(heading.split(' — ')[0]);
  const steps = [
    (p: IKitPower) => title.includes(fold(p.name)),
    (p: IKitPower) => fold(p.description).includes(title),
    (p: IKitPower) =>
      /\b(?:tabela|lista) propria\b|\blistados em tabela abaixo\b/.test(
        fold(p.description)
      ),
  ];
  for (const step of steps) {
    const found = powers.filter(step);
    if (found.length) return found;
  }
  return [];
}

function auxiliary(ctx: IParseContext, powers: IKitPower[], section: ISection) {
  const [owner, ...others] = ownersOf(powers, section.title);
  if (!owner || others.length) {
    const message = owner
      ? `Subseção com mais de uma habilidade possível: ${[owner, ...others]
          .map((p) => p.ref)
          .join(', ')}.`
      : 'Subseção sem habilidade.';
    error(ctx, section.title, message, section.line);
    return;
  }
  ctx.used.add(section.line);
  const tables: IKitTable[] = owner.tables ?? [];
  const title = section.title.replace(/ \(fichas futuras\)$/, '');
  const parts = [owner.description, title];
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      parts.push(`[[tabela:${tables.length}]]`);
      tables.push(tableOf(block.raw));
    } else {
      parts.push(
        LIST_LINE.test(block.raw[0])
          ? block.raw.map(clean).join('\n')
          : textOf(block)
      );
    }
    take(ctx, block);
  }
  owner.description = parts.join('\n\n');
  if (tables.length) owner.tables = tables;
}

/** "Nº | Arquétipo | Identidade mecânica", the list that opens the area. */
interface ICatalogRow {
  name: string;
  identity: string;
}

function readCatalog(section: ISection, catalog: Map<string, ICatalogRow>) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') continue;
    const { head, rows: values } = tableOf(block.raw);
    if (head.map(fold).join() !== 'nº,arquetipo,identidade mecanica') continue;
    for (const [slot, name, identity] of values) {
      catalog.set(slot.split('/')[0], { name, identity });
    }
  }
}

/** Roles, the choice requirement and the profile, one labelled line each. */
function openingLines(ctx: IParseContext, entry: IKitArchetype, block: IBlock) {
  for (const line of block.raw) {
    const bars = line.match(BARS);
    const specialty = line.match(OPENING);
    if (specialty) {
      entry.roles = specialty[1]
        .split(/[·•]/)
        .map((role) => upperFirst(role.trim()))
        .filter(Boolean);
    } else if (bars) {
      entry.profile = Object.fromEntries(
        PROFILE_KEYS.map((key, i) => [key, Number(bars[i + 1])])
      ) as unknown as IKitArchetype['profile'];
    } else if (
      // Choosing it asks for nothing beyond the class itself.
      !/^\*\*Requisito:\*\* \p{Lu}[\p{L} ]+ nível \d+, escolha deste arquétipo\. *$/u.test(
        line
      )
    ) {
      error(ctx, entry.name, `Linha de abertura não reconhecida: "${line}".`);
    }
  }
  take(ctx, block);
}

/**
 * "**P01 — Identidade:**" has the shape of a power header, so it swallows the
 * lines after it: they are read as the paragraphs they are.
 */
const NUMBERED_IDENTITY = /^\*\*P\d+ — Identidade:\*\*/;

function identityParagraphs(block: IBlock): IBlock[] {
  if (block.kind !== 'power' || !NUMBERED_IDENTITY.test(block.raw[0])) {
    return [block];
  }
  const out: IBlock[] = [];
  let filled = 0;
  let open = false;
  for (const line of block.raw) {
    if (!line.trim()) {
      open = false;
      continue;
    }
    // "lines" only counts the filled ones, in order.
    const at = block.lines[filled++];
    if (open) {
      out.at(-1)!.lines.push(at);
      out.at(-1)!.raw.push(line);
    } else out.push({ kind: 'p', lines: [at], raw: [line] });
    open = true;
  }
  return out;
}

function archetype(
  ctx: IParseContext,
  section: ISection,
  index: string,
  name: string,
  identityCell?: string,
  /** This layout opens with plain prose and names no roles. */
  plain?: boolean
) {
  ctx.used.add(section.line);
  const entry: IKitArchetype = {
    id: slugify(name),
    index,
    name,
    roles: [],
    description: [],
    profile: null,
    requires: [],
    notes: [],
    status: 'draft',
    pending: [],
  };
  ctx.kit.archetypes.push(entry);
  const powers: IKitPower[] = [];
  /** The "Nível | Habilidade" index, checked once the abilities are read. */
  const listed: string[][] = [];
  let prose = false;
  for (const block of section.blocks.flatMap(identityParagraphs)) {
    const first = block.raw[0];
    if (block.kind === 'image') {
      const image = first.match(/^!\[[^\]]*\]\(([^)]+)\)/);
      if (!image) continue;
      ctx.inline.set(fold(name), image[1]);
      take(ctx, block);
    } else if (block.kind === 'table') {
      const { head, rows: values } = tableOf(block.raw);
      if (head.some((h) => PROFILE_HEAD.includes(fold(h)))) {
        const scores = (values[0] ?? []).map(Number);
        if (
          head.map(fold).join() === PROFILE_HEAD.join() &&
          values.length === 1 &&
          scores.length === PROFILE_KEYS.length &&
          scores.every((v) => Number.isInteger(v) && v >= 1 && v <= 5)
        ) {
          entry.profile = Object.fromEntries(
            PROFILE_KEYS.map((key, i) => [key, scores[i]])
          ) as unknown as IKitArchetype['profile'];
        } else {
          error(
            ctx,
            name,
            'Perfil inválido: cinco valores de 1 a 5, na ordem.'
          );
        }
        take(ctx, block);
      } else if (head.map(fold).join() === 'nivel,habilidade') {
        listed.push(...values);
        take(ctx, block);
      } else {
        powers.push(
          ...rows(ctx, section, block, 'habilidade', 'archetype', entry.id)
        );
      }
    } else if (
      block.kind === 'p' &&
      block.raw.some((line) => BARS.test(line))
    ) {
      openingLines(ctx, entry, block);
    } else if (block.kind === 'p') {
      // "P01 — Identidade:" carries the editorial number of the document.
      const text = textOf(block).replace(/^P\d+ — (?=Identidade: )/, '');
      const specialty = text.match(/^Especialidades: (.+?)\.?$/);
      // A long opening without "·" or "•" is plain prose, and names no roles.
      const lead = text.match(/^Identidade: ([^.]+)/)?.[1];
      // "Identidade: Papel · Papel. Text." opens with the roles.
      const identity = text.match(/^Identidade: ([^.]+)\. *(.*)$/);
      // Where prose is the norm, a lone sentence is a tagline, however short.
      const prosaic =
        !!lead &&
        !/[·•]/.test(lead) &&
        (lead.trim().split(/\s+/).length > 3 || (!!plain && !identity?.[2]));
      if (/^\*[^*].*\*$/.test(first.trim()) && !entry.quote) {
        entry.quote = text;
      } else if (specialty) {
        entry.roles = specialty[1].split(', ').map(upperFirst);
      } else if (prosaic) {
        prose = true;
        entry.description.push(text.slice('Identidade: '.length));
      } else if (identity) {
        entry.roles = identity[1]
          .split(/[·•]/)
          .map((role) => upperFirst(role.trim()))
          .filter(Boolean);
        if (identity[2]) entry.description.push(identity[2]);
      } else {
        entry.description.push(text);
      }
      take(ctx, block);
    }
    // Any other block is left unread, and fails the import.
  }
  if (!entry.roles.length && identityCell) entry.roles = [identityCell];
  if (!entry.roles.length && !prose && !plain) {
    error(
      ctx,
      name,
      'Arquétipo sem a linha "Especialidades:" ou "Identidade:".'
    );
  }
  if (!entry.profile) entry.pending.push('Sem perfil.');
  ctx.overview.set(fold(name), {
    index,
    name,
    roles: entry.roles,
    availability: 'Geral',
  });
  entry.availability = 'Geral';
  return { entry, powers, listed, headed: false };
}

/** "… — não alterar a classe-base" speaks to who registers the class. */
const ADMIN_SUFFIX = / — não alterar\b[^—]*$/i;

/** A subsection that is text of the archetype, under its own title. */
function archetypeText(
  ctx: IParseContext,
  entry: IKitArchetype,
  section: ISection
) {
  ctx.used.add(section.line);
  if (/não publicar/i.test(section.title)) {
    section.blocks.forEach((block) => note(ctx, section.title, block));
    return;
  }
  const parts = [clean(section.title.replace(ADMIN_SUFFIX, ''))];
  for (const block of section.blocks) {
    if (block.kind !== 'p' && block.kind !== 'bullets') {
      error(ctx, section.title, 'Bloco não reconhecido no arquétipo.');
      continue;
    }
    parts.push(
      LIST_LINE.test(block.raw[0])
        ? block.raw.map(clean).join('\n')
        : textOf(block)
    );
    take(ctx, block);
  }
  entry.description.push(parts.join('\n\n'));
}

// ── Media ────────────────────────────────────────────────

function media(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      note(ctx, section.title, block);
      continue;
    }
    const { head, rows: values } = tableOf(block.raw);
    const art = head.findIndex((h) => fold(h) === 'arte');
    const url = head.findIndex((h) => fold(h).startsWith('url'));
    if (art < 0 || url < 0) {
      error(ctx, section.title, 'Colunas do registro de mídia.');
      continue;
    }
    for (const row of values) {
      const cover = /^Capa d[ae] classe$/i.test(row[art]);
      ctx.media.set(fold(cover ? ctx.kit.name : row[art]), row[url]);
    }
    take(ctx, block);
  }
}

// ── Sections ─────────────────────────────────────────────

/** An ability index is never a source: it only has to match the headings. */
function checkAbilityIndex(
  ctx: IParseContext,
  { entry, listed }: ReturnType<typeof archetype>
) {
  if (!listed.length) return;
  const read = ctx.kit.powers
    .filter((p) => p.archetypeId === entry.id && p.origin === 'archetype')
    .map((p) => `${p.level} ${p.name}`);
  const written = listed.map((row) => `${row[0]} ${row[1]}`);
  if (read.join('|') !== written.join('|')) {
    error(ctx, entry.name, 'A lista de habilidades diverge dos registros.');
  }
}

/** A table of the rule areas is read by the player: one rule per row. */
function tableRule(ctx: IParseContext, section: string, block: IBlock) {
  if (/não publicar|nota editorial/i.test(textOf(block))) {
    note(ctx, section, block);
    return;
  }
  const { head, rows: values } = tableOf(block.raw);
  for (const [name, ...cells] of values) {
    const parts = cells.map((cell, i) => `${head[i + 1]} ${cell}`);
    ctx.kit.sharedRules.push(`${name}: ${parts.join('; ')}.`);
  }
  take(ctx, block);
}

/** A rule list with the registration bullets kept for the staff. */
function registrationAside(ctx: IParseContext, section: string, block: IBlock) {
  /** One bullet with its wrapped lines, so each goes one way as a whole. */
  const bullets: IBlock[] = [];
  block.raw.forEach((line, i) => {
    const last = bullets.at(-1);
    if (!last || /^ *- /.test(line)) {
      bullets.push({ kind: 'bullets', lines: [block.lines[i]], raw: [line] });
    } else {
      last.lines.push(block.lines[i]);
      last.raw.push(line);
    }
  });
  for (const bullet of bullets) {
    if (REGISTRATION_BULLET.test(bullet.raw[0])) note(ctx, section, bullet);
    else rule(ctx, section, bullet);
  }
}

/** Routes by the numbered top section; unknown pieces stay unconsumed. */
export function parseTabular(ctx: IParseContext, sections: ISection[]) {
  let area = '';
  let preambleOpen = true;
  /** The archetypes read, the last one owning what follows. */
  const read: ReturnType<typeof archetype>[] = [];
  let current: ReturnType<typeof archetype> | undefined;
  const catalog = new Map<string, ICatalogRow>();
  /** "gerais" or "exclusivas", from the heading that opened the group. */
  let group: string | undefined;
  /** The archetype of the exclusive techniques being read. */
  let owner: IKitArchetype | undefined;
  const index: ITechniqueIndex = { listed: new Map(), records: new Map() };
  const rules = (section: ISection) => {
    ctx.used.add(section.line);
    for (const block of section.blocks) rule(ctx, section.title, block);
  };
  for (const section of sections) {
    const { title, depth } = section;
    const top = depth === 2 ? title.match(/^\d+\. (.+)$/) : null;
    if (top) {
      area = top[1];
      group = undefined;
      owner = undefined;
    }
    const techniques = /^(?:Técnicas |Catálogo de técnicas )/.test(area);
    const grouping = techniques
      ? title.match(
          /^(?:\d+\.(?:\d+\.?)? )?(?:Índice de t|Registros completos: t|T)écnicas (?:naturais )?(gerais|exclusivas)\b/
        )
      : null;
    if (grouping) group = grouping[1];
    // Its text would be read as a public rule.
    if (TECHNIQUE_START.test(title) && !TECHNIQUE_HEADING.test(title)) {
      error(ctx, title, 'Título de técnica inválido.', section.line);
      continue;
    }
    if (
      depth === 1 &&
      /Recurso(?: principal)?:/.test(section.blocks[0]?.raw[0] ?? '')
    ) {
      preambleOpen = false;
      classHeader(ctx, section);
    } else if (preambleOpen) {
      if (section.line >= 0) {
        skip(ctx, [section.line], 'cabeçalho do documento');
      }
      preamble(ctx, section);
    } else if (/^Apêndice administrativo/.test(area)) {
      ctx.used.add(section.line);
      for (const block of section.blocks) note(ctx, title, block);
    } else if (/^Informações fundamentais/.test(area)) {
      ctx.used.add(section.line);
      if (top) info(ctx, section);
      else if (/^(?:\d+\.\d+ )?Progressão\b/.test(title)) {
        progression(ctx, section);
      } else if (/^\d+\.\d+ /.test(title)) {
        for (const block of section.blocks) {
          if (block.kind === 'table') tableRule(ctx, title, block);
          else rule(ctx, title, block);
        }
      } else rules(section);
    } else if (/^Referências de importação/.test(area)) {
      ctx.used.add(section.line);
      for (const block of section.blocks) note(ctx, title, block);
    } else if (
      /^(Convenções|Regras (transversais )?de resolução|Regras compartilhadas de invocação|Capacidade de Invocação\b|Criaturas\b)|regras compartilhadas$/.test(
        area
      )
    ) {
      ctx.used.add(section.line);
      for (const block of section.blocks) {
        if (block.kind === 'table') tableRule(ctx, title, block);
        else if (block.kind === 'bullets') registrationAside(ctx, title, block);
        else rule(ctx, title, block);
      }
    } else if (
      /^(?:Habilidades-base( do \p{L}+)?( \(\d+( registros)?\))?|Os \d+ registros de habilidades-base)$/u.test(
        area
      )
    ) {
      if (BASE_HEADING.test(title)) {
        headedAbility(ctx, section, BASE_HEADING, 'base');
      } else if (top) rules(section);
      else
        error(ctx, title, 'Título de habilidade-base inválido.', section.line);
    } else if (/^Arquétipos\b/.test(area)) {
      const slot = title.match(SLOT);
      const numbered = title.match(NUMBERED_SLOT);
      const plain =
        depth === 3 && !slot && !numbered ? title.match(PLAIN_SLOT) : null;
      const coded = title.match(CODED_SLOT);
      if (plain || coded) {
        const index = String(read.length + 1).padStart(2, '0');
        const name = (plain ?? coded)![1];
        current = archetype(ctx, section, index, name, undefined, true);
        read.push(current);
      } else if (slot || numbered) {
        const index = slot ? slot[1] : numbered![2];
        const row = catalog.get(index);
        // A heading in capitals takes the name as the list writes it.
        const name =
          row && fold(row.name) === fold(numbered?.[1] ?? '')
            ? row.name
            : (slot?.[2] ?? numbered![1]);
        current = archetype(ctx, section, index, name, row?.identity);
        read.push(current);
      } else if (current && ABILITY_HEADING.test(title)) {
        current.headed = true;
        headedAbility(
          ctx,
          section,
          ABILITY_HEADING,
          'archetype',
          current.entry.id
        );
      } else if (depth > 3) {
        // A table is data of one ability, even when abilities have headings.
        const tabled = section.blocks.some((b) => b.kind === 'table');
        if (current?.headed && !tabled)
          archetypeText(ctx, current.entry, section);
        else {
          const { id } = current?.entry ?? {};
          const headed = current?.headed
            ? ctx.kit.powers.filter((p) => p.archetypeId === id)
            : current?.powers;
          auxiliary(ctx, headed ?? [], section);
        }
      } else if (top) {
        readCatalog(section, catalog);
        rules(section);
      } else error(ctx, title, 'Título de arquétipo inválido.', section.line);
    } else if (techniques && group) {
      const general = group === 'gerais';
      if (TECHNIQUE_HEADING.test(title)) {
        if (!general && !owner) {
          error(ctx, title, 'Técnica exclusiva sem arquétipo.', section.line);
        }
        const { power, fields } = headedAbility(
          ctx,
          section,
          TECHNIQUE_HEADING,
          general ? 'general' : 'exclusive',
          general ? undefined : owner?.id
        );
        index.records.set(
          power.ref!,
          [power.name, String(power.level), fields.ativacao, fields.custo].map(
            indexCell
          )
        );
        continue;
      }
      // Also "Name - 3 técnicas exclusivas".
      const named = fold(
        title
          .replace(/^\d\d — /, '')
          .replace(SECTION_NUMBER, '')
          .replace(/^Técnicas exclusivas [—-] /, '')
          .replace(/ [—-] (?:\d+ )?técnicas exclusivas$/, '')
      );
      owner = ctx.kit.archetypes.find((a) => fold(a.name) === named);
      const heading = !!top || !!grouping;
      if (!general && !heading && !owner) {
        error(ctx, title, 'Arquétipo desconhecido.', section.line);
      }
      // General subtitles only group their table: there is no field for them.
      if (general && !heading) {
        skip(ctx, [section.line], 'subtítulo das técnicas gerais');
      } else ctx.used.add(section.line);
      for (const block of section.blocks) {
        if (owner && SHARED_REQUIREMENT.test(textOf(block))) {
          skip(ctx, block.lines, 'requisito já estruturado na exclusividade');
        } else if (block.kind !== 'table') rule(ctx, title, block);
        else if (isIndex(tableOf(block.raw).head.map(fold))) {
          readIndex(ctx, index, block);
        } else {
          rows(
            ctx,
            section,
            block,
            'tecnica',
            general ? 'general' : 'exclusive',
            owner?.id
          );
        }
      }
    } else if (techniques) {
      // What comes before the first group: rules of every technique, and
      // maybe one index of them all.
      ctx.used.add(section.line);
      for (const block of section.blocks) {
        if (
          block.kind === 'table' &&
          isIndex(tableOf(block.raw).head.map(fold))
        ) {
          readIndex(ctx, index, block);
        } else rule(ctx, section.title, block);
      }
    } else if (/^Imagem do card/.test(area)) {
      // The card art is a field of the class, not of the kit (see overlay).
      ctx.used.add(section.line);
      for (const block of section.blocks) {
        if (block.kind === 'image') skip(ctx, block.lines, 'arte do card');
        else note(ctx, title, block);
      }
    } else if (/^(Artes|Registro de mídia)/.test(area)) {
      media(ctx, section);
    }
  }
  checkIndex(ctx, index);
  read.forEach((a) => checkAbilityIndex(ctx, a));
  missingSummaries(ctx);
}

/** A document that summarizes its abilities must summarize every one. */
function missingSummaries(ctx: IParseContext) {
  const { powers } = ctx.kit;
  if (!powers.some((p) => p.summary)) return;
  for (const power of powers) {
    if (!power.summary) {
      error(ctx, power.ref ?? power.name, 'Habilidade sem resumo mecânico.');
    }
  }
}
