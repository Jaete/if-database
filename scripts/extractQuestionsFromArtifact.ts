/**
 * One-off extraction of the "dúvidas" artifact into the canonical JSON file.
 * Runs the artifact's own JS (merge with EXTRA, ordering, LV/HI bands) instead
 * of re-implementing it. No database, no network.
 *
 *   npx tsx scripts/extractQuestionsFromArtifact.ts <artifact.html> \
 *     [--out scripts/data/questions.json] [--expect 206]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export type QuestionKind = 'decide' | 'missingText' | 'verify';
export type QuestionBand = 'upTo10' | 'above10' | 'noLevel';

export interface IExtractedSection {
  key: string;
  title: string;
  group: 'project' | 'narrator';
  subtitle?: string;
  classSlug: string | null;
  order: number;
}

export interface IExtractedTable {
  head: string[];
  rows: string[][];
  note?: string;
}

export interface IExtractedQuestion {
  key: string;
  sectionKey: string;
  kind: QuestionKind;
  band: QuestionBand;
  alsoAbove10: boolean;
  title: string;
  bodyHtml: string;
  table?: IExtractedTable;
  order: number;
}

export interface IExtractedData {
  sections: IExtractedSection[];
  questions: IExtractedQuestion[];
}

// Section ids whose class slug differs from the section id.
const CLASS_SLUG_BY_SECTION: Record<string, string> = {
  cavaleiro: 'cavaleiro-das-trevas', // the DB slug `cavaleiro` is ANOTHER class
  magobranco: 'mago-branco',
  magonegro: 'mago-negro',
  magotempo: 'mago-do-tempo',
};
const NON_CLASS_SECTIONS = ['talentos', 'regras', 'fichas', 'geral'];
const PROJECT_SECTIONS = ['talentos', 'regras', 'fichas'];

export const CLASS_SLUGS = [
  'arqueiro',
  'atirador',
  'berserker',
  'cavaleiro',
  'cavaleiro-das-trevas',
  'clerigo',
  'dancarino',
  'dragoon',
  'druida',
  'espadachim',
  'geomante',
  'guerreiros',
  'ilusionista',
  'invocador',
  'ladrao',
  'mago-branco',
  'mago-do-tempo',
  'mago-negro',
  'monge',
  'necromante',
  'paladino',
  'bardo',
];

const KIND_MAP: Record<string, QuestionKind> = {
  d: 'decide',
  f: 'missingText',
  c: 'verify',
};
const BAND_MAP: Record<string, QuestionBand> = {
  a: 'upTo10',
  b: 'above10',
  n: 'noLevel',
};

const MAX_KEY_LENGTH = 96;

export const slugify = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const makeKey = (sectionKey: string, title: string) => {
  const prefix = `${sectionKey}--`;
  const slug = slugify(title).slice(0, MAX_KEY_LENGTH - prefix.length);
  return `${prefix}${slug.replace(/-+$/, '')}`;
};

interface IRawItem {
  k: string;
  t: string;
  b: string;
  l: string;
  hi: boolean;
  table?: { head: string[]; rows: string[][]; note?: string };
}
interface IRawSection {
  id: string;
  group: string;
  title: string;
  sub?: string;
  items: IRawItem[];
}

const runArtifactScript = (html: string): IRawSection[] => {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!match) throw new Error('Artifact has no <script> block');
  const code = match[1];
  const cut = code.indexOf('var state =');
  if (cut < 0) throw new Error('Marker "var state =" not found in script');
  const noop = () => undefined;
  const localStorage = { getItem: () => null, setItem: noop };
  const document = { getElementById: noop };
  const run = new Function(
    'localStorage',
    'document',
    `${code.slice(0, cut)}\nreturn SECTIONS;`
  );
  return run(localStorage, document) as IRawSection[];
};

export const extractQuestions = (
  html: string,
  options: { expect?: number } = {}
): IExtractedData => {
  const raw = runArtifactScript(html);
  const sections: IExtractedSection[] = [];
  const questions: IExtractedQuestion[] = [];
  const seen = new Set<string>();

  raw.forEach((section, sectionIndex) => {
    const isClass = !NON_CLASS_SECTIONS.includes(section.id);
    const classSlug = isClass
      ? (CLASS_SLUG_BY_SECTION[section.id] ?? section.id)
      : null;
    if (classSlug !== null && !CLASS_SLUGS.includes(classSlug)) {
      throw new Error(
        `Section "${section.id}" maps to unknown class slug "${classSlug}"`
      );
    }
    const out: IExtractedSection = {
      key: section.id,
      title: section.title,
      group: PROJECT_SECTIONS.includes(section.id) ? 'project' : 'narrator',
      classSlug,
      order: sectionIndex,
    };
    if (section.sub) out.subtitle = section.sub;
    sections.push(out);

    section.items.forEach((item, itemIndex) => {
      const kind = KIND_MAP[item.k];
      const band = BAND_MAP[item.l];
      if (!kind) throw new Error(`Unknown kind "${item.k}" in ${item.t}`);
      if (!band) throw new Error(`Unknown band "${item.l}" in ${item.t}`);
      const key = makeKey(section.id, item.t);
      if (seen.has(key)) throw new Error(`Duplicate key: ${key}`);
      seen.add(key);
      const question: IExtractedQuestion = {
        key,
        sectionKey: section.id,
        kind,
        band,
        alsoAbove10: item.hi === true,
        title: item.t,
        bodyHtml: item.b,
        order: itemIndex,
      };
      if (item.table) {
        question.table = { head: item.table.head, rows: item.table.rows };
        if (item.table.note) question.table.note = item.table.note;
      }
      questions.push(question);
    });
  });

  if (options.expect !== undefined && questions.length !== options.expect) {
    throw new Error(
      `Expected ${options.expect} questions, found ${questions.length}`
    );
  }
  return { sections, questions };
};

const main = () => {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const input = args.find(
    (a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')
  );
  if (!input) {
    console.error('Usage: extractQuestionsFromArtifact.ts <artifact.html>');
    process.exit(1);
  }
  const out = flag('--out') ?? 'scripts/data/questions.json';
  const expectRaw = flag('--expect');
  const data = extractQuestions(readFileSync(input, 'utf8'), {
    expect: expectRaw === undefined ? undefined : Number(expectRaw),
  });
  writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(
    `${data.sections.length} sections, ${data.questions.length} questions -> ${out}`
  );
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
