import type {
  IKitArchetype,
  IKitLevel,
  IKitPower,
} from '../../db/classes/classKit.d';
import { clean, fold, slugify, upperFirst } from '../raceDoc/text';
import { archetypeBlock } from './flat';
import { tableOf, type IBlock, type ISection } from './lines';
import {
  error,
  labelActivation,
  newPower,
  skip,
  take,
  textOf,
  type IParseContext,
} from './parse';
import { applyFields } from './powers';

/**
 * The sixth document layout: numberless "##" titles, one "###" record per
 * power headed "XX-B01 — Nome" whose level is a labelled line, "##"
 * subheadings inside the text of a record, and administrative sections that
 * are never kept. The texts of the player keep their Markdown.
 */

const RECORD = /^([A-Z]{2,5}-(?:B\d+|A\d+-\d+|T\d+)) [—-] ([^()]+)$/;
const ADMIN =
  /^(?:Instruções administrativas|Apêndice administrativo)\b.*não (?:exibir|publicar)/i;
const TECHNIQUES = /^Técnicas d[oa] /;
const EXCLUSIVES = /^Técnicas exclusivas [—-] (.+)$/;

const LABELS: Record<string, string> = {
  ativacao: 'ativacao',
  'gatilho/janela': 'gatilho',
  custo: 'custo',
  limite: 'limite',
  duracao: 'duracao',
  alcance: 'alcance',
  requisitos: 'requisitos',
};

export const isRecords = (sections: ISection[]) =>
  sections.some(
    (s) =>
      s.depth === 3 &&
      RECORD.test(s.title) &&
      s.blocks[0]?.raw[0].startsWith('**Nome:**')
  );

/** A block as written, so the screen can format it. */
const literal = (block: IBlock) =>
  block.raw.map((line) => line.trimEnd()).join('\n');

const isArchetype = (section: ISection) =>
  section.depth === 2 && !!section.blocks[0]?.raw[0].startsWith('**Frase:**');

/** "##" headings that belong to the text of the record before them. */
function withSubheadings(sections: ISection[]): ISection[] {
  const out: ISection[] = [];
  let open: ISection | undefined;
  for (const section of sections) {
    const { title, depth, line } = section;
    if (
      open &&
      depth === 2 &&
      !isArchetype(section) &&
      !TECHNIQUES.test(title) &&
      title !== 'Arquétipos' &&
      !EXCLUSIVES.test(title) &&
      !ADMIN.test(title)
    ) {
      open.blocks.push(
        { kind: 'p', lines: [line], raw: [`## ${title}`] },
        ...section.blocks
      );
    } else if (depth === 3 && RECORD.test(title)) {
      open = { ...section, blocks: [...section.blocks] };
      out.push(open);
    } else {
      open = undefined;
      out.push(section);
    }
  }
  return out;
}

const PROFILE_LINE = /^- [^:]+: *[1-5]\/5\.?$/;

/** The cover, the quote and the presentation under the class title. */
function classTitle(ctx: IParseContext, section: ISection) {
  ctx.kit.name = section.title;
  ctx.kit.slug = slugify(section.title);
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    const first = block.raw[0];
    const art = first.match(/^\*\*Imagem d[eo] (capa|card):\*\* *(\S+)/);
    if (art?.[1] === 'capa') ctx.inline.set('capa', art[2]);
    else if (art) {
      // The card art is a field of the class, not of the kit (see overlay).
      skip(ctx, block.lines, 'arte do card');
      continue;
    } else if (block.kind !== 'p') continue;
    else if (first.startsWith('**Frase:**')) {
      ctx.kit.description.push(`*${textOf(block).replace(/^Frase: */, '')}*`);
    } else {
      ctx.kit.description.push(literal(block));
      if (!first.startsWith('**')) {
        ctx.kit.identity ??= textOf(block).split(/(?<=[.!?]) +(?=\p{Lu})/u)[0];
      }
    }
    take(ctx, block);
  }
}

const INFO_NAMES: Record<string, string> = {
  Categoria: 'Classe',
  Salvaguardas: 'Salvaguardas',
  'Salvaguardas proficientes': 'Salvaguardas',
  Armas: 'Proficiências em armas',
};

/** "- Campo: valor." lines, as the header rows the screen knows. */
function fundamentals(ctx: IParseContext, section: ISection) {
  const push = (label: string, value: string) =>
    ctx.kit.info.push({ label, value, pending: [] });
  for (const block of section.blocks) {
    if (block.kind !== 'bullets') {
      error(ctx, section.title, 'Bloco não reconhecido nos fundamentos.');
      continue;
    }
    for (const line of block.raw) {
      const row = clean(line.replace(/^ *- /, '')).match(
        /^([^:]+): *(.+?)\.?$/
      );
      if (!row) {
        error(ctx, section.title, `Linha sem "campo: valor": ${line}`);
        continue;
      }
      const [, field, value] = row;
      if (field === 'Proteções') {
        const [armor, none] = value.split(/\. +(?=Não possui )/);
        push('Proficiências em armaduras', upperFirst(armor));
        // "Nenhuma…" grants nothing on the sheet.
        if (none) {
          push(
            'Proficiências em escudos',
            `Nenhuma (${none.charAt(0).toLowerCase()}${none.slice(1)})`
          );
        }
        continue;
      }
      const label = INFO_NAMES[field] ?? field;
      if (label === 'Classe') {
        const type = value.replace(/^Classe +/, '');
        ctx.kit.classType = `Classe ${type.toLocaleLowerCase('pt-BR')}`;
        push(label, type);
        continue;
      }
      if (label === 'Dado de Vida') ctx.kit.hitDie = value;
      if (label === 'Dado de Mana') ctx.kit.energyDie = value;
      // "d6" stays as written.
      push(label, /^d\d/.test(value) ? value : upperFirst(value));
    }
    take(ctx, block);
  }
}

const PICKS = /^(\d+) técnicas?$/;
const POINTS = /^\+(\d+) atributos$/;
const TALENTS = /^(\d+) talento universal$/;
const MILESTONE =
  /^(?:escolha de arquétipo|primeiro poder|poder de arquétipo)$/;

/** "Nível | Prof / círculo máximo | Benefícios", gains split by ";". */
function progression(ctx: IParseContext, section: ISection, block: IBlock) {
  const { head, rows } = tableOf(block.raw);
  if (head.map(fold).join() !== 'nivel,prof / circulo maximo,beneficios') {
    error(ctx, section.title, 'Colunas da progressão não reconhecidas.');
    return;
  }
  for (const row of rows) {
    const [first, proficiency, benefits = ''] = row;
    const level = Number(first);
    const entry: IKitLevel = {
      level,
      techniquePicks: 0,
      archetypeMilestone: false,
      abilityScorePoints: 0,
      generalTalents: 0,
      status: 'draft',
      pending: [],
    };
    const bonus = proficiency?.match(/^\+(\d+) \//);
    if (bonus) entry.proficiencyBonus = Number(bonus[1]);
    const gains = clean(benefits)
      .split('; ')
      .filter((item) => {
        const picks = item.match(PICKS);
        const points = item.match(POINTS);
        const talents = item.match(TALENTS);
        if (picks) entry.techniquePicks = Number(picks[1]);
        else if (points) entry.abilityScorePoints = Number(points[1]);
        else if (talents) entry.generalTalents = Number(talents[1]);
        else if (MILESTONE.test(item)) entry.archetypeMilestone = true;
        else return true;
        return false;
      });
    if (gains.length) entry.baseAbilities = gains.join('; ');
    if (!level) {
      error(ctx, section.title, `Linha inválida: ${row.join(' | ')}`);
    }
    ctx.kit.progression.push(entry);
  }
  take(ctx, block);
}

/** One "###" record: the labelled lines, then the full text. */
function record(
  ctx: IParseContext,
  section: ISection,
  origin: IKitPower['origin'],
  archetypeId?: string
) {
  const [, ref, name] = section.title.match(RECORD)!;
  ctx.used.add(section.line);
  const fields: Record<string, string> = {};
  const paragraphs: string[] = [];
  let level: number | undefined;
  let summary: string | undefined;
  let full = false;
  for (const block of section.blocks) {
    const label = block.raw[0].match(/^\*\*([^*:]+):\*\* *(.*)$/);
    if (full) {
      if (block.kind !== 'p' && block.kind !== 'bullets') {
        error(ctx, ref, 'Bloco não reconhecido na descrição.');
        continue;
      }
      paragraphs.push(literal(block));
    } else if (!label || block.raw.length > 1) {
      error(ctx, ref, 'Esperava uma linha "**Campo:** valor".');
      continue;
    } else {
      const key = fold(label[1]);
      const value = clean(label[2]);
      if (key === 'descricao completa') {
        full = true;
        if (value) paragraphs.push(value);
      } else if (key === 'nome') {
        if (value !== name) error(ctx, ref, '"Nome" diverge do título.');
      } else if (key === 'nivel minimo') level = Number(value);
      else if (key === 'resumo mecanico') summary = value;
      else if (LABELS[key] && fields[LABELS[key]] === undefined) {
        fields[LABELS[key]] = value;
      } else error(ctx, ref, `Rótulo desconhecido ou repetido: "${label[1]}".`);
    }
    take(ctx, block);
  }
  const absent = Object.values(LABELS).filter((f) => fields[f] === undefined);
  if (!level || !summary || !paragraphs.length || absent.length) {
    error(
      ctx,
      ref,
      `Registro incompleto (nível, resumo, descrição${absent.length ? `, ${absent.join(', ')}` : ''}).`
    );
  }
  const power = newPower(
    ctx,
    {
      ref,
      name,
      level,
      tags: [],
      summary,
      summaryOnly: false,
      labelled: true,
      description: paragraphs.join('\n\n'),
      tables: [],
    },
    origin
  );
  if (archetypeId) power.archetypeId = archetypeId;
  // "Nenhum" is how this document writes an empty field.
  for (const field of ['custo', 'requisitos']) {
    if (/^Nenhum\.?$/.test(fields[field] ?? '')) fields[field] = '—';
  }
  applyFields(power, { ...fields, ativacao: undefined });
  for (const cost of power.costs) {
    const spent = cost.text.match(/^(\d+) Fragmentos? Tempora(?:l|is)$/);
    if (spent) {
      cost.resource = 'fragmentos';
      cost.amount = Number(spent[1]);
    }
  }
  labelActivation(ctx, power, fields.ativacao);
  ctx.kit.powers.push(power);
}

/** "Frase", presentation and requirement in one paragraph, a line each. */
function archetypeOpening(
  ctx: IParseContext,
  entry: IKitArchetype,
  block: IBlock
) {
  const prose: string[] = [];
  for (const line of block.raw) {
    const quote = line.match(/^\*\*Frase:\*\* *(.+?) *$/);
    const requirement = line.match(/^\*\*Requisito:\*\* *(.+?) *$/);
    if (quote) entry.quote = clean(quote[1]);
    else if (!requirement) prose.push(line.trim());
    else if (requirement[1] === `${ctx.kit.name} nível 3`) {
      entry.availability = 'Geral';
    } else error(ctx, entry.name, `Requisito próprio: ${requirement[1]}`);
  }
  if (prose.length) entry.description.push(prose.join('\n'));
  take(ctx, block);
}

export function parseRecords(ctx: IParseContext, all: ISection[]) {
  let area = '';
  let current: IKitArchetype | undefined;
  /** The archetype of the exclusive techniques being read. */
  let owner: IKitArchetype | undefined;
  /** name (folded) → "level name" rows of its own index. */
  const indexes = new Map<string, string[]>();
  /** Loose text of a public section, headed and literal. */
  const rules = (section: ISection, heading?: string) => {
    ctx.used.add(section.line);
    if (heading) ctx.kit.sharedRules.push(heading);
    for (const block of section.blocks) {
      ctx.kit.sharedRules.push(literal(block));
      take(ctx, block);
    }
  };
  for (const section of withSubheadings(all)) {
    const { title, depth, line, blocks } = section;
    if (depth === 0) continue;
    const lines = () => [line, ...blocks.flatMap((b) => b.lines)];
    if (depth === 1) {
      const version = blocks
        .flatMap((b) => b.raw)
        .join('\n')
        .match(/^\*\*Versão:\*\* *(\d[\d.]*)/m);
      if (version) ctx.kit.docVersion = version[1].replace(/\.$/, '');
      skip(ctx, lines(), 'cabeçalho do documento');
    } else if (depth === 2 && ADMIN.test(title)) {
      area = title;
      skip(ctx, lines(), 'instruções administrativas');
    } else if (ADMIN.test(area) && depth > 2) {
      skip(ctx, lines(), 'instruções administrativas');
    } else if (depth === 2 && ctx.kit.name && isArchetype(section)) {
      const number = String(ctx.kit.archetypes.length + 1).padStart(2, '0');
      current = {
        id: slugify(title),
        index: number,
        name: title,
        roles: [],
        description: [],
        profile: null,
        requires: [],
        notes: [],
        status: 'draft',
        pending: [],
      };
      ctx.kit.archetypes.push(current);
      ctx.used.add(line);
      for (const block of blocks) {
        const art = block.raw[0].match(/^\*\*Imagem:\*\* *(\S+)/);
        if (block.raw[0].startsWith('**Frase:**')) {
          archetypeOpening(ctx, current, block);
        } else if (art) {
          ctx.inline.set(fold(title), art[1]);
          take(ctx, block);
        } else if (block.kind === 'p') {
          current.description.push(literal(block));
          take(ctx, block);
        }
        // Any other block is left unread, and fails the import.
      }
      ctx.overview.set(fold(title), {
        index: number,
        name: title,
        roles: [],
        availability: current.availability ?? '',
      });
    } else if (depth === 2) {
      area = title;
      current = undefined;
      const exclusive = title.match(EXCLUSIVES)?.[1];
      owner = exclusive
        ? ctx.kit.archetypes.find((a) => fold(a.name) === fold(exclusive))
        : undefined;
      if (exclusive) {
        ctx.used.add(line);
        if (!owner) error(ctx, title, 'Arquétipo desconhecido.', line);
      } else if (!ctx.kit.name) classTitle(ctx, section);
      else if (title === 'Fundamentos da classe') {
        ctx.used.add(line);
        fundamentals(ctx, section);
      } else if (title === 'Progressão da classe') {
        ctx.used.add(line);
        for (const block of blocks) {
          if (block.kind === 'table') progression(ctx, section, block);
          else {
            ctx.kit.sharedRules.push(literal(block));
            take(ctx, block);
          }
        }
      } else if (title === 'Poderes da classe') ctx.used.add(line);
      else if (title === 'Arquétipos' || TECHNIQUES.test(title)) {
        rules(section, `## ${title}`);
      }
      // Any other section is left unread, and fails the import.
    } else if (RECORD.test(title)) {
      const code = title.match(RECORD)![1].split('-')[1];
      if (code.startsWith('B')) record(ctx, section, 'base');
      else if (code.startsWith('A') && current) {
        record(ctx, section, 'archetype', current.id);
      } else if (code.startsWith('T') && owner) {
        record(ctx, section, 'exclusive', owner.id);
      } else if (code.startsWith('T') && TECHNIQUES.test(area)) {
        record(ctx, section, 'general');
      }
      // A record out of place is left unread, and fails the import.
    } else if (current && title === 'Perfil de combate') {
      ctx.used.add(line);
      for (const block of blocks) {
        const rows = block.raw.filter((l) => PROFILE_LINE.test(l));
        if (block.kind !== 'bullets' || rows.length !== block.raw.length) {
          error(ctx, current.name, 'Perfil não reconhecido.');
          continue;
        }
        // The table reader of the other layouts does the validation.
        archetypeBlock(ctx, current, {
          kind: 'table',
          lines: block.lines,
          raw: [
            '| Aspecto | Nota |',
            ...rows.map(
              (l) => `| ${l.slice(2).replace(/\.$/, '').replace(': ', ' | ')} |`
            ),
          ],
        });
      }
    } else if (current && title === 'Progressão do arquétipo') {
      ctx.used.add(line);
      for (const block of blocks) {
        if (block.kind !== 'table') continue;
        indexes.set(
          current.id,
          tableOf(block.raw).rows.map(([level, name]) => `${level} ${name}`)
        );
        take(ctx, block);
      }
    } else if (title === 'Técnicas gerais' && TECHNIQUES.test(area)) {
      rules(section);
    } else if (!current && !owner) {
      // Subsections of the rules, and the class's own profile.
      if (title === 'Perfil de combate') {
        ctx.used.add(line);
        ctx.kit.description.push(`### ${title}`);
        for (const block of blocks) {
          ctx.kit.description.push(literal(block));
          take(ctx, block);
        }
      } else rules(section, `### ${title}`);
    }
  }
  for (const archetype of ctx.kit.archetypes) {
    const read = ctx.kit.powers
      .filter((p) => p.origin === 'archetype' && p.archetypeId === archetype.id)
      .map((p) => `${p.level} ${p.name}`);
    if (indexes.get(archetype.id)?.join('|') !== read.join('|')) {
      error(ctx, archetype.name, 'O índice diverge dos registros.');
    }
    if (!archetype.profile) archetype.pending.push('Sem perfil.');
  }
}
