/**
 * An animal or companion sheet in markdown into the stored shape of a species.
 * Pure. Same rules as the summon sheet: texts stay as written and what is not
 * understood is reported with its original words.
 */
import type {
  IDiet,
  IFood,
  ISummon,
  ISummonForm,
  ISummonPower,
  IYield,
  TFormStage,
  TFormVariant,
} from '../../db/summons/summon';
import { fold } from '../raceDoc/text';
import { SUMMON_LIMITS } from '../summon/validate';
import {
  fillFromPact,
  readAbility,
  readSummoning,
  type ITexts,
} from './blocks';
import { isAbsent } from './fields';
import {
  BARE_LABEL,
  emptyTexts,
  END_MARK,
  idFrom,
  IGNORED,
  joined,
  LABEL,
  PREAMBLE,
  prune,
  textOf,
} from './parse';
import { readSections, type ISection, type TBlock } from './read';
import { readAttributes, readStats } from './sheet';
import {
  columnOf,
  kindOf,
  MESSAGES,
  NAME_ROW,
  onceIn,
  reportUnusedCells,
  rowsOf,
  type IContext,
  type IRow,
  type TTable,
} from './tables';
import {
  SUMMON_DOC_LIMITS,
  type ISummonDocRefs,
  type ISummonDocResult,
} from './types';
import { createReport } from './warnings';

const FORM_HEADING = /^forma *:/;
const ABILITY_HEADING = /^habilidade *: */i;
const DIET = /^alimentacao\b/;
const DROPS = /^drops\b/;
const PRODUCTS = /^(?:producao\b|recursos produzidos)/;
const EVOLUTION = /^como evolui\b/;
const NOTES = /^anotacoes\b/;
/** Headings of the model that hold blocks, besides the species texts. */
const MODEL_HEADING =
  /^(?:identidade|informacoes gerais|forma *:|habilidades?\b|alimentacao\b|drops\b|producao\b|recursos produzidos)/;
const SPECIES_TEXT = /^(?:resumo|descricao)\b/;
/** A branch written outside its "Forma:" block, which may be a secret one. */
const LOOSE_BRANCH = /^(?:mutacao|forma alternativa|variante|ramo)\b/;
const PACT_ROW = /^(?:alcance de manifestacao|distancia maxima)/;

const STAGES: Record<string, TFormStage> = {
  bebe: 'baby',
  adolescente: 'adolescent',
  adulto: 'adult',
  adulta: 'adult',
};

const VARIANTS: Record<string, TFormVariant | null> = {
  mutacao: 'mutation',
  'forma alternativa': 'alternative',
  alternativa: 'alternative',
  'linha principal': null,
};

const FOOD_LISTS = [
  [/^(?:alimentos )?aceitos\b/, 'accepted'],
  [/^(?:alimentos )?preferidos\b/, 'preferred'],
  [/^(?:alimentos )?inadequados\b/, 'unsuitable'],
] as const;

/** Meta rows of a form; every other row is part of its statistics. */
const FORM_ROWS = [
  [/^(?:estagio|fase)$/, 'stage'],
  [/^tipo(?: da forma)?$/, 'variant'],
  [/^evolui de$/, 'parent'],
  [/^como evolui$/, 'evolution'],
  [/^visibilidade$/, 'visibility'],
  [/^criatura do bestiario$/, 'monster'],
  [/^usar a ficha(?: do bestiario)?$/, 'useSheet'],
  [/^imagem(?: da forma)?(?: \(link\))?$/, 'image'],
  [/^anotacoes(?: da (?:equipe|staff))?$/, 'staffNotes'],
] as const;

type TFormField = (typeof FORM_ROWS)[number][1];

const lineOfSections = (section: ISection) => [
  section,
  ...[...section.parents].reverse(),
];

const headingMatch = (section: ISection, pattern: RegExp) =>
  lineOfSections(section).find((s) => pattern.test(s.key));

const afterColon = (text: string) => text.slice(text.indexOf(':') + 1).trim();

/**
 * The sections that belong to a block the model does not have, such as
 * "Mutação: X" and what is written under or right after it. Nothing of them
 * may become public text of the species.
 */
function outsideModel(sections: ISection[], identity: ISection) {
  const titles = new Set([identity, ...identity.parents]);
  const outside = new Set<ISection>();
  /** Level of the last unknown heading still open. */
  let open: number | undefined;
  for (const section of sections) {
    if (!section.level) continue;
    const isText = SPECIES_TEXT.test(section.key);
    const known = titles.has(section) || MODEL_HEADING.test(section.key);
    if (known) {
      if (open !== undefined && section.level <= open) open = undefined;
    } else if (!isText) {
      open = Math.min(open ?? section.level, section.level);
    }
    const foreign = section.parents.some((p) => outside.has(p));
    if (
      (!known && !isText) ||
      (isText && (foreign || (open !== undefined && section.level >= open)))
    ) {
      outside.add(section);
    }
  }
  return outside;
}

/** Rows without any value say nothing: a blank line of the template. */
const written = (table: TTable): TTable => ({
  ...table,
  rows: table.rows.filter((row) => row.slice(1).some((c) => !isAbsent(c))),
});

const tablesOf = (section: ISection) =>
  section.blocks.flatMap((b) => (b.t === 'table' ? [b] : []));

const isAbility = (table: TTable) =>
  table.rows.some((row) => fold(row[0] ?? '') === 'ativacao');

const isUrl = (value: string) => /^https?:\/\/\S+$/.test(value);

/** Null when the text has no species table. */
export function parseAnimalDoc(markdown: string): ISummonDocResult | null {
  if (markdown.length > SUMMON_DOC_LIMITS.bytes) return null;
  const report = createReport();
  const all = readSections(markdown, report);
  const sections = all.filter(
    (s) => ![s, ...s.parents].some((one) => IGNORED.test(one.key))
  );

  const identity = sections
    .flatMap((section) =>
      tablesOf(section).map((table) => ({ table, section }))
    )
    .find(({ table }) => rowsOf(table).some((r) => NAME_ROW.test(r.key)));
  if (!identity) return null;

  const summon: ISummon = {
    slug: '',
    name: '',
    status: 'draft',
    forms: [],
    powers: [],
    levels: [],
    categories: ['animal'],
  };
  const refs: ISummonDocRefs = {
    bestiary: {},
    unstatedHidden: [],
    unstatedParent: [],
    unstatedSheet: [],
    defaultedActor: [],
  };
  const context: IContext = { report, names: {} };

  // ── Identity ──

  const where = identity.section.title;
  const once = onceIn(report, where);
  const TEXTS = {
    titulo: 'title',
    familia: 'family',
    natureza: 'nature',
    elemento: 'element',
    papel: 'role',
    habitat: 'habitat',
  } as const;
  for (const { key, value, line } of rowsOf(written(identity.table))) {
    if (NAME_ROW.test(key)) {
      if (once('name', line)) summon.name = value;
      continue;
    }
    if (Object.hasOwn(TEXTS, key)) {
      const field = TEXTS[key as keyof typeof TEXTS];
      if (once(field, line)) summon[field] = value;
    } else if (/^icone/.test(key)) {
      if (!isUrl(value)) report.add(where, MESSAGES.value, line);
      else if (once('icon', line)) summon.icon = value;
    } else if (/^categoria/.test(key)) {
      if (/invocac/.test(fold(value))) summon.categories = ['summon', 'animal'];
    } else report.add(where, MESSAGES.row, line);
  }
  reportUnusedCells(written(identity.table), 'identity', where, report);
  if (summon.name) context.names.summonName = summon.name;
  else report.add(where, 'Falta o nome da espécie; preencha antes de salvar.');
  const asSummon = !!summon.categories?.includes('summon');

  // ── Which section is what ──

  const abilityRoots = new Set(
    sections.filter((s) => tablesOf(s).some(isAbility))
  );
  const formRoots = sections.filter((s) => FORM_HEADING.test(s.key));
  const abilityOf = (s: ISection) =>
    lineOfSections(s).find((one) => abilityRoots.has(one));
  const formOf = (s: ISection) => headingMatch(s, FORM_HEADING);
  const yieldKind = (s: ISection) =>
    headingMatch(s, DROPS)
      ? ('drops' as const)
      : headingMatch(s, PRODUCTS)
        ? ('products' as const)
        : undefined;

  interface IDraftForm {
    form: ISummonForm;
    section: ISection;
    meta: Partial<Record<TFormField, { value: string; line: string }>>;
    texts: Record<'description' | 'evolution' | 'staffNotes', string[]>;
    stats: TTable[];
    attributes: TTable[];
  }
  const drafts = new Map<ISection, IDraftForm>(
    formRoots.map((section) => [
      section,
      {
        form: { id: '', name: afterColon(section.name), sheet: {} },
        section,
        meta: {},
        texts: { description: [], evolution: [], staffNotes: [] },
        stats: [],
        attributes: [],
      },
    ])
  );
  const abilityTexts = new Map<ISection, ITexts>(
    [...abilityRoots].map((s) => [s, emptyTexts()])
  );

  const species = emptyTexts();
  const diet: Required<Pick<IDiet, 'accepted' | 'preferred' | 'unsuitable'>> = {
    accepted: [],
    preferred: [],
    unsuitable: [],
  };
  let dietType: string | undefined;
  const dietNotes: string[] = [];
  const yieldRows: {
    kind: 'drops' | 'products';
    section: ISection;
    record: Omit<IYield, 'id' | 'formIds'>;
    forms: string;
    line: string;
  }[] = [];

  const unknownTable = (section: ISection, table: TTable) => {
    if (written(table).rows.length) {
      report.add(
        section.title,
        'Tabela desconhecida, não importada.',
        textOf(written(table))
      );
    }
  };

  const food = (item: string): IFood => {
    const [name, ...note] = item.split(/ +[—–-] +/);
    return {
      name: name.trim(),
      ...(note.length ? { note: note.join(' - ').trim() } : {}),
    };
  };

  const readDietTable = (section: ISection, table: TTable) => {
    reportUnusedCells(written(table), 'identity', section.title, report);
    for (const { key, value, line } of rowsOf(written(table))) {
      if (/^(?:tipo(?: de dieta)?|dieta)$/.test(key)) {
        if (dietType === undefined) dietType = value;
        else report.add(section.title, MESSAGES.repeated, line);
      } else if (/^(?:observacoes|condicoes especiais)/.test(key)) {
        dietNotes.push(value);
      } else report.add(section.title, MESSAGES.row, line);
    }
  };

  const readYieldTable = (
    section: ISection,
    table: TTable,
    kind: 'drops' | 'products'
  ) => {
    const columns = {
      quantity: columnOf(table, 'quant'),
      chance: columnOf(table, 'chance'),
      conditions: columnOf(table, 'condic'),
      frequency: kind === 'products' ? columnOf(table, 'frequ') : -1,
    };
    const formsAt = columnOf(table, 'forma');
    const used = [0, formsAt, ...Object.values(columns)];
    for (const row of table.rows) {
      const name = row[0] ?? '';
      const line = row.join(' | ');
      if (row.every(isAbsent)) continue;
      row.forEach((cell, at) => {
        if (used.includes(at) || isAbsent(cell)) return;
        report.add(
          section.title,
          'Coluna sem campo no cadastro, não importada.',
          `${name}: ${table.head[at] ?? ''}: ${cell}`
        );
      });
      if (isAbsent(name)) {
        report.add(section.title, 'Linha sem nome, não importada.', line);
        continue;
      }
      const record: Omit<IYield, 'id' | 'formIds'> = { name };
      for (const [field, at] of Object.entries(columns)) {
        const value = row[at] ?? '';
        if (!isAbsent(value)) record[field as keyof typeof columns] = value;
      }
      const forms = row[formsAt] ?? '';
      yieldRows.push({ kind, section, record, forms, line });
    }
  };

  // The file's own data ("Versão:") comes before any table.
  const preamble = new Set(
    sections.slice(
      0,
      sections.findIndex((s) => s.blocks.some((b) => b.t === 'table'))
    )
  );
  const closing = all.flatMap((s) => s.blocks).at(-1);
  const outside = outsideModel(sections, identity.section);
  const looseBranch = (s: ISection) =>
    !formOf(s) && !!headingMatch(s, LOOSE_BRANCH);
  const OUTSIDE =
    'Bloco fora do modelo, não importado. Para um ramo, use o título "Forma:".';

  for (const section of sections) {
    const ability = abilityOf(section);
    const formRoot = formOf(section);
    const draft = formRoot ? drafts.get(formRoot) : undefined;
    const yields = ability ? undefined : yieldKind(section);
    const inDiet = !ability && !!headingMatch(section, DIET);
    const foodList = inDiet
      ? FOOD_LISTS.find(([r]) => r.test(section.key))?.[1]
      : undefined;
    const headed = /^resumo\b/.test(section.key)
      ? 'summary'
      : /^descricao\b/.test(section.key)
        ? 'description'
        : undefined;
    const leftover = (text: string) =>
      report.add(section.title, MESSAGES.prose, text);

    // Without a form, its abilities and yields would belong to every form.
    if (looseBranch(section)) {
      const lost = section.blocks.map(textOf).join('\n');
      if (!isAbsent(lost)) report.add(section.title, OUTSIDE, lost);
      continue;
    }

    for (const block of section.blocks) {
      if (block.t === 'table') {
        if (block === identity.table) continue;
        if (ability) {
          // Read with the ability itself.
          if (!isAbility(block)) unknownTable(section, block);
        } else if (yields) readYieldTable(section, block, yields);
        else if (inDiet) readDietTable(section, block);
        else if (draft) {
          const head = fold(block.head[0] ?? '');
          if (head.startsWith('atributo'))
            draft.attributes.push(written(block));
          else if (['progression', 'unknown'].includes(kindOfRows(block))) {
            unknownTable(section, block);
          } else draft.stats.push(written(block));
        } else unknownTable(section, block);
        continue;
      }

      const text = textOf(block);
      if (isAbsent(text)) continue;
      const folded = fold(text);
      if (block.t === 'quote') {
        if (!folded.startsWith('nota administrativa')) leftover(text);
        continue;
      }
      if (preamble.has(section) && PREAMBLE.test(folded)) continue;
      if (block === closing && block.t === 'p' && END_MARK.test(folded)) {
        continue;
      }
      const label = block.t === 'p' ? LABEL.exec(folded)?.[1] : undefined;
      const body =
        label && BARE_LABEL.test(folded) ? afterColon(text).trim() : text;
      if (!body) continue;
      const kind =
        label === 'resumo'
          ? 'summary'
          : label?.startsWith('descricao')
            ? 'description'
            : headed;

      if (ability) {
        abilityTexts
          .get(ability)!
          [kind === 'summary' ? 'summary' : 'description'].push(body);
      } else if (foodList) {
        if (block.t === 'list') {
          diet[foodList].push(
            ...block.items.filter((i) => !isAbsent(i)).map(food)
          );
        } else {
          report.add(
            section.title,
            'Escreva um alimento por linha, começando com um traço.',
            text
          );
        }
      } else if (inDiet) {
        if (/^(?:observacoes|condicoes especiais)/.test(section.key)) {
          dietNotes.push(body);
        } else leftover(text);
      } else if (yields) {
        leftover(text);
      } else if (draft) {
        if (headingMatch(section, EVOLUTION)) draft.texts.evolution.push(body);
        else if (headingMatch(section, NOTES))
          draft.texts.staffNotes.push(body);
        else draft.texts.description.push(body);
      } else if (kind && !outside.has(section)) {
        species[kind].push(body);
      } else if (kind) {
        report.add(section.title, OUTSIDE, text);
      } else leftover(text);
    }
  }

  summon.summary = joined(species.summary);
  summon.description = joined(species.description);

  // ── Forms ──

  const formSections = new Map<ISection, ISummonForm>();
  const names = new Map<string, ISummonForm>();
  const ids = new Set<string>();
  for (const draft of drafts.values()) {
    const { form, section, texts } = draft;
    for (const table of draft.stats) {
      const rest: string[][] = [];
      for (const row of table.rows) {
        const [label = '', value = ''] = row;
        const field = FORM_ROWS.find(([r]) => r.test(fold(label)))?.[1];
        if (!field) {
          rest.push(row);
        } else if (draft.meta[field]) {
          report.add(section.title, MESSAGES.repeated, `${label}: ${value}`);
        } else if (!isAbsent(value)) {
          draft.meta[field] = { value, line: `${label}: ${value}` };
        }
      }
      table.rows = rest;
    }
    const { meta } = draft;
    const content =
      Object.keys(meta).some(
        (k) => !['stage', 'variant', 'parent', 'visibility'].includes(k)
      ) ||
      Object.values(texts).some((t) => t.length) ||
      [...draft.stats, ...draft.attributes].some((t) => t.rows.length) ||
      [...abilityRoots].some((s) => formOf(s) === section && hasContent(s)) ||
      yieldRows.some((y) => formOf(y.section) === section);
    // A blank block of the template is not a form.
    if (!form.name && !content) continue;
    if (!form.name) {
      report.add(section.title, 'Forma sem nome; preencha antes de salvar.');
    } else if (names.has(fold(form.name))) {
      report.add(
        section.title,
        'Já há uma forma com este nome: esta não foi importada.',
        [
          form.name,
          ...[...draft.stats, ...draft.attributes]
            .filter((t) => t.rows.length)
            .map(textOf),
          ...Object.values(texts).flat(),
        ].join('\n')
      );
      continue;
    }
    if (summon.forms.length >= SUMMON_LIMITS.forms) {
      report.add(
        section.title,
        `Passou de ${SUMMON_LIMITS.forms} formas: esta não foi importada.`,
        form.name
      );
      continue;
    }
    form.id = idFrom(form.name, ids, 'forma');

    for (const table of draft.attributes) {
      if (!table.rows.length) continue;
      reportUnusedCells(table, 'attributes', section.title, report);
      readAttributes(table, form.sheet, section.title, context);
    }
    for (const table of draft.stats) {
      if (!table.rows.length) continue;
      reportUnusedCells(table, 'stats', section.title, report);
      const { turn } = readStats(table, form.sheet, section.title, context);
      if (turn) {
        report.add(section.title, MESSAGES.row, `Iniciativa: ${turn}`);
      }
    }

    const bad = (line: string) =>
      report.add(section.title, MESSAGES.value, line);
    const answer = (field: TFormField) =>
      fold(meta[field]?.value ?? '').replace(/\.$/, '');
    if (meta.stage) {
      const stage = STAGES[answer('stage')];
      if (stage) form.stage = stage;
      else bad(meta.stage.line);
    }
    if (meta.variant) {
      const variant = VARIANTS[answer('variant')];
      if (variant) form.variant = variant;
      else if (variant === undefined) bad(meta.variant.line);
    }
    if (meta.image) {
      if (isUrl(meta.image.value)) form.image = meta.image.value;
      else bad(meta.image.line);
    }
    let stated = false;
    if (meta.visibility) {
      const found = /^(ocult|visivel)/.exec(answer('visibility'))?.[1];
      if (found) {
        form.hidden = found === 'ocult';
        stated = true;
      } else bad(meta.visibility.line);
    }
    if (!stated && form.variant === 'mutation') {
      form.hidden = true;
      refs.unstatedHidden.push(form.id);
      report.add(
        section.title,
        'Mutação sem "Visibilidade": se for nova, entra oculta dos jogadores.',
        form.name
      );
    }

    form.evolution = joined([
      ...(meta.evolution ? [meta.evolution.value] : []),
      ...texts.evolution,
    ]);
    form.staffNotes = joined([
      ...(meta.staffNotes ? [meta.staffNotes.value] : []),
      ...texts.staffNotes,
    ]);
    form.description = joined(texts.description);

    let useSheet: boolean | undefined;
    if (meta.useSheet) {
      const found = /^(sim|nao)\b/.exec(answer('useSheet'))?.[1];
      if (found) useSheet = found === 'sim';
      else bad(meta.useSheet.line);
    }
    if (meta.monster) {
      refs.bestiary[form.id] = {
        name: meta.monster.value,
        ...(useSheet === undefined ? {} : { useSheet }),
      };
    } else if (meta.useSheet) {
      report.add(
        section.title,
        'Falta dizer qual é a criatura do Bestiário.',
        meta.useSheet.line
      );
    }

    // The origin must be listed before: this is what prevents a cycle.
    const main = [...summon.forms].reverse().find((f) => !f.variant);
    let parent: ISummonForm | undefined;
    if (meta.parent) {
      parent = names.get(fold(meta.parent.value));
      if (!parent) {
        report.add(
          section.title,
          'A forma de origem não foi encontrada antes desta: escreva-a primeiro, com o mesmo nome.',
          meta.parent.line
        );
      }
    }
    if (form.variant && !parent) {
      parent = main;
      if (parent) {
        refs.unstatedParent.push(form.id);
        report.add(
          section.title,
          'Ramo sem "Evolui de": ligado à última forma da linha principal. Confira.',
          `${form.name}: ${parent.name}`
        );
      }
    }
    if (parent && (form.variant || parent !== main)) {
      form.parentId = parent.id;
      if (!form.variant) {
        report.add(
          section.title,
          'A forma não vem da anterior e ficou como ramo: confira o "Tipo".',
          form.name
        );
      }
    }
    if (!summon.forms.length && (form.variant || form.hidden)) {
      report.add(
        section.title,
        'A primeira forma precisa ser da linha principal e visível.',
        form.name
      );
    }
    names.set(fold(form.name), form);
    formSections.set(section, form);
    summon.forms.push(form);
  }
  if (!summon.forms.length) {
    summon.forms.push({ id: 'inicial', name: '', sheet: {} });
    report.add('Documento', 'Não encontrei nenhuma forma preenchida.');
  }

  /** "Adulto, Coroada" → ids. Null when no name is known. */
  const formIdsIn = (value: string, section: string) => {
    const found: string[] = [];
    const unknown: string[] = [];
    for (const part of value.replace(/\.$/, '').split(/[,;]/)) {
      const name = fold(part);
      if (!name) continue;
      const form = names.get(name);
      if (form) found.push(form.id);
      else unknown.push(part.trim());
    }
    if (unknown.length) {
      report.add(
        section,
        'Forma que não existe na ficha: confira o nome.',
        unknown.join('\n')
      );
    }
    return found.length ? found : null;
  };
  const everyForm = (value: string) =>
    isAbsent(value) || /^todas(?: as formas)?\.?$/.test(fold(value));

  // ── Yields ──

  const yieldIds = { drops: new Set<string>(), products: new Set<string>() };
  for (const { kind, section, record, forms, line } of yieldRows) {
    let formIds: string[] | undefined;
    if (!everyForm(forms)) {
      // An empty list would mean every form: a hidden one could leak.
      const found = formIdsIn(forms, section.title);
      if (!found) {
        report.add(
          section.title,
          'Linha não importada: nenhuma das formas dela foi encontrada.',
          line
        );
        continue;
      }
      formIds = found;
    } else {
      const root = formOf(section);
      if (root) {
        const own = formSections.get(root);
        if (!own) {
          report.add(section.title, MESSAGES.row, line);
          continue;
        }
        formIds = [own.id];
      }
    }
    const list = (summon[kind] ??= []);
    if (list.length >= SUMMON_LIMITS.yields) {
      report.add(section.title, 'Passou do limite: não importada.', line);
      continue;
    }
    list.push({
      id: idFrom(record.name, yieldIds[kind], 'item'),
      ...record,
      ...(formIds ? { formIds } : {}),
    });
  }

  // ── Diet ──

  const lists = Object.fromEntries(
    Object.entries(diet).filter(([, list]) => list.length)
  );
  const found: IDiet = {
    ...(dietType ? { type: dietType } : {}),
    ...lists,
    ...(dietNotes.length ? { notes: joined(dietNotes) } : {}),
  };
  if (Object.keys(found).length) summon.diet = found;

  // ── Abilities ──

  const powerIds = new Set<string>();
  const sameText = (a: ISummonPower, b: ISummonPower) =>
    JSON.stringify({ ...a, id: '', formIds: 0 }) ===
    JSON.stringify({ ...b, id: '', formIds: 0 });
  for (const section of abilityRoots) {
    if (!sections.includes(section) || looseBranch(section)) continue;
    const tables = tablesOf(section).filter(isAbility);
    const [table, ...others] = tables;
    for (const other of others) unknownTable(section, other);
    const name = section.name.replace(ABILITY_HEADING, '').trim();
    const own = abilityTexts.get(section)!;

    if (rowsOf(table).some((r) => PACT_ROW.test(r.key))) {
      if (!asSummon) {
        unknownTable(section, table);
        for (const text of Object.values(own).flat()) {
          report.add(section.title, MESSAGES.prose, text);
        }
        continue;
      }
      const summoning = readSummoning(written(table), section.title, context);
      const description = joined([...own.summary, ...own.description]);
      if (description) {
        summoning.description = description;
        fillFromPact(summoning, description);
      }
      if (Object.keys(summoning).length) summon.summoning = summoning;
      continue;
    }
    if (!hasContent(section) && !name) continue;
    if (!name) {
      report.add(
        section.title,
        'Habilidade sem nome; preencha antes de salvar.'
      );
    }
    if (summon.powers.length >= SUMMON_LIMITS.powers) {
      report.add(
        section.title,
        `Passou de ${SUMMON_LIMITS.powers} habilidades: esta não foi importada.`,
        [name, textOf(table), ...Object.values(own).flat()].join('\n')
      );
      continue;
    }

    const clean = written(table);
    let formsRow: IRow | undefined;
    clean.rows = clean.rows.filter((row) => {
      if (!/^formas?$/.test(fold(row[0] ?? ''))) return true;
      formsRow = rowsOf({ ...clean, rows: [row] })[0];
      return false;
    });
    reportUnusedCells(clean, 'activation', section.title, report);
    const power = readAbility(
      clean,
      name,
      section.title,
      context,
      asSummon ? undefined : 'summon'
    );
    const summary = joined(own.summary);
    const description = joined(own.description);
    if (summary) power.summary = summary;
    if (description) power.description = description;

    const root = formOf(section);
    const rootForm = root ? formSections.get(root) : undefined;
    const listed =
      formsRow && !everyForm(formsRow.value)
        ? formIdsIn(formsRow.value, section.title)
        : undefined;
    // As with the yields: no known form must not turn into every form.
    if (listed === null || (root && !rootForm)) {
      report.add(
        section.title,
        'Habilidade não importada: nenhuma das formas dela foi encontrada.',
        [name, textOf(table), ...Object.values(own).flat()].join('\n')
      );
      continue;
    }
    const formIds = [
      ...new Set([...(rootForm ? [rootForm.id] : []), ...(listed ?? [])]),
    ];
    if (formIds.length) power.formIds = formIds;

    const twin = summon.powers.find(
      (p) => fold(p.name) === fold(name) && sameText(p, { ...power, id: '' })
    );
    if (twin) {
      twin.formIds =
        twin.formIds && power.formIds
          ? [...new Set([...twin.formIds, ...power.formIds])]
          : undefined;
      continue;
    }
    power.id = idFrom(name, powerIds, 'habilidade');
    if (
      !asSummon &&
      !rowsOf(clean).some((r) => /\((?:do )?invoc|criatura/.test(fold(r.value)))
    ) {
      refs.defaultedActor.push(power.id);
    }
    summon.powers.push(power);
  }

  return { summon: prune(summon), warnings: report.list(), refs };
}

/** An ability block with anything written besides its heading. */
function hasContent(section: ISection): boolean {
  return section.blocks.some((block: TBlock) =>
    block.t === 'table'
      ? written(block).rows.length > 0
      : !isAbsent(fold(textOf(block)).replace(BARE_LABEL, ''))
  );
}

/** Table kind of a form's table; blank rows do not count. */
function kindOfRows(table: TTable) {
  const clean = written(table);
  if (!clean.rows.length) return 'stats';
  const only = clean.rows.every((row) =>
    FORM_ROWS.some(([r]) => r.test(fold(row[0] ?? '')))
  );
  if (only) return 'stats';
  const found = kindOf(clean, {
    key: '',
    name: '',
    title: '',
    level: 1,
    parents: [],
    blocks: [],
  });
  if (found !== 'unknown') return found;
  // "Campo | Valor": rows the sheet reader reports one by one.
  return fold(table.head[0] ?? '') === 'campo' ? 'stats' : 'unknown';
}
