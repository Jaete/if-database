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
 * archetype abilities and techniques as whole table rows carrying their own
 * "ID" and fields. A subsection of an archetype ("####") belongs to the
 * description of the ability it is about.
 */

const BASE_HEADING = /^([A-Z]{2,5}-B\d+) — (.+?) \(n[íi]vel (\d+)\)$/;

export const isTabular = (sections: ISection[]) =>
  sections.some((s) => s.depth === 3 && BASE_HEADING.test(s.title));

/** Column or line label → the field it fills. */
const FIELD_OF: Record<string, string> = {
  ativacao: 'ativacao',
  ativacoes: 'ativacao',
  gatilho: 'gatilho',
  'gatilho / janela': 'gatilho',
  custo: 'custo',
  limite: 'limite',
  duracao: 'duracao',
  alcance: 'alcance',
  'alcance/requisito': 'alcance',
  requisito: 'requisitos',
  requisitos: 'requisitos',
};

/** A limit cell that says nothing but the frequency. */
const SIMPLE_LIMIT =
  /^1\/(?:turno próprio|turno|rodada|combate|descanso curto ou longo|descanso longo)$/;

/** Only PC and MP are read from longer cells ("2 PC + munição"). */
function costsOf(cell: string): IKitCost[] {
  return parseCosts(cell).map((cost) => {
    if (cost.amount !== undefined) return cost;
    // "munição de cada resposta; sem PC adicionais" is not a PC price.
    if (/\bsem (?:PC|MP)\b/.test(cost.text)) return cost;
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
    const limits = text ? limitOf(limit) : undefined;
    if (!text) power.limits = [{ max: 1, per: 'activation' }];
    else if (limits) power.limits = limits;
    // Anything else in the cell is kept for whoever writes the overlay.
    if (text && !SIMPLE_LIMIT.test(limit)) power.limitNote = limit;
  }
  labelActivation(ctx, power, fields.ativacao);
}

const powerText = (name: string, level: number, description: string) => ({
  name,
  level,
  tags: [],
  summaryOnly: false,
  labelled: false,
  description,
  tables: [],
});

// ── Base abilities ───────────────────────────────────────

const LABELLED = /^\*\*Ativaç(?:ão|ões):\*\*/;
/** A label whose bold marks are wrong would hide inside the previous field. */
const STRAY_LABEL =
  /\*\*|\b(?:Gatilho|Custo|Limite|Duração|Alcance|Requisito)\s*\**\s*:/i;

function baseAbility(ctx: IParseContext, section: ISection) {
  const [, ref, name, level] = section.title.match(BASE_HEADING)!;
  ctx.used.add(section.line);
  const fields: Record<string, string> = {};
  const paragraphs: string[] = [];
  let labelled = false;
  for (const block of section.blocks) {
    if (block.kind !== 'p') {
      error(ctx, ref, 'Bloco não reconhecido na habilidade-base.');
      continue;
    }
    if (LABELLED.test(block.raw[0])) {
      labelled = true;
      const parts = block.raw
        .join(' ')
        .split(/\*\*([^*:]+):\*\*/)
        .slice(1);
      for (let i = 0; i < parts.length; i += 2) {
        const field = FIELD_OF[fold(parts[i])];
        if (!field) error(ctx, ref, `Rótulo desconhecido: "${parts[i]}".`);
        else if (fields[field] !== undefined) {
          error(ctx, ref, `Rótulo repetido: "${parts[i]}".`);
        } else if (STRAY_LABEL.test(parts[i + 1])) {
          error(ctx, ref, `Rótulo sem negrito dentro de "${parts[i]}".`);
        } else fields[field] = clean(parts[i + 1]);
      }
    } else {
      paragraphs.push(textOf(block));
    }
    take(ctx, block);
  }
  if (!labelled) error(ctx, ref, 'Habilidade-base sem a linha de dados.');
  const power = newPower(
    ctx,
    powerText(name, Number(level), paragraphs.join('\n\n')),
    'base'
  );
  power.ref = ref;
  applyData(ctx, power, fields);
  ctx.kit.powers.push(power);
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
    (c) => !required.includes(c) && !Object.values(FIELD_OF).includes(c)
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
      powerText(fields[nameColumn], level, fields['descricao completa']),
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
    (p: IKitPower) => /\b(?:tabela|lista) propria\b/.test(fold(p.description)),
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
  const parts = [owner.description, section.title];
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

function archetype(
  ctx: IParseContext,
  section: ISection,
  index: string,
  name: string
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
  for (const block of section.blocks) {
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
      } else {
        powers.push(
          ...rows(ctx, section, block, 'habilidade', 'archetype', entry.id)
        );
      }
    } else if (block.kind === 'p') {
      const specialty = textOf(block).match(/^Especialidades: (.+?)\.?$/);
      if (specialty) {
        entry.roles = specialty[1].split(', ').map(upperFirst);
      } else {
        entry.description.push(textOf(block));
      }
      take(ctx, block);
    }
    // Any other block is left unread, and fails the import.
  }
  if (!entry.roles.length) {
    error(ctx, name, 'Arquétipo sem a linha "Especialidades:".');
  }
  if (!entry.profile) entry.pending.push('Sem perfil.');
  ctx.overview.set(fold(name), {
    index,
    name,
    roles: entry.roles,
    availability: 'Geral',
  });
  entry.availability = 'Geral';
  return powers;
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

/** Routes by the numbered top section; unknown pieces stay unconsumed. */
export function parseTabular(ctx: IParseContext, sections: ISection[]) {
  let area = '';
  let preambleOpen = true;
  /** Abilities of the archetype being read, for its subsections. */
  let owned: IKitPower[] = [];
  const rules = (section: ISection) => {
    ctx.used.add(section.line);
    for (const block of section.blocks) rule(ctx, section.title, block);
  };
  for (const section of sections) {
    const { title, depth } = section;
    const top = depth === 2 ? title.match(/^\d+\. (.+)$/) : null;
    if (top) area = top[1];
    if (depth === 1 && /Recurso:/.test(section.blocks[0]?.raw[0] ?? '')) {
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
      else if (title === 'Progressão') progression(ctx, section);
      else rules(section);
    } else if (/^Convenções/.test(area)) {
      rules(section);
    } else if (area === 'Habilidades-base') {
      if (BASE_HEADING.test(title)) baseAbility(ctx, section);
      else if (top) rules(section);
      else
        error(ctx, title, 'Título de habilidade-base inválido.', section.line);
    } else if (area === 'Arquétipos') {
      const slot = title.match(/^(\d\d)\/\d\d — (.+)$/);
      if (slot) owned = archetype(ctx, section, slot[1], slot[2]);
      else if (depth > 3) auxiliary(ctx, owned, section);
      else if (top) rules(section);
      else error(ctx, title, 'Título de arquétipo inválido.', section.line);
    } else if (/^Técnicas (gerais|exclusivas)/.test(area)) {
      const general = area.startsWith('Técnicas gerais');
      const slot = title.match(/^\d\d — (.+)$/);
      const owner = ctx.kit.archetypes.find(
        (a) => fold(a.name) === fold(slot?.[1] ?? '')
      );
      if (!general && !top && !owner) {
        error(ctx, title, 'Arquétipo desconhecido.', section.line);
      }
      // General subtitles only group their table: there is no field for them.
      if (general && !top) {
        skip(ctx, [section.line], 'subtítulo das técnicas gerais');
      } else ctx.used.add(section.line);
      for (const block of section.blocks) {
        if (block.kind !== 'table') rule(ctx, title, block);
        else {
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
    } else if (/^(Artes|Registro de mídia)/.test(area)) {
      media(ctx, section);
    }
  }
}
