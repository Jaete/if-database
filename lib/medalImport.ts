// Parser of the medal import document. Pure: no database, no browser.
//
//   # Medalhas
//   ## Título da medalha
//   Ícone: https://…            (optional)
//   Descrição: texto            (may continue until the next ##)
import { MEDAL_DESCRIPTION_MAX, MEDAL_TITLE_MAX, medalTitleKey } from './medal';
import { isUploadedImageUrl } from './imageUrl';
import { isPublicHttpsUrl } from './publicUrl';

export const MEDAL_IMPORT_MAX = 200;
export const MEDAL_IMPORT_MAX_BYTES = 256 * 1024;

export interface IMedalDocItem {
  /** Line of the `##` heading, 1-based. */
  line: number;
  title: string;
  description: string;
  icon?: string;
  problems: { line: number; message: string }[];
}

export interface IMedalDoc {
  items: IMedalDocItem[];
  /** Problem of the document as a whole. */
  error: string | null;
}

export const isImportIcon = (value: string) =>
  isPublicHttpsUrl(value) || isUploadedImageUrl(value);

/** `Ícone:`, `**Ícone:**`, `- **icone**: ` and the like. */
const LABEL =
  /^\s*(?:[-*+]\s+)?(\*\*|__)?\s*([ií]cone|descri[cç][aã]o)\s*(\*\*|__)?\s*:(.*)$/iu;

/** The label and its value, or null for a line of plain text. */
const readLabel = (text: string) => {
  const match = LABEL.exec(text);
  if (!match) return null;
  const [, open, name, closed, rest] = match;
  let value = rest.trim();
  // `**Label:** text` closes the label's bold after the colon. Any other
  // marker there belongs to the value.
  if (open && !closed && value.startsWith(open)) {
    value = value.slice(open.length).trimStart();
  }
  return { name, value };
};
const HEADING = /^\s{0,3}##(?!#)\s*(.*)$/;

/** Blanks out HTML comments, keeping the line numbers. */
const stripComments = (text: string) =>
  text.replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) =>
    comment.replace(/[^\n]/g, '')
  );

const cleanTitle = (raw: string) =>
  raw
    .replace(/\s+#+\s*$/, '')
    .trim()
    .replace(/^(\*\*|__)(.*)\1$/, '$2')
    .trim();

/** Accepts `<url>`, `[text](url)` and `![alt](url)`. */
const cleanIcon = (raw: string) => {
  const text = raw.trim();
  const link = /^!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?\s*\)$/.exec(text);
  if (link) return link[1];
  return text.replace(/^<(.*)>$/, '$1').trim();
};

interface IDraft {
  line: number;
  title: string;
  icon?: { line: number; value: string };
  labeled: string[] | null;
  loose: string[];
}

function finish(draft: IDraft): IMedalDocItem {
  const title = draft.title;
  // Text before the "Descrição" label counts too: nothing is dropped silently.
  const description = [...draft.loose, ...(draft.labeled ?? [])]
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  const problems: IMedalDocItem['problems'] = [];
  const add = (message: string, line = draft.line) =>
    problems.push({ line, message });

  if (!title) add('Sem título.');
  else if (title.length > MEDAL_TITLE_MAX) {
    add(
      `Título com ${title.length} caracteres; o máximo é ${MEDAL_TITLE_MAX}.`
    );
  }
  if (!description) add('Sem descrição.');
  else if (description.length > MEDAL_DESCRIPTION_MAX) {
    add(
      `Descrição com ${description.length} caracteres; o máximo é ${MEDAL_DESCRIPTION_MAX}.`
    );
  }
  let icon: string | undefined;
  if (draft.icon?.value) {
    if (isImportIcon(draft.icon.value)) icon = draft.icon.value;
    else add('Ícone inválido: use um link https://.', draft.icon.line);
  }
  return {
    line: draft.line,
    title,
    description,
    ...(icon ? { icon } : {}),
    problems,
  };
}

export function parseMedalDoc(source: string): IMedalDoc {
  const lines = stripComments(
    source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  ).split('\n');
  const drafts: IDraft[] = [];
  let current: IDraft | null = null;

  lines.forEach((text, index) => {
    const line = index + 1;
    const heading = HEADING.exec(text);
    if (heading) {
      current = {
        line,
        title: cleanTitle(heading[1]),
        labeled: null,
        loose: [],
      };
      drafts.push(current);
      return;
    }
    // Before the first medal: title and instructions.
    if (!current || /^\s{0,3}#(?!#)/.test(text)) return;
    const label = readLabel(text.normalize('NFC'));
    if (label) {
      if (/cone$/i.test(label.name)) {
        current.icon = { line, value: cleanIcon(label.value) };
      } else {
        current.labeled = [...(current.labeled ?? []), label.value];
      }
      return;
    }
    (current.labeled ?? current.loose).push(text);
  });

  const items = drafts.map(finish);
  const seen = new Map<string, number>();
  for (const item of items) {
    const key = medalTitleKey(item.title);
    if (!key) continue;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, item.line);
    else {
      item.problems.push({
        line: item.line,
        message: `Título repetido no documento (já está na linha ${first}).`,
      });
    }
  }

  const error = !items.length
    ? 'Nenhuma medalha encontrada. Cada medalha começa com “## Título”.'
    : items.length > MEDAL_IMPORT_MAX
      ? `O documento tem ${items.length} medalhas; o máximo por vez é ${MEDAL_IMPORT_MAX}.`
      : null;
  return { items, error };
}
