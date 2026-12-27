import type {
  IKitArchetype,
  IKitCost,
  IKitPower,
} from '../../db/classes/classKit.d';
import { clean, fold, slugify, upperFirst } from '../raceDoc/text';
import { tableOf, type ISection } from './lines';
import {
  error,
  imageOf,
  labelActivation,
  newPower,
  note,
  progression,
  rule,
  skip,
  take,
  textOf,
  type IParseContext,
} from './parse';
import {
  applyFields,
  FIELD_LABELS,
  limitOf,
  OPEN_LIMIT,
  parseCosts,
  readPower,
  type IPowerText,
} from './powers';

/**
 * The second document layout: numbered top sections, archetype abilities as
 * "Nível N — Nome." with their data in tags, and techniques as whole table rows
 * ("ID | Técnica | Nível | Descrição completa"). Only what the text itself
 * writes is read; the rest belongs to the overlay.
 */

const IDENTITY = /^\d+\. Identidade e ficha$/;

export const isCompact = (sections: ISection[]) =>
  sections.some((s) => s.depth === 2 && IDENTITY.test(s.title));

const sentences = (text: string) => text.split(/(?<=[.!?]) +(?=\p{Lu})/u);

/** "a, b e c" → the three of them, capitalized. */
const items = (text: string) =>
  text
    .split(/, | e (?=[^,]*$)/)
    .map((item) => upperFirst(item.trim()))
    .filter(Boolean);

const noteAll = (ctx: IParseContext, section: ISection) => {
  ctx.used.add(section.line);
  for (const block of section.blocks) note(ctx, section.title, block);
};

/** Notes to whoever maintains the market, inside public prose. */
const EDITORIAL_PROSE = /depend[êe]ncias? editoria|registrar a pend[êe]ncia/i;

// ── Header and identity ──────────────────────────────────

/** "**Edição editorial:** …", "**Estado:** …": one paragraph, several fields. */
function header(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    block.raw.forEach((line, i) => {
      const version = line.match(/^\*\*Edição editorial:\*\*.*?\bv(\d[\d.]*)/);
      if (version) ctx.kit.docVersion = version[1];
      if (/^\*\*Estado:\*\*/.test(line)) {
        ctx.kit.notes.push({ section: 'nota-editorial', text: clean(line) });
        ctx.used.add(block.lines[i]);
      } else if (version) {
        ctx.used.add(block.lines[i]);
      } else {
        skip(ctx, [block.lines[i]], 'dados administrativos do documento');
      }
    });
  }
}

/** The sheet writes its labels in the plural; this layout may not. */
const LABELS: Record<string, string> = {
  'Proficiência em armas': 'Proficiências em armas',
  'Proficiência em armaduras': 'Proficiências em armaduras',
};

function identity(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind === 'table') {
      for (const [field, value] of tableOf(block.raw).rows) {
        const label = LABELS[field] ?? field;
        ctx.kit.info.push({ label, value, pending: [] });
        if (label === 'Dado de Vida') ctx.kit.hitDie = value;
        if (label === 'Dado de Energia') {
          ctx.kit.energyDie = value;
          ctx.kit.resourceLabel = value.match(/\p{L}+ \(P[CM]\)/u)?.[0];
        }
        if (label === 'Funções') {
          ctx.kit.roles = items(value.replace(/, conforme [^,]+$/, ''));
        }
      }
      take(ctx, block);
    } else if (!ctx.kit.info.length) {
      const text = textOf(block);
      ctx.kit.description.push(text);
      ctx.kit.identity ??= sentences(text)[0];
      take(ctx, block);
    } else if (EDITORIAL_PROSE.test(textOf(block))) {
      note(ctx, section.title, block);
    } else {
      rule(ctx, section.title, block);
    }
  }
}

function levels(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  progression(ctx, section);
  // This layout separates the abilities of a level with commas.
  for (const level of ctx.kit.progression) {
    level.baseAbilities &&= level.baseAbilities.replace(/, /g, '; ');
  }
}

/** A subsection of the identity, as one rule under its own heading. */
function titledRule(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    const before = ctx.kit.sharedRules.length;
    rule(ctx, section.title, block);
    if (ctx.kit.sharedRules.length > before) {
      ctx.kit.sharedRules[before] =
        `${section.title}: ${ctx.kit.sharedRules[before]}`;
    }
  }
}

// ── Powers ───────────────────────────────────────────────

const ACTION = /^(Passiva|Reação|Ação (?:Padrão|Bônus|Completa))\b/;

/** "3 PC", "+1 PC", "1 PC adicional", "1 PC/tentativa". */
function costOf(text: string): IKitCost[] {
  const simple = text.match(/^\+?(\d+) PC(?: adicional)?$/);
  if (simple) return [{ text, resource: 'pc', amount: Number(simple[1]) }];
  return parseCosts(text).map((c) =>
    c.resource || !/\bPC\b/.test(c.text) ? c : { ...c, resource: 'pc' }
  );
}

const AMOUNT = /\d+ (?:PC|MP|muni[çc](?:ão|ões))(?![\p{L}])/u;
const TIME_UNIT = '(?:turnos?|rodadas?|minutos?|horas?)';
/** A span, or "Até" followed by a moment or a span ("Até 3 alvos" is not). */
const DURATION = new RegExp(
  `^(?:\\d+ ${TIME_UNIT}|Até (?:(?:o )?(?:início|começo|fim|final) d[oae] |[oa] )?(?:(?:seu|sua|próximo|próxima) )*(?:\\d+ )?(?:${TIME_UNIT}|combate|cena|descanso))(?![\\p{L}])`,
  'u'
);
const RANGE = /^(?:(?:Alcance|Raio|Cone|Linha) )?\d+ m(?:etros?)?(?: |$)/;

/** What the tags of a header write, field by field. */
function readTags(power: IKitPower) {
  const type = power.tags.find((t) => ACTION.test(t));
  if (type) power.type = type;
  const costs = power.tags
    .filter((t) => /\bPC\b/.test(t) || AMOUNT.test(t))
    .flatMap(costOf);
  if (costs.length) power.costs = costs;
  const limits = power.tags.flatMap((t) => limitOf(t) ?? []);
  if (limits.length) power.limits = limits;
  const duration = power.tags.find((t) => DURATION.test(t));
  if (duration) power.duration = duration;
  const range = power.tags.find((t) => RANGE.test(t));
  if (range) power.range = range;
  // "1 PC/tentativa" is a price, not a limit.
  const open = power.tags.find(
    (t) => !limitOf(t) && !AMOUNT.test(t) && OPEN_LIMIT.test(t)
  );
  if (open) power.limitNote = open;
}

const UNIT = '(?:PC|MP|muni[çc](?:ão|ões))';
const OPENING_COST = new RegExp(
  `^\\+?\\d+ ${UNIT}(?: adicional)?(?: e \\d+ ${UNIT})*(?![\\p{L}\\d])`,
  'u'
);

/** The same, from the opening words of a technique's row. */
function readOpening(power: IKitPower) {
  const [first] = sentences(power.description);
  const type = first.match(ACTION)?.[1];
  if (type) power.type = type;
  const cost = first
    .replace(ACTION, '')
    .replace(/^[,.] */, '')
    .match(OPENING_COST);
  if (cost) power.costs = costOf(cost[0]);
  const limits = limitOf(first);
  if (limits) power.limits = limits;
  const open = !limits && first.match(OPEN_LIMIT)?.[0];
  if (open && !AMOUNT.test(open)) power.limitNote = open;
}

const FULL = /(^|\n\n)Descrição completa: *(.)/g;

/** Labelled lines win over the tags read after `newPower` applied them. */
const applyLines = (power: IKitPower, { fields }: IPowerText) => {
  applyFields(power, { ...fields, requisitos: undefined });
};

const unlabelled = (text: string) =>
  text.replace(FULL, (_m, gap: string, c: string) => gap + c.toUpperCase());

/** "Name — níveis 1/11/17": one power per rank, named by the progression. */
function ranksOf(ctx: IParseContext, text: IPowerText): IPowerText[] {
  const ranked = text.name.match(/^(.+?) — n[íi]veis (\d+(?:\/\d+)+)$/);
  if (!ranked) return [text];
  const [, title, list] = ranked;
  const word = fold(title).split(' ')[0];
  return list.split('/').map((level) => {
    const name = ctx.kit.progression
      .find((l) => l.level === Number(level))
      ?.baseAbilities?.split('; ')
      .find((n) => fold(n).split(' ')[0] === word && / [IVX]+$/.test(n));
    if (!name) {
      error(ctx, title, `A progressão não nomeia o estágio do nível ${level}.`);
    }
    return { ...text, name: name ?? title, level: Number(level) };
  });
}

function baseAbilities(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind !== 'power') {
      rule(ctx, section.title, block);
      continue;
    }
    const read = readPower(block.raw);
    read.description = unlabelled(read.description);
    for (const text of ranksOf(ctx, read)) {
      const power = newPower(ctx, text, 'base');
      if (!power.level) error(ctx, power.name, 'Habilidade sem nível.');
      readTags(power);
      applyLines(power, text);
      ctx.kit.powers.push(power);
    }
    take(ctx, block);
  }
}

// ── Archetypes ───────────────────────────────────────────

const PROFILE_KEYS = [
  'offense',
  'resistance',
  'control',
  'mobility',
  'protection',
] as const;

/** "**Requisito:** … **Perfil:** 5/4/2/2/1. Especialidade: …". */
function profileLine(ctx: IParseContext, entry: IKitArchetype, line: string) {
  const match = clean(line).match(
    /^(?:Requisito: (.+?) )?Perfil: (.+?) Especialidade: (.+)$/
  );
  if (!match) return false;
  const [, requirement, profile, rest] = match;
  entry.availability = requirement ? upperFirst(requirement) : 'Geral';
  const values = (profile.match(/\d+/g) ?? []).map(Number);
  if (values.length === 5 && values.every((v) => v >= 1 && v <= 5)) {
    entry.profile = Object.fromEntries(
      PROFILE_KEYS.map((key, i) => [key, values[i]])
    ) as unknown as IKitArchetype['profile'];
  }
  const [specialty, ...remarks] = sentences(rest);
  const [list, ...aside] = specialty.replace(/\.$/, '').split('; ');
  entry.roles = items(list);
  const notes = remarks.filter((s) => /pend[êe]ncia|teste de arena/i.test(s));
  entry.notes.push(...notes);
  const prose = [
    ...aside.map((s) => `${upperFirst(s)}.`),
    ...remarks.filter(
      (s) => !notes.includes(s) && s !== 'Sem requisito racial.'
    ),
  ];
  entry.description.push(...prose);
  return true;
}

function archetype(
  ctx: IParseContext,
  section: ISection,
  index: string,
  name: string
) {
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
    status: 'draft',
    pending: [],
  };
  ctx.kit.archetypes.push(entry);
  for (const block of section.blocks) {
    if (block.kind === 'p') {
      block.raw.forEach((line, i) => {
        if (/^\*[^*].*\*$/.test(line.trim()) && !entry.quote) {
          entry.quote = clean(line);
        } else if (!profileLine(ctx, entry, line)) {
          entry.description.push(clean(line));
        }
        ctx.used.add(block.lines[i]);
      });
    } else if (block.kind === 'power') {
      const text = readPower(block.raw);
      const titled = text.name.match(/^Nível (\d+) — (.+)$/);
      if (!titled) {
        error(ctx, text.name, 'Habilidade de arquétipo sem "Nível N —".');
        continue;
      }
      const power = newPower(
        ctx,
        { ...text, name: titled[2], level: Number(titled[1]) },
        'archetype'
      );
      power.archetypeId = id;
      readTags(power);
      applyLines(power, text);
      ctx.kit.powers.push(power);
      take(ctx, block);
    }
    // Any other block is left unread, and fails the import.
  }
  if (!entry.profile) entry.pending.push('Sem perfil.');
  ctx.overview.set(fold(name), {
    index,
    name,
    roles: entry.roles,
    availability: entry.availability ?? '',
  });
}

// ── Techniques ───────────────────────────────────────────

function techniques(
  ctx: IParseContext,
  section: ISection,
  archetypeName?: string
) {
  ctx.used.add(section.line);
  const owner = ctx.kit.archetypes.find(
    (a) => fold(a.name) === fold(archetypeName ?? '')
  );
  if (archetypeName && !owner) {
    error(ctx, section.title, 'Arquétipo desconhecido.', section.line);
  }
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      rule(ctx, section.title, block);
      continue;
    }
    const { head, rows } = tableOf(block.raw);
    const columns = head.map(fold);
    const required = ['id', 'tecnica', 'nivel', 'descricao completa'];
    if (
      required.some((c) => !columns.includes(c)) ||
      columns.some((c) => !required.includes(c) && !FIELD_LABELS.includes(c))
    ) {
      error(ctx, section.title, 'Colunas de técnicas não reconhecidas.');
      continue;
    }
    for (const row of rows) {
      const fields = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
      const {
        id: ref,
        tecnica: name,
        nivel: level,
        'descricao completa': description,
      } = fields;
      if (row.length !== columns.length || !Number(level)) {
        error(ctx, section.title, `Linha inválida: ${row.join(' | ')}`);
        continue;
      }
      const power = newPower(
        ctx,
        {
          name,
          level: Number(level),
          tags: [],
          summaryOnly: false,
          labelled: false,
          description,
          tables: [],
        },
        archetypeName ? 'exclusive' : 'general'
      );
      power.ref = ref;
      if (owner) power.archetypeId = owner.id;
      readOpening(power);
      applyFields(power, fields);
      labelActivation(ctx, power, fields.ativacao);
      ctx.kit.powers.push(power);
    }
    take(ctx, block);
  }
}

// ── Media ────────────────────────────────────────────────

/** "ID | Arte | URL", with no inline images. */
function media(ctx: IParseContext, section: ISection) {
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      note(ctx, section.title, block);
      continue;
    }
    const { head, rows } = tableOf(block.raw);
    const art = head.findIndex((h) => fold(h) === 'arte');
    const url = head.findIndex((h) => fold(h) === 'url');
    if (art < 0 || url < 0) {
      error(ctx, section.title, 'Colunas do registro de mídia.');
      continue;
    }
    for (const row of rows) {
      const cover = / — Capa de classe$/.test(row[art]);
      const key = cover ? ctx.kit.name : row[art];
      ctx.media.set(fold(key), imageOf(key, row[url]).url);
    }
    take(ctx, block);
  }
}

/** Routes by the numbered top section; unknown pieces stay unconsumed. */
export function parseCompact(ctx: IParseContext, sections: ISection[]) {
  let area = '';
  for (const section of sections) {
    const { title, depth } = section;
    if (depth === 0) continue;
    const top = depth === 2 ? title.match(/^\d+\. (.+)$/) : null;
    if (top) area = top[1];
    if (depth === 1) {
      const name = title.split(' — ').at(-1)!;
      ctx.kit.name = upperFirst(name.toLocaleLowerCase('pt-BR'));
      ctx.kit.slug = slugify(name);
      ctx.used.add(section.line);
    } else if (!area) {
      header(ctx, section);
    } else if (area === 'Identidade e ficha') {
      if (top) identity(ctx, section);
      else if (title === 'Progressão') levels(ctx, section);
      else titledRule(ctx, section);
    } else if (area === 'Habilidades-base') {
      baseAbilities(ctx, section);
    } else if (area === 'Arquétipos') {
      const slot = title.match(/^(\d\d)\/\d\d — (.+)$/);
      if (slot) archetype(ctx, section, slot[1], slot[2]);
      else if (top) {
        ctx.used.add(section.line);
        for (const block of section.blocks) rule(ctx, title, block);
      }
    } else if (area.startsWith('Catálogo de Técnicas')) {
      const exclusive = title.match(/^Exclusivas — (.+?) \(\d+[–-]\d+\)$/);
      if (top) {
        ctx.used.add(section.line);
        for (const block of section.blocks) rule(ctx, title, block);
      } else if (exclusive) techniques(ctx, section, exclusive[1]);
      else if (title.startsWith('Gerais — ')) techniques(ctx, section);
    } else if (area.startsWith('Registro visual')) {
      media(ctx, section);
    } else if (
      /^(Instruções administrativas|Revisão posterior|Continuidade)/.test(area)
    ) {
      noteAll(ctx, section);
    }
  }
}
