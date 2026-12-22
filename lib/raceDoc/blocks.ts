import type {
  IRaceLineage,
  IRaceTrait,
  IRaceTraitTable,
} from '../../db/races/race.d';
import { readInfo, type IInfo } from './info';
import { elementsOf, plainOf, proseKeeping, proseOf } from './markdown';
import {
  clean,
  fold,
  noPeriod,
  RACE_DOC_LIMITS,
  slugify,
  titleCase,
} from './text';
import { parseTrait } from './traits';
import type { TReport } from './types';

export type TKind = 'race' | 'sub' | 'evo';

export interface IBlock {
  kind: TKind;
  name: string;
  headingEpithet?: string;
  /** 1-based line of the `#` title. */
  line: number;
  lines: string[];
  /** 1-based line of each entry of `lines`. */
  nos: number[];
}

export interface IParsedBlock {
  kind: TKind;
  name: string;
  slug: string;
  line: number;
  epithet?: string;
  aka?: string;
  imageId?: string;
  imageUrl?: string;
  history?: string;
  behavior?: string;
  physical?: string;
  info: IInfo;
  notes: string[];
  traits: IRaceTrait[];
  lineages?: IRaceLineage[];
  /** Race only: folded sub-race name → family line suggestions from the text. */
  familyExamples?: Map<string, string[]>;
  extraTables: IRaceTraitTable[];
}

/** Sections the importer never shows (administrative). */
const IGNORED_SECTION =
  /^(0\.\s*orienta|orienta[cç][oõ]es de implanta|estrutura de navega|confer[eê]ncia|registro de desenvolvimento|escolhas de cria[cç][aã]o)/i;

export interface ISplit {
  blocks: IBlock[];
  /** Lines of each "Conferência…" section. */
  conference: string[][];
  /** Lines of each "Escolhas de criação…" section. */
  choiceSections: { lines: string[]; line: number }[];
}

/** Names of the sub-races announced by the race's info table (folded). */
function announcedSubs(rows: string[]): Set<string> {
  const names = new Set<string>();
  for (const row of rows) {
    const m =
      /^\|\s*(sub-ra[cç]as(?:\s+(?:conhecidas|dispon[ií]veis))?)\s*\|(.*)\|\s*$/i.exec(
        row.trim()
      );
    if (m) for (const n of splitList(m[2])) names.add(fold(n));
  }
  return names;
}

/** "# POMPELINS": letters, spaces and hyphens only, 3 to 40 characters. */
const isShoutedName = (title: string) =>
  title.length >= 3 &&
  title.length <= 40 &&
  /^\p{Lu}[\p{Lu} -]*$/u.test(title) &&
  !/^(SUB-RA[CÇ]A|EVOLU[CÇ]|RA[CÇ]A PRINCIPAL)/i.test(title);

export function splitBlocks(text: string, report: TReport): ISplit {
  const blocks: IBlock[] = [];
  const conference: string[][] = [];
  const choiceSections: { lines: string[]; line: number }[] = [];
  let current: IBlock | null = null;
  let started = false;
  let skipping = false;
  let confLines: string[] | null = null;
  const rows = text.split(/\r?\n/);
  const announced = announcedSubs(rows);
  // Numbered level-1 titles ("# 2. Matriz…") are administrative sections.
  let admin: { family: boolean; lines: string[]; nos: number[] } | null = null;
  const families: { lines: string[]; nos: number[] }[] = [];
  for (let idx = 0; idx < rows.length; idx += 1) {
    const line = rows[idx].trimEnd();
    const no = idx + 1;
    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1 && !line.startsWith('##')) {
      const title = h1[1].trim();
      admin = null;
      let next: IBlock | null = null;
      let m: RegExpExecArray | null;
      if (/^\d+\.\s+\S/.test(title)) {
        skipping = true;
        current = null;
        confLines = null;
        if (started) {
          admin = {
            family: /^\d+\.\s+linhagens familiares/i.test(title),
            lines: [],
            nos: [],
          };
          if (/^\d+\.\s+confer[eê]ncia/i.test(title))
            conference.push(admin.lines);
          else if (admin.family) families.push(admin);
        }
        continue;
      } else if ((m = /^(.+?)\s+—\s+ra[cç]a principal$/i.exec(title))) {
        if (blocks.some((b) => b.kind === 'race')) {
          report(
            'error',
            'Documento',
            `Há mais de um título "# NOME — raça principal" ("${title}"). Cada documento cadastra uma raça só.`,
            no
          );
        }
        next = {
          kind: 'race',
          name: titleCase(m[1]),
          line: no,
          lines: [],
          nos: [],
        };
      } else if ((m = /^SUB-RA[CÇ]A\s+\d+\s+—\s+(.+)$/i.exec(title))) {
        next = {
          kind: 'sub',
          name: titleCase(m[1]),
          line: no,
          lines: [],
          nos: [],
        };
      } else if ((m = /^EVOLU[CÇ][AÃ]O\s+\d+\s+—\s+(.+)$/i.exec(title))) {
        next = {
          kind: 'evo',
          name: titleCase(m[1].split('/')[0].trim()),
          line: no,
          lines: [],
          nos: [],
        };
      } else if (
        (m = /^(SUB-RA[CÇ]A|EVOLU[CÇ][AÃ]O)\s+—\s+(.+)$/i.exec(title))
      ) {
        const sub = /^SUB/i.test(m[1]);
        report(
          'error',
          'Documento',
          `O título "# ${title}" não tem o número. Use "# ${sub ? 'SUB-RAÇA' : 'EVOLUÇÃO'} 01 — ${m[2].split('/')[0].trim().toUpperCase()}".`,
          no
        );
        next = {
          kind: sub ? 'sub' : 'evo',
          name: titleCase(m[2].split('/')[0].trim()),
          line: no,
          lines: [],
          nos: [],
        };
      } else if (/^EVOLU[CÇ][OÕ]ES RACIAIS/i.test(title)) {
        // Separador com um parágrafo de contexto; nenhum campo o recebe.
        skipping = true;
        current = null;
        continue;
      } else if (started && (m = /^(.+?)\s+—\s+(.+)$/.exec(title))) {
        next = {
          kind: 'sub',
          name: titleCase(m[1]),
          headingEpithet: noPeriod(m[2]),
          line: no,
          lines: [],
          nos: [],
        };
      } else if (
        started &&
        (announced.has(fold(title)) || isShoutedName(title))
      ) {
        next = {
          kind: 'sub',
          name: titleCase(title),
          line: no,
          lines: [],
          nos: [],
        };
      } else if (started) {
        report(
          'warning',
          'Documento',
          `Título de nível 1 não reconhecido: "${title}". O trecho abaixo dele foi ignorado; use "# SUB-RAÇA 01 — NOME", "# EVOLUÇÃO 01 — NOME" ou "# NOME" (nome listado na tabela de informações da raça).`,
          no
        );
        skipping = true;
        current = null;
        continue;
      }
      if (next) {
        started = true;
        skipping = false;
        confLines = null;
        current = next;
        blocks.push(next);
      }
      continue;
    }
    if (admin) {
      admin.lines.push(line);
      admin.nos.push(no);
      continue;
    }
    if (!started || skipping) continue;
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      const title = h2[1].trim();
      if (IGNORED_SECTION.test(title)) {
        confLines = [];
        if (/^confer/i.test(title)) conference.push(confLines);
        else if (/^escolhas de cria/i.test(title))
          choiceSections.push({ lines: confLines, line: no });
        current?.lines.push(`## ${title}`);
        current?.nos.push(no);
        continue;
      }
      confLines = null;
    } else if (confLines) {
      confLines.push(line);
    }
    current?.lines.push(line);
    current?.nos.push(no);
  }
  // "# N. Linhagens Familiares" with a "Sub-raça | … | Exemplos" table feeds
  // the race like "## Linhagens familiares" would; narrative text is ignored.
  const raceBlock = blocks.find((b) => b.kind === 'race');
  if (
    raceBlock &&
    !raceBlock.lines.some((l) => /^##\s+linhagens familiares/i.test(l))
  ) {
    const fam = families.find((f) =>
      f.lines.some((l) => /^\|.*exemplo/i.test(l.trim()))
    );
    if (fam) {
      raceBlock.lines.push('## Linhagens familiares', ...fam.lines);
      raceBlock.nos.push(fam.nos[0] ?? raceBlock.line, ...fam.nos);
    }
  }
  return { blocks, conference, choiceSections };
}

/** "Cavalo frisão, cavalo árabe e pônei" → three names (commas outside parentheses). */
export function splitList(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let buf = '';
  // " e " outside parentheses also separates; scanned in one pass.
  const isAnd = (at: number) =>
    /\s/.test(text[at]) &&
    text[at + 1] === 'e' &&
    /\s/.test(text[at + 2] ?? '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === ',' || (/\s/.test(ch) && isAnd(i)))) {
      parts.push(buf);
      buf = '';
      if (ch !== ',') {
        // Swallow the whole whitespace run, the "e" and the run after it.
        i += 1;
        while (i + 1 < text.length && /\s/.test(text[i + 1])) i += 1;
      }
    } else buf += ch;
  }
  parts.push(buf);
  return parts
    .map((p) => noPeriod(clean(p)))
    .filter(Boolean)
    .map((p) => p.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR')));
}

/** A line that is wholly `*texto*` or `_texto_` → the text (not `**bold**`). */
export function italicLine(line: string): string | undefined {
  if (line.length < 3) return undefined;
  const mark = line[0];
  if ((mark !== '*' && mark !== '_') || line[line.length - 1] !== mark)
    return undefined;
  const inner = line.slice(1, -1);
  if (inner[0] === mark || inner[inner.length - 1] === mark) return undefined;
  // `_` is also a word character: a lone "_" pair around spaces is not italic.
  if (mark === '_' && (/^\s/.test(inner) || /\s$/.test(inner)))
    return undefined;
  return inner;
}

export function parseBlock(
  block: IBlock,
  sharedNames: string[],
  pendingByName: ReadonlySet<string>,
  report: TReport
): IParsedBlock {
  const parsed: IParsedBlock = {
    kind: block.kind,
    name: block.name,
    slug: slugify(block.name),
    line: block.line,
    epithet: block.headingEpithet,
    info: { speed: {}, facts: [] },
    notes: [],
    traits: [],
    extraTables: [],
  };
  const where = block.name;
  const w = (msg: string, line?: number) =>
    report('warning', where, msg, line ?? block.line);

  // Seções: tudo antes do primeiro "## " é o preâmbulo.
  const sections: {
    title: string;
    line: number;
    lines: string[];
    nos: number[];
  }[] = [{ title: '', line: block.line, lines: [], nos: [] }];
  block.lines.forEach((line, i) => {
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      sections.push({
        title: h2[1].trim(),
        line: block.nos[i],
        lines: [],
        nos: [],
      });
    } else {
      const last = sections[sections.length - 1];
      last.lines.push(line);
      last.nos.push(block.nos[i]);
    }
  });

  // Sub-headings and tables of a prose section are kept as plain text.
  const keepProse = (
    els: ReturnType<typeof elementsOf>,
    section: { title: string; line: number }
  ) => {
    const { text, lossy } = proseKeeping(els);
    if (lossy)
      w(
        `A seção "${section.title}" tem subtítulos ou tabelas; eles foram guardados como texto corrido.`,
        section.line
      );
    return text;
  };
  // Tables outside the traits (info, lineages, family lines) are capped too.
  const checkCells = (els: ReturnType<typeof elementsOf>, line: number) => {
    for (const el of els) {
      if (el.t !== 'table') continue;
      const big = [...el.table.head, ...el.table.rows.flat()].find(
        (c) => c.length > RACE_DOC_LIMITS.cell
      );
      if (big !== undefined)
        report(
          'error',
          where,
          `Uma célula de tabela ("${big.slice(0, 30)}…") passa de ${RACE_DOC_LIMITS.cell} caracteres; encurte-a.`,
          line
        );
    }
  };
  let akaLine: string | undefined;
  let preambleHistory = false;
  for (const section of sections) {
    const key = fold(section.title);
    if (section.title && IGNORED_SECTION.test(section.title)) continue;
    // Art direction notes for illustrators; nothing to register.
    if (key.startsWith('referencia visual')) continue;

    if (!section.title) {
      // Preâmbulo: epíteto, nomes alternativos, imagem; Fadas trazem o texto e
      // a tabela de informações aqui mesmo.
      const rest: string[] = [];
      for (const raw of section.lines) {
        const line = raw.trim();
        let m: RegExpExecArray | null;
        const italic = italicLine(line);
        if (italic) {
          parsed.epithet = noPeriod(italic);
        } else if (
          (m = /^\*\*Tamb[eé]m conhecidos como:\*\*\s*(.+)$/i.exec(line))
        ) {
          akaLine = noPeriod(clean(m[1]));
        } else if (
          (m = /^\*\*Denomina[cç][aã]o[^*:]*:\*\*\s*(.+)$/i.exec(line))
        ) {
          parsed.aka = noPeriod(clean(m[1]));
        } else if (
          (m =
            /^\*\*Imagem[^*:]*:\*\*\s*([A-Za-z0-9-]+)\s*—\s*\[[^\]]*\]\((https?:[^)\s]+)\)/.exec(
              line
            ))
        ) {
          parsed.imageId = m[1];
          parsed.imageUrl = m[2];
        } else if (/^\*\*Imagem[^*:]*:\*\*/i.test(line)) {
          w(
            'A linha de imagem não segue o formato **Imagem:** CÓDIGO — [Legenda](https://endereço). Ela foi ignorada.'
          );
        } else if ((m = /^\*\*URL direta:\*\*\s*(\S+)/.exec(line))) {
          if (parsed.imageUrl && m[1] !== parsed.imageUrl)
            w(
              `A "URL direta" (${m[1]}) difere do link da imagem; vale o link.`
            );
        } else {
          rest.push(raw);
        }
      }
      const els = elementsOf(rest);
      checkCells(els, block.line);
      const prose = proseOf(els);
      if (prose) parsed.history = prose;
      preambleHistory = !!prose;
      for (const el of els) {
        if (el.t === 'table') {
          if (fold(el.table.head[0] ?? '') === 'campo')
            parsed.info = readInfo(el.table.rows, w);
          else parsed.extraTables.push(el.table);
        }
      }
      continue;
    }

    const els = elementsOf(section.lines);
    if (!/^caracteristicas/.test(key)) checkCells(els, section.line);
    if (key === 'apresentacao') {
      if (preambleHistory)
        w(
          'O texto logo abaixo do título foi substituído pela seção "Apresentação"; só um dos dois é usado.',
          section.line
        );
      parsed.history = keepProse(els, section);
    } else if (key === 'identidade') {
      // Sub-race profile: editorial text plus the "| Campo | Informação |" table.
      const prose = proseOf(els);
      if (prose) parsed.history = prose;
      let found = false;
      for (const el of els) {
        if (el.t !== 'table') continue;
        if (fold(el.table.head[0] ?? '') === 'campo') {
          parsed.info = readInfo(el.table.rows, w);
          found = true;
        } else parsed.extraTables.push(el.table);
      }
      if (!found)
        w(
          `A seção "${section.title}" não tem a tabela "| Campo | Informação |"; nenhum dado de perfil foi lido dela.`,
          section.line
        );
    } else if (
      key.startsWith('informacoes gerais') ||
      key.startsWith('informacoes especificas')
    ) {
      let found = false;
      for (const el of els) {
        if (el.t === 'table') {
          if (fold(el.table.head[0] ?? '') === 'campo') {
            parsed.info = readInfo(el.table.rows, w);
            found = true;
          } else parsed.extraTables.push(el.table);
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
      if (!found)
        w(
          `A seção "${section.title}" não tem a tabela "| Campo | Informação |"; nenhum dado de perfil foi lido dela.`,
          section.line
        );
    } else if (
      key.startsWith('caracteristicas compartilhadas') ||
      key.startsWith('caracteristicas exclusivas') ||
      key.startsWith('caracteristicas evolutivas')
    ) {
      const wanted: TKind = key.includes('compartilhadas')
        ? 'race'
        : key.includes('evolutivas')
          ? 'evo'
          : 'sub';
      if (wanted !== block.kind)
        w(
          `A seção "${section.title}" está fora do lugar esperado para este bloco.`,
          section.line
        );
      // Reagrupa por "### Nome".
      let name: string | null = null;
      let nameLine: number | undefined;
      let body: string[] = [];
      const push = () => {
        if (name)
          parsed.traits.push(
            parseTrait(
              name,
              body,
              sharedNames,
              (msg, line) => w(msg, line),
              pendingByName,
              nameLine
            )
          );
      };
      section.lines.forEach((raw, i) => {
        const h3 = /^###\s+(.+)$/.exec(raw);
        if (h3 && !raw.startsWith('####')) {
          push();
          name = clean(h3[1]);
          nameLine = section.nos[i];
          body = [];
        } else if (name) {
          body.push(raw);
        } else if (raw.trim() && !/^-{3,}$/.test(raw.trim())) {
          w(
            `Há texto fora de uma habilidade em "${section.title}" ("${raw.trim().slice(0, 50)}"). Comece cada habilidade com "### Nome".`,
            section.nos[i]
          );
        }
      });
      push();
    } else if (key.startsWith('cultura')) {
      parsed.behavior = keepProse(els, section);
    } else if (key.startsWith('anatomia')) {
      parsed.physical = keepProse(els, section);
    } else if (key.startsWith('linhagens familiares')) {
      for (const el of els) {
        if (el.t === 'table') {
          const col = el.table.head.findIndex((h) => /exemplo/i.test(h));
          const at = col === -1 ? el.table.head.length - 1 : col;
          parsed.familyExamples ??= new Map();
          for (const row of el.table.rows) {
            const [sub, ancestry, examples] = [row[0], row[1], row[at]];
            parsed.notes.push(`${sub} (${ancestry}): ${examples}.`);
            if (sub && examples)
              parsed.familyExamples.set(fold(sub), splitList(examples));
          }
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
    } else if (
      key.startsWith('linhagens') &&
      els.some(
        (el) =>
          el.t === 'table' &&
          el.table.head.some((h) => /afinidade|elemento/i.test(h))
      )
    ) {
      for (const el of els) {
        if (el.t === 'table') {
          parsed.lineages = el.table.rows.map(([n, element, color]) => ({
            slug: '',
            name: n,
            element: element ?? '',
            color: color ?? '',
          }));
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
    } else {
      // Unknown section: keep the text as a note so nothing is lost.
      w(
        `A seção "${section.title}" não é reconhecida; o texto dela foi guardado nas notas. Se for conteúdo da raça, use um título conhecido (Apresentação, Informações gerais, Características…, Cultura…, Anatomia…, Linhagens…).`,
        section.line
      );
      const text = plainOf(els);
      if (text) parsed.notes.push(`${section.title}: ${text}`);
    }
  }

  if (akaLine) {
    if (parsed.epithet)
      parsed.notes.push(`Também conhecidos como: ${akaLine}.`);
    else parsed.epithet = akaLine;
  }
  return parsed;
}
