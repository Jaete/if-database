/**
 * A summon sheet in markdown into the stored shape of a species. Pure. Texts
 * stay as written; what is not understood is reported with its original words
 * and leaves the field empty.
 */
import type {
  ISummon,
  ISummonForm,
  ISummoning,
  ISummonLevel,
  ISummonOrigin,
  ISummonPower,
} from '../../db/summons/summon';
import { fold, slugify } from '../raceDoc/text';
import { SUMMON_LIMITS } from '../summon/validate';
import {
  fillFromPact,
  readAbility,
  readSummoning,
  sentencesOf,
  type ITexts,
} from './blocks';
import { isAbsent, isNegation } from './fields';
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
  type TTable,
  type TTableKind,
} from './tables';
import { SUMMON_DOC_LIMITS, type ISummonDocResult } from './types';
import { createReport } from './warnings';

/** Sections written to whoever registers the sheet, not about the creature. */
export const IGNORED =
  /^(?:nota administrativa|orientac(?:ao|oes) (?:de (?:cadastro|implementac)|para (?:o |a )?(?:cadastro|implementac)|ao (?:jaete|claude|desenvolvedor|programador))|casos? de aceitacao|catalogo da especie|dados de habilidades e formulas|exemplos? de calculo)/;
/** The closing line of the file. */
export const END_MARK =
  /^fim d[aoe] (?:amostra|ficha|documento|arquivo|cadastro|entrega)\b[^:]{0,80}$/;
export const PREAMBLE =
  /^(?:versao|direcao|escopo|co-desenvolvimento|implementacao|autor(?:es)?|data)\s*:/;
export const LABEL =
  /^(resumo|descricao completa|descricao|exemplo de calculo|exemplo|origem)\b[^:]{0,60}:/;
/** Labels that only name the field; a longer one stays in the text. */
export const BARE_LABEL = /^(?:resumo|descricao(?: completa)?|origem) ?:/;
const PILOT = /\bpiloto\b|\bnao publicar\b/;

interface ITableFound {
  table: TTable;
  kind: TTableKind;
  section: ISection;
}

export const emptyTexts = (): ITexts => ({
  summary: [],
  description: [],
  example: [],
  origin: [],
});

export const textOf = (block: TBlock): string =>
  block.t === 'list'
    ? block.items.map((item) => `- ${item}`).join('\n')
    : block.t === 'table'
      ? [block.head, ...block.rows].map((r) => r.join(' | ')).join('\n')
      : block.text;

export const joined = (texts: string[]) =>
  texts.join('\n\n').trim() || undefined;

/** "— nível 10" in the heading or in one above it. */
const headingLevel = (section: ISection) => {
  for (const s of [section, ...[...section.parents].reverse()]) {
    const found = /\bnivel (\d{1,2})\b/.exec(s.key);
    if (found) return Number(found[1]);
  }
  return undefined;
};

export const idFrom = (name: string, taken: Set<string>, fallback: string) => {
  const base = slugify(name).slice(0, 56).replace(/-+$/, '') || fallback;
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  taken.add(id);
  return id;
};

/** Null when the text is not a summon sheet. */
export function parseSummonDoc(markdown: string): ISummonDocResult | null {
  if (markdown.length > SUMMON_DOC_LIMITS.bytes) return null;
  const report = createReport();
  const all = readSections(markdown, report);
  const sections = all.filter(
    (s) => ![s, ...s.parents].some((one) => IGNORED.test(one.key))
  );

  const tables: ITableFound[] = sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.t === 'table'
        ? [{ table: block, kind: kindOf(block, section), section }]
        : []
    )
  );
  const of = (kind: TTableKind) => tables.filter((t) => t.kind === kind);

  const [identity, ...otherIdentities] = of('identity');
  const identityRows = identity ? rowsOf(identity.table) : [];
  const name = identityRows.find((r) => NAME_ROW.test(r.key))?.value ?? '';
  if (!identity || isAbsent(name)) return null;

  const context: IContext = { report, names: { summonName: name } };
  for (const { table, kind, section } of tables) {
    reportUnusedCells(table, kind, section.title, report);
  }
  for (const { table, section } of otherIdentities) {
    report.add(
      section.title,
      'Outra tabela de identidade: só a primeira foi lida.',
      textOf(table)
    );
  }
  const summon: ISummon = {
    slug: '',
    name,
    status: 'draft',
    forms: [],
    powers: [],
    levels: [],
  };

  // ── Identity ──

  let className = '';
  let archetypeName = '';
  let unlockLevel: number | undefined;
  let formName = '';
  const first: ISummonForm = { id: 'inicial', name: '', sheet: {} };

  const where = identity.section.title;
  const once = onceIn(report, where);
  const TEXTS = {
    titulo: 'title',
    familia: 'family',
    natureza: 'nature',
    elemento: 'element',
    papel: 'role',
  } as const;
  let unlock: { value: string; line: string } | undefined;
  for (const { key, value, line } of identityRows) {
    if (NAME_ROW.test(key)) {
      once('name', line);
      continue;
    }
    if (
      isAbsent(value) ||
      /^(?:raridade|nivel de desafio|nd\b|exp\b|experiencia|drops?\b)/.test(key)
    ) {
      continue;
    }
    const field = Object.hasOwn(TEXTS, key)
      ? TEXTS[key as keyof typeof TEXTS]
      : undefined;
    if (field) {
      if (once(field, line)) summon[field] = value;
    } else if (/^tamanho/.test(key)) {
      if (once('size', line)) first.sheet.size = value;
    } else if (/^area/.test(key)) {
      if (once('area', line)) first.sheet.area = value;
    } else if (isNegation(value)) {
      report.add(where, MESSAGES.negation, line);
    } else if (/^classe(?: de origem)?$/.test(key)) {
      if (once('class', line)) className = value;
    } else if (/^arquetipo/.test(key)) {
      if (once('archetype', line)) archetypeName = value;
    } else if (/^nivel de desbloqueio/.test(key)) {
      if (!once('unlock', line)) continue;
      const level = Number(/^\d{1,2}(?!\d)/.exec(value)?.[0]);
      if (level >= 1 && level <= SUMMON_LIMITS.level) {
        unlockLevel = level;
        unlock = { value, line };
      } else report.add(where, MESSAGES.value, line);
    } else if (/^forma(?: inicial)?$/.test(key)) {
      if (once('form', line)) formName = value;
    } else if (/^imagem/.test(key)) {
      if (!/^https?:\/\/\S+$/.test(value)) {
        report.add(where, MESSAGES.value, line);
      } else if (once('image', line)) first.image = value;
    } else if (
      !/^categoria/.test(key) ||
      !/^invocac(?:ao|oes)\.?$/.test(fold(value))
    ) {
      report.add(where, MESSAGES.row, line);
    }
  }
  if (unlock) {
    const rest = fold(unlock.value)
      .replace(/^\d+/, '')
      .replace(/\.$/, '')
      .trim();
    if (!['', 'da classe', `da classe ${fold(className)}`].includes(rest)) {
      report.add(where, MESSAGES.partial, unlock.line);
    }
  }

  if (className || archetypeName || unlockLevel) {
    const origin: ISummonOrigin = {
      classSlug: slugify(className),
      className,
      ...(archetypeName
        ? { archetypeName, archetypeSlug: slugify(archetypeName) }
        : {}),
      ...(unlockLevel ? { unlockLevel } : {}),
    };
    summon.origin = origin;
    context.names.className = className || undefined;
  }

  // ── Progression ──

  const levels: ISummonLevel[] = [];
  for (const { table, section } of of('progression')) {
    const [levelAt, titleAt, stateAt] = ['nivel', 'marco', 'estado'].map(
      (start) => columnOf(table, start)
    );
    for (const row of table.rows) {
      const cell = row[levelAt] ?? '';
      const level = Number(/^\d{1,2}(?!\d)/.exec(cell)?.[0]);
      if (
        !(level >= 1 && level <= SUMMON_LIMITS.level) ||
        levels.some((l) => l.level === level)
      ) {
        report.add(section.title, MESSAGES.row, row.join(' | '));
        continue;
      }
      if (!/^\d{1,2}[º°]?\.?$/.test(cell)) {
        report.add(section.title, MESSAGES.partial, row.join(' | '));
      }
      const title = row[titleAt] ?? '';
      const written = row[stateAt] ?? '';
      const state = fold(written);
      const pending = /a definir|pendente|nao definid/.test(state);
      levels.push({
        level,
        ...(title ? { title } : {}),
        ...(pending ? { pending } : {}),
        acquiredPerks: [],
      });
      if (!isAbsent(written) && !/^a definir\.?$/.test(state)) {
        report.add(
          section.title,
          'O estado do marco não tem campo no cadastro; só "a definir" é registrado.',
          `Nível ${level}: ${written}`
        );
      }
    }
  }
  const levelNamed = (title: string) =>
    levels.find((l) => fold(l.title ?? '') === fold(title));

  // ── Forms ──

  first.name =
    formName ||
    (unlockLevel && levels.find((l) => l.level === unlockLevel)?.title) ||
    '';
  if (!first.name) {
    report.add(
      identity.section.title,
      'O documento não dá o nome da forma; preencha antes de salvar.'
    );
  }
  const firstLevel = levelNamed(first.name)?.level ?? unlockLevel;
  if (firstLevel) first.level = firstLevel;
  summon.forms.push(first);

  const forms = new Map<number | undefined, ISummonForm>([
    [undefined, first],
    [firstLevel, first],
  ]);
  const seen = new Set<string>();
  let turn: string | undefined;
  for (const { table, kind, section } of tables) {
    if (kind !== 'attributes' && kind !== 'stats') continue;
    const level = headingLevel(section);
    let form = forms.get(level);
    if (!form) {
      const title = levels.find((l) => l.level === level)?.title;
      if (title && summon.forms.length < SUMMON_LIMITS.forms) {
        form = { id: '', name: title, level, sheet: {} };
        forms.set(level, form);
        summon.forms.push(form);
      }
    }
    // A second table of the same form would silently overwrite the first.
    const repeated = form && seen.has(`${kind}:${form.name}`);
    if (!form || repeated) {
      report.add(
        section.title,
        'Este bloco de ficha parece ser de outra forma e não foi lido: não há como saber qual.',
        textOf(table)
      );
      continue;
    }
    seen.add(`${kind}:${form.name}`);
    if (kind === 'attributes') {
      readAttributes(table, form.sheet, section.title, context);
    } else {
      const stats = readStats(table, form.sheet, section.title, context);
      if (form === first) turn = stats.turn ?? turn;
      else if (stats.turn) form.summoning = { turn: stats.turn };
    }
  }
  const formIds = new Set<string>([first.id]);
  for (const form of summon.forms.slice(1)) {
    form.id = idFrom(form.name, formIds, 'forma');
  }

  // ── Pact and abilities ──

  const activation = of('activation');
  const pact =
    activation.find(({ table }) =>
      rowsOf(table).some((r) =>
        /^(?:alcance de manifestacao|distancia maxima)/.test(r.key)
      )
    ) ??
    activation.find(({ section }) =>
      [section, ...section.parents].some((s) =>
        /\bpacto\b|manifestacao/.test(s.key)
      )
    );
  const texts = new Map<ISection, ITexts>(
    activation.map(({ section }) => [section, emptyTexts()])
  );

  // ── Prose ──

  const unknown = new Set(of('unknown').map((t) => t.table));

  const species = emptyTexts();
  const formRules: string[] = [];
  const rules: { section: string; text: string }[] = [];
  const recovery: string[] = [];
  let pilot = false;

  // The file's own data ("Versão:", "Escopo:") comes before any table.
  const preamble = new Set(
    sections.slice(
      0,
      sections.findIndex((s) => s.blocks.some((b) => b.t === 'table'))
    )
  );
  const closing = all.flatMap((s) => s.blocks).at(-1);

  for (const section of sections) {
    const owner = [section, ...[...section.parents].reverse()].find((s) =>
      texts.has(s)
    );
    const target = owner ? texts.get(owner)! : species;
    const headed = /^resumo\b/.test(section.key)
      ? 'summary'
      : /^descricao\b/.test(section.key)
        ? 'description'
        : undefined;
    let label: keyof ITexts | 'calculation' | undefined = headed;
    let labelled = false;
    const leftover = (text: string) =>
      report.add(section.title, MESSAGES.prose, text);

    for (const block of section.blocks) {
      if (block.t === 'table') {
        if (unknown.has(block)) {
          report.add(
            section.title,
            'Tabela desconhecida, não importada.',
            textOf(block)
          );
        }
        label = headed;
        continue;
      }
      const text = textOf(block);
      const folded = fold(text);
      if (block.t !== 'list' && PILOT.test(folded)) pilot = true;
      if (block.t === 'quote') {
        if (!folded.startsWith('nota administrativa')) leftover(text);
        continue;
      }
      if (preamble.has(section) && PREAMBLE.test(folded)) continue;
      if (block === closing && block.t === 'p' && END_MARK.test(folded)) {
        continue;
      }

      const found = block.t === 'p' ? LABEL.exec(folded)?.[1] : undefined;
      if (found === 'exemplo de calculo') {
        label = 'calculation';
        // What follows the example in the same paragraph may be a rule.
        const [, ...after] = sentencesOf(text.slice(text.indexOf(':') + 1));
        for (const sentence of after) {
          if (!sentence.includes('=')) leftover(sentence);
        }
        continue;
      }
      let body = text;
      if (found) {
        labelled = true;
        label = found.startsWith('descricao')
          ? 'description'
          : found === 'resumo'
            ? 'summary'
            : found === 'origem'
              ? 'origin'
              : 'example';
        // The example keeps its label inside the description.
        if (BARE_LABEL.test(folded)) {
          body = text.slice(text.indexOf(':') + 1).trim();
        }
      }

      if (label === 'calculation') {
        if (block.t !== 'list') {
          label = undefined;
          leftover(text);
          continue;
        }
        // A sum with its result is the calculation; the rest states rules.
        for (const item of block.items) {
          const stated = item.includes('=')
            ? sentencesOf(item).filter((s) => !s.includes('='))
            : [item];
          for (const rule of stated) {
            rules.push({ section: section.title, text: rule });
          }
        }
      } else if (/autonomia|limites da criatura/.test(section.key)) {
        formRules.push(body);
      } else if (/recuperacao|persistencia/.test(section.key) && !owner) {
        recovery.push(...(block.t === 'list' ? block.items : [body]));
      } else if (
        label &&
        (owner ||
          headed ||
          (labelled && species === target && section === identity.section))
      ) {
        target[label].push(body);
        if (label === 'origin') label = undefined;
      } else leftover(text);
    }
  }
  if (pilot) {
    report.add(
      'Documento',
      'O documento se declara piloto ou pede para não publicar. Espécie nova entra como rascunho; uma já cadastrada mantém o status.'
    );
  }

  summon.summary = joined(species.summary);
  summon.description = joined(species.description);
  for (const text of [...species.example, ...species.origin]) {
    report.add('Identidade', MESSAGES.prose, text);
  }
  first.description = joined(formRules);

  for (const { section, text } of rules) {
    if (/\bCA\b/.test(text) && first.sheet.ac && !first.sheet.ac.note) {
      first.sheet.ac = { ...first.sheet.ac, note: text };
    } else report.add(section, MESSAGES.prose, text);
  }

  // ── Summoning ──

  let summoning: ISummoning = {};
  if (pact) {
    const where = pact.section.title;
    summoning = readSummoning(pact.table, where, context);
    const found = texts.get(pact.section)!;
    const description = joined([...found.description, ...found.example]);
    if (description) {
      summoning.description = description;
      fillFromPact(summoning, description);
    }
    for (const text of found.summary) {
      report.add(where, 'O resumo do pacto não tem campo no cadastro.', text);
    }
    for (const text of found.origin) {
      report.add(where, 'A origem não tem campo no cadastro.', text);
    }
  }
  if (turn) summoning.turn = turn;

  const restored: string[] = [];
  for (const item of recovery) {
    const whole = /descanso/i.test(item) && /recupera|restaura/i.test(item);
    for (const sentence of whole ? [item] : sentencesOf(item)) {
      if (whole || /nao restaura/.test(fold(sentence))) restored.push(sentence);
      else {
        report.add('Recuperação', MESSAGES.prose, sentence);
      }
    }
  }
  if (restored.length) {
    summoning.resummon = {
      ...summoning.resummon,
      recovery: restored.join(' '),
    };
  }

  for (const { table, section } of of('autonomy')) {
    for (const { key, value, line } of rowsOf(table)) {
      if (isAbsent(value)) continue;
      if (/^iniciativa/.test(key) && !summoning.turn) summoning.turn = value;
      else {
        report.add(
          section.title,
          'Linha de autonomia sem campo no cadastro, não importada.',
          line
        );
      }
    }
  }
  if (Object.keys(summoning).length) summon.summoning = summoning;

  // ── Abilities ──

  const powerIds = new Set<string>();
  for (const found of activation) {
    if (found === pact) continue;
    const { table, section } = found;
    if (summon.powers.length >= SUMMON_LIMITS.powers) {
      report.add(
        section.title,
        `Passou de ${SUMMON_LIMITS.powers} habilidades: esta não foi importada.`,
        [
          section.name,
          textOf(table),
          ...Object.values(texts.get(section)!).flat(),
        ].join('\n')
      );
      continue;
    }
    const power: ISummonPower = readAbility(
      table,
      section.name,
      section.title,
      context
    );
    power.id = idFrom(power.name, powerIds, 'habilidade');
    const own = texts.get(section)!;
    const summary = joined(own.summary);
    const description = joined([...own.description, ...own.example]);
    if (summary) power.summary = summary;
    if (description) power.description = description;

    const origin = fold(own.origin.join(' '));
    const owners = summon.forms.filter((form, i) => {
      const names = [fold(form.name), ...(i ? [] : ['forma inicial'])];
      return names.some(
        (n) =>
          !!n &&
          [
            'adquirida na',
            'adquirido na',
            'obtida na',
            'obtido na',
            'desbloqueada na',
            'desbloqueado na',
            'exclusiva da',
            'exclusivo da',
          ].some(
            (verb) =>
              origin.includes(`${verb} ${n}`) ||
              origin.includes(`${verb} forma ${n}`)
          )
      );
    });
    if (owners.length) power.formIds = owners.map((f) => f.id);
    for (const text of own.origin) {
      report.add(
        section.title,
        'A origem da habilidade não tem campo no cadastro.',
        text
      );
    }

    const level = owners[0]?.level ?? unlockLevel;
    if (level) power.level = level;
    for (const form of owners) {
      levelNamed(form.name)?.acquiredPerks.push({
        type: 'habilidade',
        name: power.name,
      });
    }
    summon.powers.push(power);
  }
  summon.levels = levels;

  if (!Object.keys(first.sheet).length) {
    report.add('Documento', 'Não encontrei atributos nem estatísticas.');
  }
  if (!pact)
    report.add(
      'Documento',
      'Não encontrei a tabela do pacto ou da manifestação.'
    );
  if (!summon.powers.length) {
    report.add('Documento', 'Não encontrei habilidades.');
  }
  if (archetypeName) {
    const where = mentions(summon, archetypeName);
    if (where.length) {
      report.add(
        'Arquétipo',
        `Há textos que citam "${archetypeName}". Se a espécie for publicada, os jogadores leem esses textos; o nome do arquétipo só fica oculto se estiver marcado como reservado no catálogo da classe.`,
        where.join('\n')
      );
    }
  }

  return { summon: prune(summon), warnings: report.list() };
}

/** Undefined texts are absent, not present and empty. */
export const prune = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const FIELD_NAMES: Record<string, string> = {
  summary: 'resumo',
  description: 'descrição',
  requirements: 'requisitos',
  trigger: 'gatilho',
  title: 'título',
  role: 'papel',
  family: 'família',
  note: 'observação',
  range: 'alcance',
  target: 'alvo',
  duration: 'duração',
  dismissal: 'dispensar',
  endsWhen: 'término',
  turn: 'comando',
  afterDismissal: 'após dispensa',
  afterDefeat: 'após derrota',
  recovery: 'recuperação',
};

/** The text fields that say `term`, as the staff would call them. */
function mentions(summon: ISummon, term: string): string[] {
  const needle = fold(term);
  const found: string[] = [];
  const walk = (value: unknown, place: string, field: string) => {
    if (typeof value === 'string') {
      if (fold(value).includes(needle)) {
        found.push(`${place}: ${FIELD_NAMES[field] ?? field}`);
      }
    } else if (Array.isArray(value)) {
      for (const item of value) {
        const named = (item as { name?: unknown })?.name;
        walk(item, typeof named === 'string' ? named : place, field);
      }
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        walk(item, place, key);
      }
    }
  };
  for (const [key, value] of Object.entries(summon)) {
    if (key === 'origin') continue;
    walk(
      value,
      key === 'summoning'
        ? 'Invocação'
        : key === 'forms'
          ? 'Forma'
          : key === 'powers'
            ? 'Habilidade'
            : key === 'levels'
              ? 'Progressão'
              : 'Espécie',
      key
    );
  }
  return [...new Set(found)];
}
