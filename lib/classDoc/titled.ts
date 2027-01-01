import type { IKitArchetype, IKitPower } from '../../db/classes/classKit.d';
import { clean, fold, slugify } from '../raceDoc/text';
import { archetypeBlock, fundamentals, isFlat, progression } from './flat';
import { tableOf, type IBlock, type ISection } from './lines';
import { error, rule, skip, take, textOf, type IParseContext } from './parse';
import {
  ABILITY_HEADING,
  BASE_HEADING,
  headedAbility,
  TECHNIQUE_HEADING,
} from './tabular';

/**
 * The fifth document layout: the one of `flat`, with every archetype and the
 * technique area under "#" titles of their own, labelled lines for art, quote
 * and requirement, and "##" subheadings inside the text of an ability. The
 * private appendix is not kept, not even as a staff note.
 */

const ARCHETYPE_ART = /^\*\*Arte do arquétipo:\*\* *(\S+) *$/;
const APPENDIX = /^Apêndice privado\b/;
/** "##" headings of the layout; any other one after an ability is its text. */
const STRUCTURAL =
  /^(?:Apresentação|Texto do card|Informações fundamentais|Progressão d[ao] .+|Habilidades-base|Arquétipos|Aprendizado e utilização|Índice de técnicas gerais|Técnicas .+)$/;

export const isTitled = (sections: ISection[]) =>
  isFlat(sections) &&
  sections.some((s) =>
    s.blocks.some((b) => ARCHETYPE_ART.test(b.raw[0] ?? ''))
  );

const isAbility = (title: string) =>
  BASE_HEADING.test(title) ||
  ABILITY_HEADING.test(title) ||
  TECHNIQUE_HEADING.test(title);

/** Each ability with the subheadings that belong to its text. */
function withSubheadings(sections: ISection[]): ISection[] {
  const out: ISection[] = [];
  let open: ISection | undefined;
  for (const section of sections) {
    const { title, depth, line } = section;
    if (open && depth === 2 && !STRUCTURAL.test(title)) {
      open.blocks.push(
        { kind: 'p', lines: [line], raw: [title] },
        ...section.blocks
      );
    } else if (depth === 3 && isAbility(title)) {
      open = { ...section, blocks: [...section.blocks] };
      out.push(open);
    } else {
      open = undefined;
      out.push(section);
    }
  }
  return out;
}

const LABEL = /^\*\*(Capa|Card da classe|Citação):\*\* */;

function classTitle(ctx: IParseContext, section: ISection) {
  ctx.kit.name = section.title;
  ctx.kit.slug = slugify(section.title);
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    const label = block.raw[0].match(LABEL)?.[1];
    const value = clean(block.raw.join(' ').replace(LABEL, ''));
    // The card art is a field of the class, not of the kit (see overlay).
    if (label === 'Card da classe') skip(ctx, block.lines, 'arte do card');
    else if (label === 'Capa') {
      ctx.inline.set('capa', value);
      take(ctx, block);
    } else if (label === 'Citação') {
      ctx.kit.description.push(`*${value}*`);
      take(ctx, block);
    }
    // Any other block is left unread, and fails the import.
  }
}

/** "**Requisito:** …" and "**Especialidades:** …" in one paragraph. */
const OPENING =
  /^\*\*Requisito:\*\* *\p{Lu}\p{Ll}+ nível 3(?:; *(.+?))? *\n\*\*Especialidades:\*\* *(.+?) *$/u;

function archetypeParagraph(
  ctx: IParseContext,
  entry: IKitArchetype,
  block: IBlock
) {
  const art = block.raw[0].match(ARCHETYPE_ART);
  const opening = block.raw.join('\n').match(OPENING);
  if (art) ctx.inline.set(fold(entry.name), art[1]);
  else if (block.raw[0].startsWith('**Citação:**')) {
    entry.quote = textOf(block).replace(/^Citação: */, '');
  } else if (opening) {
    entry.availability = opening[1] ?? 'Geral';
    entry.roles = opening[2].split(', ');
  } else return archetypeBlock(ctx, entry, block);
  take(ctx, block);
}

/** The "Nível | name" indexes are never a source: they only have to match. */
function checkIndex(
  ctx: IParseContext,
  where: string,
  listed: string[][],
  powers: IKitPower[]
) {
  const written = listed.map(([level, name]) => `${level} ${name}`);
  const read = powers.map((p) => `${p.level} ${p.name}`);
  if (written.join('|') !== read.join('|')) {
    error(ctx, where, 'O índice diverge dos registros.');
  }
}

export function parseTitled(ctx: IParseContext, all: ISection[]) {
  let archetypes = false;
  let appendix = false;
  let current: IKitArchetype | undefined;
  /** The archetype of the exclusive techniques being read. */
  let owner: IKitArchetype | undefined;
  const indexes: {
    where: string;
    listed: string[][];
    of: (p: IKitPower) => boolean;
  }[] = [];
  const headed = (
    section: ISection,
    heading: RegExp,
    origin: IKitPower['origin'],
    archetypeId?: string
  ) => headedAbility(ctx, section, heading, origin, archetypeId, true);
  const rules = (section: ISection) => {
    ctx.used.add(section.line);
    for (const block of section.blocks) rule(ctx, section.title, block);
  };
  const prose = (section: ISection, put: (text: string) => void) => {
    ctx.used.add(section.line);
    for (const block of section.blocks) {
      if (block.kind !== 'p') continue;
      put(textOf(block));
      take(ctx, block);
    }
  };
  const index = (
    section: ISection,
    where: string,
    of: (p: IKitPower) => boolean
  ) => {
    ctx.used.add(section.line);
    for (const block of section.blocks) {
      if (block.kind !== 'table') rule(ctx, section.title, block);
      else {
        indexes.push({ where, listed: tableOf(block.raw).rows, of });
        take(ctx, block);
      }
    }
  };

  for (const section of withSubheadings(all)) {
    const { title, depth } = section;
    if (depth === 0) continue;
    appendix ||= APPENDIX.test(title);
    if (appendix) {
      const lines = section.blocks.flatMap((b) => b.lines);
      const version = section.blocks
        .map(textOf)
        .join(' ')
        .match(/\bversão v(\d+(?:\.\d+)*)/i);
      if (version) ctx.kit.docVersion = version[1];
      skip(ctx, [section.line, ...lines], 'apêndice privado');
    } else if (depth === 1) {
      current = undefined;
      owner = undefined;
      if (/^ISEKAI FANTASY\b/.test(title)) {
        skip(ctx, [section.line], 'cabeçalho do documento');
      } else if (!ctx.kit.name) classTitle(ctx, section);
      else if (/^Técnicas /.test(title)) {
        archetypes = false;
        rules(section);
      } else if (archetypes) {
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
        ctx.used.add(section.line);
        for (const block of section.blocks) {
          archetypeParagraph(ctx, current, block);
        }
        if (!current.profile) current.pending.push('Sem perfil.');
        ctx.overview.set(fold(title), {
          index: number,
          name: title,
          roles: current.roles,
          availability: current.availability ?? '',
        });
      }
    } else if (depth === 2) {
      if (title === 'Apresentação') {
        prose(section, (text) => ctx.kit.description.push(text));
      } else if (title === 'Texto do card') {
        prose(section, (text) => (ctx.kit.identity = text));
      } else if (title === 'Informações fundamentais') {
        ctx.used.add(section.line);
        fundamentals(ctx, section);
        ctx.kit.resourceLabel ??= 'MP';
      } else if (title === 'Progressão da classe') {
        ctx.used.add(section.line);
        progression(ctx, section);
      } else if (title === 'Arquétipos') {
        archetypes = true;
        rules(section);
      } else if (title === 'Progressão do arquétipo' && current) {
        const { id } = current;
        index(
          section,
          current.name,
          (p) => p.archetypeId === id && p.origin === 'archetype'
        );
      } else if (title === 'Índice de técnicas gerais') {
        index(section, title, (p) => p.origin === 'general');
      } else if (/^Técnicas d[oa] /.test(title)) {
        const name = fold(title.replace(/^Técnicas d[oa] /, ''));
        owner = ctx.kit.archetypes.find((a) => fold(a.name) === name);
        const id = owner?.id;
        if (!id) error(ctx, title, 'Arquétipo desconhecido.', section.line);
        index(
          section,
          title,
          (p) => p.archetypeId === id && p.origin === 'exclusive'
        );
      } else if (STRUCTURAL.test(title)) rules(section);
      // Any other section is left unread, and fails the import.
    } else if (BASE_HEADING.test(title)) {
      headed(section, BASE_HEADING, 'base');
    } else if (current && ABILITY_HEADING.test(title)) {
      headed(section, ABILITY_HEADING, 'archetype', current.id);
    } else if (TECHNIQUE_HEADING.test(title)) {
      headed(
        section,
        TECHNIQUE_HEADING,
        owner ? 'exclusive' : 'general',
        owner?.id
      );
    }
  }
  for (const { where, listed, of } of indexes) {
    checkIndex(ctx, where, listed, ctx.kit.powers.filter(of));
  }
}
