// Corpo seguro das dúvidas: o HTML escrito à mão vira uma árvore de dados
// (AST) por um parser de whitelist. Qualquer tag ou atributo fora da lista
// LANÇA ERRO, e a interface renderiza a árvore com React, sem HTML cru.

export interface IQuestionInline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Selo de "recomendação". */
  tag?: 'rec';
}

export type QuestionListVariant = 'plain' | 'chips' | 'pairs';

export type QuestionBlock =
  | { type: 'text'; inline: IQuestionInline[] }
  | { type: 'heading'; text: string }
  | {
      type: 'list';
      variant: 'plain' | 'chips';
      items: IQuestionInline[][];
    }
  | {
      type: 'list';
      variant: 'pairs';
      // [esquerda, separador, direita]
      items: [IQuestionInline[], IQuestionInline[], IQuestionInline[]][];
    };

export interface IQuestionTable {
  head: string[];
  rows: string[][];
  note?: string;
}

type Token =
  | { kind: 'text'; text: string }
  | { kind: 'open'; tag: string; cls: string }
  | { kind: 'close'; tag: string };

const TAGS = new Set(['i', 'b', 'h4', 'span', 'li', 'em', 'ul']);
const UL_CLASSES: Record<string, QuestionListVariant> = {
  l: 'plain',
  'l chips': 'chips',
  'l pairs': 'pairs',
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

const fail = (what: string): never => {
  throw new Error(`Marcação não permitida no texto da dúvida: ${what}`);
};

const TAG_RE = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^<>]*)>/;

function parseAttributes(tag: string, raw: string): string {
  const rest = raw.trim();
  if (!rest) return '';
  if (rest.endsWith('/')) fail(`<${tag}/>`);
  const match = /^class\s*=\s*(?:"([^"]*)"|'([^']*)')$/.exec(rest);
  if (!match) return fail(`atributo em <${tag}>`);
  return (match[1] ?? match[2] ?? '').trim().replace(/\s+/g, ' ');
}

function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt === -1) {
      tokens.push({ kind: 'text', text: decodeEntities(html.slice(pos)) });
      break;
    }
    if (lt > pos) {
      tokens.push({ kind: 'text', text: decodeEntities(html.slice(pos, lt)) });
    }
    const next = html[lt + 1] ?? '';
    // `<` solto (por exemplo "a < b") é texto; só `<letra`, `</`, `<!` e `<?`
    // abrem marcação.
    if (!/[a-zA-Z/!?]/.test(next)) {
      tokens.push({ kind: 'text', text: '<' });
      pos = lt + 1;
      continue;
    }
    const match = TAG_RE.exec(html.slice(lt));
    if (!match) return fail(html.slice(lt, lt + 20));
    const [whole, slash, rawTag, attrs] = match;
    const tag = rawTag.toLowerCase();
    if (!TAGS.has(tag)) fail(`<${rawTag}>`);
    if (slash) {
      if (attrs.trim()) fail(`</${tag}>`);
      tokens.push({ kind: 'close', tag });
    } else {
      const cls = parseAttributes(tag, attrs);
      if (tag === 'ul') {
        if (!(cls in UL_CLASSES)) fail(`classe "${cls}" em <ul>`);
      } else if (tag === 'em') {
        if (cls !== 'rec') fail('<em> sem a classe rec');
      } else if (cls) {
        fail(`classe "${cls}" em <${tag}>`);
      }
      tokens.push({ kind: 'open', tag, cls });
    }
    pos = lt + whole.length;
  }
  return tokens;
}

interface ICursor {
  tokens: Token[];
  i: number;
}

const pushText = (out: IQuestionInline[], inline: IQuestionInline) => {
  if (!inline.text) return;
  const last = out[out.length - 1];
  if (
    last &&
    !!last.bold === !!inline.bold &&
    !!last.italic === !!inline.italic &&
    last.tag === inline.tag
  ) {
    last.text += inline.text;
    return;
  }
  out.push(inline);
};

type Marks = Pick<IQuestionInline, 'bold' | 'italic' | 'tag'>;

// Lê texto e <i>/<b>/<em class="rec"> até o fechamento de `closing` (ou, no
// nível raiz, até uma tag de bloco / o fim).
function readInline(
  cur: ICursor,
  closing: string | null,
  marks: Marks,
  out: IQuestionInline[],
  stopAtBlock: boolean
): void {
  while (cur.i < cur.tokens.length) {
    const token = cur.tokens[cur.i];
    if (token.kind === 'text') {
      pushText(out, { text: token.text, ...marks });
      cur.i += 1;
    } else if (token.kind === 'close') {
      if (token.tag === closing) return;
      return fail(`fechamento </${token.tag}> sem abertura`);
    } else if (token.tag === 'i' || token.tag === 'b' || token.tag === 'em') {
      cur.i += 1;
      const inner: Marks =
        token.tag === 'i'
          ? { ...marks, italic: true }
          : token.tag === 'b'
            ? { ...marks, bold: true }
            : { ...marks, tag: 'rec' };
      readInline(cur, token.tag, inner, out, false);
      cur.i += 1; // o fechamento
    } else if (token.tag === 'span') {
      cur.i += 1;
      readInline(cur, 'span', marks, out, false);
      cur.i += 1;
    } else if (stopAtBlock && (token.tag === 'h4' || token.tag === 'ul')) {
      return;
    } else {
      return fail(`<${token.tag}> neste lugar`);
    }
  }
  if (closing) fail(`<${closing}> sem fechamento`);
}

// Dentro de um <li> de lista "pairs": exatamente três elementos
// (span, i|span, span), sem texto solto entre eles.
function readPair(
  cur: ICursor
): [IQuestionInline[], IQuestionInline[], IQuestionInline[]] {
  const parts: IQuestionInline[][] = [];
  while (cur.i < cur.tokens.length) {
    const token = cur.tokens[cur.i];
    if (token.kind === 'close' && token.tag === 'li') break;
    if (token.kind === 'text') {
      if (token.text.trim()) fail('texto solto num par');
      cur.i += 1;
      continue;
    }
    if (token.kind !== 'open' || (token.tag !== 'span' && token.tag !== 'i')) {
      return fail('conteúdo inesperado num par');
    }
    cur.i += 1;
    const inline: IQuestionInline[] = [];
    readInline(cur, token.tag, {}, inline, false);
    cur.i += 1;
    parts.push(inline);
  }
  if (parts.length !== 3) fail('par com número errado de partes');
  return parts as [IQuestionInline[], IQuestionInline[], IQuestionInline[]];
}

function readList(cur: ICursor, variant: QuestionListVariant): QuestionBlock {
  const plain: IQuestionInline[][] = [];
  const pairs: [IQuestionInline[], IQuestionInline[], IQuestionInline[]][] = [];
  while (cur.i < cur.tokens.length) {
    const token = cur.tokens[cur.i];
    if (token.kind === 'close' && token.tag === 'ul') {
      cur.i += 1;
      return variant === 'pairs'
        ? { type: 'list', variant, items: pairs }
        : { type: 'list', variant, items: plain };
    }
    if (token.kind === 'text') {
      if (token.text.trim()) fail('texto solto numa lista');
      cur.i += 1;
      continue;
    }
    if (token.kind !== 'open' || token.tag !== 'li') {
      return fail('conteúdo inesperado numa lista');
    }
    cur.i += 1;
    if (variant === 'pairs') {
      pairs.push(readPair(cur));
    } else {
      const inline: IQuestionInline[] = [];
      readInline(cur, 'li', {}, inline, false);
      plain.push(trimInline(inline));
    }
    cur.i += 1; // o fechamento do li
  }
  return fail('<ul> sem fechamento');
}

function trimInline(inline: IQuestionInline[]): IQuestionInline[] {
  const out = inline.map((s) => ({ ...s }));
  if (out.length) out[0].text = out[0].text.replace(/^\s+/, '');
  if (out.length) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/\s+$/, '');
  }
  return out.filter((s) => s.text);
}

export function parseQuestionBody(html: string): QuestionBlock[] {
  const cur: ICursor = { tokens: tokenize(html), i: 0 };
  const blocks: QuestionBlock[] = [];
  while (cur.i < cur.tokens.length) {
    const token = cur.tokens[cur.i];
    if (token.kind === 'open' && token.tag === 'h4') {
      cur.i += 1;
      const inline: IQuestionInline[] = [];
      readInline(cur, 'h4', {}, inline, false);
      cur.i += 1;
      blocks.push({
        type: 'heading',
        text: inline
          .map((s) => s.text)
          .join('')
          .trim(),
      });
    } else if (token.kind === 'open' && token.tag === 'ul') {
      cur.i += 1;
      blocks.push(readList(cur, UL_CLASSES[token.cls]));
    } else {
      const inline: IQuestionInline[] = [];
      readInline(cur, null, {}, inline, true);
      const trimmed = trimInline(inline);
      if (trimmed.length) blocks.push({ type: 'text', inline: trimmed });
    }
  }
  return blocks;
}

const MARKUP_RE = /<[a-zA-Z/!?]/;

const cell = (value: unknown, where: string): string => {
  if (typeof value !== 'string') {
    throw new Error(`Tabela da dúvida inválida: ${where} não é texto.`);
  }
  if (MARKUP_RE.test(value)) {
    throw new Error(`Marcação não permitida na tabela da dúvida: ${where}`);
  }
  return value;
};

/** Valida a tabela (só texto) e devolve uma cópia limpa. */
export function parseQuestionTable(table: unknown): IQuestionTable {
  const t = table as Partial<IQuestionTable> | null;
  if (!t || !Array.isArray(t.head) || !Array.isArray(t.rows)) {
    throw new Error('Tabela da dúvida inválida: faltam cabeçalho ou linhas.');
  }
  const head = t.head.map((h, i) => cell(h, `cabeçalho ${i + 1}`));
  const rows = t.rows.map((row, r) => {
    if (!Array.isArray(row) || row.length !== head.length) {
      throw new Error(`Tabela da dúvida inválida: linha ${r + 1}.`);
    }
    return row.map((c, i) => cell(c, `linha ${r + 1}, coluna ${i + 1}`));
  });
  const out: IQuestionTable = { head, rows };
  if (t.note !== undefined) out.note = cell(t.note, 'nota');
  return out;
}
