/**
 * BBCode de descrição: o pouco que os tópicos do fórum usam em texto corrido.
 * Listas (`[list]`, `[list=1]`, `[*]`) e `[b]`, `[i]`, `[u]`. Puro: texto entra,
 * blocos saem; quem desenha monta elementos, nunca HTML (o texto é do fórum).
 * O modal do fórum (`.forum-frontend/item-modal.js`) repete esta lógica em ES5.
 */

export interface IInline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export type RichBlock =
  | { type: 'p'; inline: IInline[] }
  | { type: 'list'; ordered: boolean; items: IInline[][] };

const TAG = /\[(\/?)(b|i|u)\]/gi;

/** `[b]a[/b] b` → trechos com o estilo de cada um. Tag sem par vale até o fim. */
export function parseInline(text: string): IInline[] {
  const out: IInline[] = [];
  const on = { b: false, i: false, u: false };
  let last = 0;
  const push = (end: number) => {
    const piece = text.slice(last, end);
    if (!piece) return;
    out.push({
      text: piece,
      ...(on.b ? { bold: true } : {}),
      ...(on.i ? { italic: true } : {}),
      ...(on.u ? { underline: true } : {}),
    });
  };
  for (const m of text.matchAll(TAG)) {
    push(m.index);
    on[m[2].toLowerCase() as 'b' | 'i' | 'u'] = m[1] === '';
    last = m.index + m[0].length;
  }
  push(text.length);
  return out;
}

/** Quebra o texto em parágrafos e listas. Texto sem BBCode vira um parágrafo. */
export function parseRich(raw: string): RichBlock[] {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    // Cada marcador de lista ou item começa a sua própria linha.
    .replace(/\s*(\[list(?:=[^\]]*)?\]|\[\/list\])\s*/gi, '\n$1\n')
    .replace(/\s*\[\*\]\s*/g, '\n[*]')
    .split('\n')
    .map((l) => l.trim());

  const blocks: RichBlock[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[]; explicit: boolean } | null =
    null;

  const flushPara = () => {
    if (para.length)
      blocks.push({ type: 'p', inline: parseInline(para.join('\n')) });
    para = [];
  };
  const flushList = () => {
    if (list && list.items.length) {
      blocks.push({
        type: 'list',
        ordered: list.ordered,
        items: list.items.map(parseInline),
      });
    }
    list = null;
  };

  for (const line of lines) {
    const open = line.match(/^\[list(?:=([^\]]*))?\]$/i);
    if (open) {
      flushPara();
      flushList();
      list = { ordered: open[1] !== undefined, items: [], explicit: true };
    } else if (/^\[\/list\]$/i.test(line)) {
      flushList();
    } else if (line.startsWith('[*]')) {
      flushPara();
      if (!list) list = { ordered: false, items: [], explicit: false };
      list.items.push(line.slice(3).trim());
    } else if (line === '') {
      flushPara();
      if (!list?.explicit) flushList();
    } else if (list?.explicit && list.items.length) {
      // Dentro de [list]…[/list], a linha seguinte continua o item.
      list.items[list.items.length - 1] += ` ${line}`;
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** Sem marcação, numa linha: para resumos (cartões) onde lista não cabe. */
export function stripBbcode(raw: string): string {
  return parseRich(raw)
    .map((block) =>
      block.type === 'p'
        ? block.inline.map((i) => i.text).join('')
        : block.items
            .map((item) => item.map((i) => i.text).join(''))
            .join(' · ')
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
