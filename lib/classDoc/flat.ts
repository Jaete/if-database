import type {
  IKitArchetype,
  IKitLevel,
  IKitPower,
} from '../../db/classes/classKit.d';
import { clean, fold, slugify } from '../raceDoc/text';
import { tableOf, type IBlock, type ISection } from './lines';
import {
  error,
  info,
  note,
  rule,
  skip,
  take,
  textOf,
  type IParseContext,
} from './parse';
import {
  ABILITY_HEADING,
  BASE_HEADING,
  headedAbility,
  isTabular,
  TECHNIQUE_HEADING,
} from './tabular';

/**
 * The fourth document layout: the headed abilities of `tabular`, under top
 * sections with no numbers, one "##" section per archetype, a progression
 * table of "Benefícios" and an appendix that numbers the archetypes.
 */

const APPENDIX = /^Apêndice (?:privado\b|administrativo [—-] Não publicar$)/;

export const isFlat = (sections: ISection[]) =>
  isTabular(sections) &&
  sections.some(
    (s) => s.depth === 2 && s.title === 'Informações fundamentais'
  ) &&
  !sections.some((s) => s.depth === 2 && /^\d+\. /.test(s.title));

const PROFILE_ROWS = [
  ['ofensividade', 'offense'],
  ['resistencia', 'resistance'],
  ['controle de campo', 'control'],
  ['mobilidade', 'mobility'],
  ['protecao de aliados', 'protection'],
] as const;

/** Name, roles-less header: arts and presentation under the class title. */
function classTitle(ctx: IParseContext, section: ISection) {
  ctx.kit.name = section.title;
  ctx.kit.slug = slugify(section.title);
  ctx.used.add(section.line);
  for (const block of section.blocks) {
    if (block.kind === 'image') {
      const image = block.raw[0].match(/^!\[(\p{L}+)[^\]]*\]\(([^)]+)\)/u);
      // The card art is a field of the class, not of the kit (see overlay).
      if (image?.[1] === 'Card') skip(ctx, block.lines, 'arte do card');
      else if (image?.[1] === 'Capa') {
        ctx.inline.set('capa', image[2]);
        take(ctx, block);
      }
      continue;
    }
    if (block.kind !== 'p') continue;
    const text = textOf(block);
    ctx.kit.description.push(text);
    if (!block.raw[0].startsWith('*')) {
      ctx.kit.identity ??= text.split(/(?<=[.!?]) +(?=\p{Lu})/u)[0];
    }
    take(ctx, block);
  }
}

/** The shared info table, plus what this document names differently. */
export function fundamentals(ctx: IParseContext, section: ISection) {
  info(ctx, section);
  const row = (label: string) => ctx.kit.info.find((i) => i.label === label);
  const weapons = row('Armas');
  if (weapons) weapons.label = 'Proficiências em armas';
  const type = row('Classe');
  if (type)
    ctx.kit.classType = `Classe ${type.value.toLocaleLowerCase('pt-BR')}`;
  // Mana is the class's own reserve rule (overlay): the die named here is Chi's.
  const chi = row('Dado de Chi');
  if (chi && /^d\d+$/.test(chi.value)) {
    ctx.kit.energyDie = `${chi.value} (Chi)`;
    ctx.kit.resourceLabel = 'Chi (PC)';
  }
}

const PICKS = /^(\d+) técnicas?$/;
const DEVELOPMENT = /^\+(\d+) pontos de atributo e (\d+) talento universal$/;
const MILESTONE = /^(?:escolha de arquétipo\b|habilidade de arquétipo$)/i;

/** "Nível | Prof / círculo máximo | Benefícios", gains split by ";". */
export function progression(ctx: IParseContext, section: ISection) {
  for (const block of section.blocks) {
    if (block.kind !== 'table') {
      rule(ctx, section.title, block);
      continue;
    }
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
          const development = item.match(DEVELOPMENT);
          if (picks) entry.techniquePicks = Number(picks[1]);
          else if (development) {
            entry.abilityScorePoints = Number(development[1]);
            entry.generalTalents = Number(development[2]);
          } else if (MILESTONE.test(item)) entry.archetypeMilestone = true;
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
}

/** name (folded) → number, from "Ordem de desenvolvimento | Arquétipo". */
function slotsOf(sections: ISection[]) {
  const slots = new Map<string, string>();
  for (const block of sections.flatMap((s) => s.blocks)) {
    if (block.kind !== 'table') continue;
    const { head, rows } = tableOf(block.raw);
    if (fold(head[0]) !== 'ordem de desenvolvimento') continue;
    for (const [index, name] of rows) slots.set(fold(name), index);
  }
  return slots;
}

export function archetypeBlock(
  ctx: IParseContext,
  entry: IKitArchetype,
  block: IBlock
) {
  const first = block.raw[0];
  const text = textOf(block);
  if (block.kind === 'image') {
    const image = first.match(/^!\[[^\]]*\]\(([^)]+)\)/);
    if (!image) return;
    ctx.inline.set(fold(entry.name), image[1]);
  } else if (block.kind === 'table') {
    const { rows } = tableOf(block.raw);
    const scores = PROFILE_ROWS.map(([label]) => {
      const row = rows.find((r) => fold(r[0]) === label);
      return Number(row?.[1]?.match(/^([1-5])\/5$/)?.[1]);
    });
    if (rows.length !== scores.length || !scores.every(Boolean)) {
      error(ctx, entry.name, 'Perfil inválido: cinco valores de 1/5 a 5/5.');
      return;
    }
    entry.profile = Object.fromEntries(
      PROFILE_ROWS.map(([, key], i) => [key, scores[i]])
    ) as unknown as IKitArchetype['profile'];
  } else if (first.startsWith('**Requisito racial:**')) {
    const value = text.replace(/^Requisito racial: */, '').replace(/\.$/, '');
    entry.availability = value === 'Nenhum' ? 'Geral' : value;
  } else if (first.startsWith('**CD:**')) {
    entry.dc = text.replace(/^CD: */, '').replace(/\.$/, '');
  } else if (block.kind === 'p') {
    entry.description.push(text);
  } else return;
  // Any other block is left unread, and fails the import.
  take(ctx, block);
}

export function parseFlat(ctx: IParseContext, sections: ISection[]) {
  const slots = slotsOf(sections);
  /** The "##" heading in force, or the appendix. */
  let area = '';
  let archetypes = false;
  let current: IKitArchetype | undefined;
  /** The archetype of the exclusive techniques being read. */
  let owner: IKitArchetype | undefined;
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
  for (const section of sections) {
    const { title, depth } = section;
    if (depth === 0) continue;
    if (APPENDIX.test(area) || APPENDIX.test(title)) {
      if (APPENDIX.test(title)) area = title;
      ctx.used.add(section.line);
      for (const block of section.blocks) {
        const version = block.raw[0].match(/^\*\*Versão:\*\* *(\d[\d.]*)/);
        if (version) ctx.kit.docVersion = version[1].replace(/\.$/, '');
        note(ctx, title, block);
      }
    } else if (depth === 1) {
      // "ISEKAI FANTASY 2.0" heads the file; the class follows.
      if (/^ISEKAI FANTASY\b/.test(title)) {
        skip(ctx, [section.line], 'cabeçalho do documento');
      } else classTitle(ctx, section);
    } else if (depth === 2) {
      area = title;
      owner = undefined;
      current = undefined;
      if (title === 'Informações fundamentais') {
        ctx.used.add(section.line);
        fundamentals(ctx, section);
      } else if (title === 'Progressão da classe') {
        ctx.used.add(section.line);
        progression(ctx, section);
      } else if (title === 'Arquétipos') {
        archetypes = true;
        rules(section);
      } else if (/^(?:Habilidades-base$|Técnicas )/.test(title)) {
        archetypes = false;
        rules(section);
      } else if (
        /^(?:Recursos e conjuração|Aprendizado e utilização)$/.test(title)
      ) {
        rules(section);
      } else if (archetypes) {
        // With no order table, the sections themselves are the order.
        const index = slots.size
          ? slots.get(fold(title))
          : String(ctx.kit.archetypes.length + 1).padStart(2, '0');
        if (!index) {
          error(ctx, title, 'Arquétipo fora da ordem de desenvolvimento.');
        }
        current = {
          id: slugify(title),
          index: index ?? '',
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
          archetypeBlock(ctx, current, block);
        }
        if (!current.profile) current.pending.push('Sem perfil.');
        ctx.overview.set(fold(title), {
          index: current.index,
          name: title,
          roles: [],
          availability: current.availability ?? '',
        });
      }
      // Any other section is left unread, and fails the import.
    } else if (area === 'Habilidades-base' && BASE_HEADING.test(title)) {
      headed(section, BASE_HEADING, 'base');
    } else if (current && ABILITY_HEADING.test(title)) {
      headed(section, ABILITY_HEADING, 'archetype', current.id);
    } else if (
      /^Técnicas gerais(?: \(\d+\))?$/.test(area) &&
      TECHNIQUE_HEADING.test(title)
    ) {
      headed(section, TECHNIQUE_HEADING, 'general');
    } else if (/^Técnicas exclusivas(?: de arquétipo| \(\d+\))$/.test(area)) {
      if (owner && TECHNIQUE_HEADING.test(title)) {
        headed(section, TECHNIQUE_HEADING, 'exclusive', owner.id);
      } else {
        owner = ctx.kit.archetypes.find((a) => fold(a.name) === fold(title));
        if (owner) rules(section);
        else error(ctx, title, 'Arquétipo desconhecido.', section.line);
      }
    } else if (
      area === 'Técnicas gerais e exclusivas' ||
      area === 'Aprendizado e utilização'
    ) {
      rules(section);
    }
  }
}
