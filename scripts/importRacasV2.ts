import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import { parseBonusOverride, parseSpeed } from '../lib/raceRules';
import RaceModel from '../db/races/races';
import type {
  IEvolution,
  IRaceData,
  IRaceLineage,
  IRaceProfile,
  IRaceTrait,
  IRaceTraitMeta,
  IRaceTraitTable,
  ISubrace,
} from '../db/races/race.d';
import {
  deleteUnreferencedImages,
  uploadedImageIds,
} from '../services/image.service';
import { removeRace } from '../services/race.service';

/**
 * Cadastro racial 2.0: lê os 7 documentos de `novas-racas/` e grava as raças
 * (Humanos, Elfos, Anões, Orcs, Fadas, Draconatos, Centauros) como cadastro
 * gerenciado.
 *
 * O parser lê o template dos documentos (regular, mas tolerante) e IGNORA tudo o
 * que é administrativo: orientações de implantação, navegação, conferências,
 * registro de desenvolvimento futuro. As tabelas de "Conferência" servem de
 * checagem automática (habilidades exclusivas por sub-raça, imagens).
 *
 *   npx tsx ./scripts/importRacasV2.ts                 # dry (padrão)
 *   npx tsx ./scripts/importRacasV2.ts --only=elfos,orcs
 *   npx tsx ./scripts/importRacasV2.ts --apply
 */

const DOCS_DIR =
  process.env.RACAS_DIR ?? path.join(__dirname, '..', 'novas-racas');
const ART_FILE = path.join(__dirname, 'data', 'race-art.json');

/** Quantas sub-raças/evoluções cada documento deve trazer. */
const EXPECTED: Record<string, { subraces: number; evolutions: number }> = {
  humanos: { subraces: 5, evolutions: 0 },
  elfos: { subraces: 6, evolutions: 2 },
  anoes: { subraces: 5, evolutions: 0 },
  orcs: { subraces: 5, evolutions: 0 },
  fadas: { subraces: 6, evolutions: 0 },
  draconatos: { subraces: 5, evolutions: 0 },
  centauros: { subraces: 5, evolutions: 0 },
};

/** Slugs já existentes que o novo nome herda (fichas apontam para eles). */
const PRESERVED_SLUGS: Record<string, string> = {
  meridianos: 'humanos-comuns',
  silvanos: 'elfos-comuns',
  thirirl: 'infantaria',
  aethrakar: 'anciao',
};

const CREATION_GRANTS: Record<
  string,
  { race?: string; subs?: Record<string, string> }
> = {
  humanos: {
    race: 'versatil:1=Versatilidade Adaptativa',
    subs: { meridianos: 'pericias:1=Variedade Genética' },
  },
};

// ── Utilidades de texto ──────────────────────────────────

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const slugify = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const titleCase = (text: string) =>
  text
    .toLocaleLowerCase('pt-BR')
    .replace(
      /(^|\s)(\S)/g,
      (_m, a: string, b: string) => `${a}${b.toLocaleUpperCase('pt-BR')}`
    );

const upperFirst = (text: string) =>
  text.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'));

/** Tira a marcação markdown que o fórum/enciclopédia não renderiza. */
const clean = (text: string) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();

const noPeriod = (text: string) => text.replace(/[.\s]+$/, '').trim();

// ── Estrutura do documento ───────────────────────────────

type TElement =
  | { t: 'p'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'table'; table: IRaceTraitTable }
  | { t: 'h3'; text: string }
  | { t: 'h4'; text: string };

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => clean(cell));

const isAlignRow = (cells: string[]) =>
  cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));

/** Linhas → parágrafos, listas, tabelas e títulos de nível 3/4. */
function elementsOf(lines: string[]): TElement[] {
  const out: TElement[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (para.length) {
      out.push({ t: 'p', text: clean(para.join(' ')) });
      para = [];
    }
    if (list.length) {
      out.push({ t: 'ul', items: list });
      list = [];
    }
    if (table.length) {
      const rows = table.map(splitRow).filter((cells) => !isAlignRow(cells));
      out.push({
        t: 'table',
        table: { head: rows[0] ?? [], rows: rows.slice(1) },
      });
      table = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim() || /^-{3,}$/.test(line.trim())) {
      flush();
    } else if (/^\*\*Fim do cadastro/.test(line.trim())) {
      flush();
    } else if (line.startsWith('#### ')) {
      flush();
      out.push({ t: 'h4', text: clean(line.slice(5)) });
    } else if (line.startsWith('### ')) {
      flush();
      out.push({ t: 'h3', text: clean(line.slice(4)) });
    } else if (line.trimStart().startsWith('|')) {
      if (para.length || list.length) flush();
      table.push(line);
    } else if (/^\s*-\s+/.test(line)) {
      if (para.length || table.length) flush();
      list.push(clean(line.replace(/^\s*-\s+/, '')));
    } else {
      if (list.length || table.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return out;
}

/** Parágrafos e listas viram o texto corrido da habilidade/seção. */
function proseOf(elements: TElement[]): string {
  return elements
    .flatMap((el) =>
      el.t === 'p'
        ? [el.text]
        : el.t === 'ul'
          ? [el.items.map((item) => `- ${item}`).join('\n')]
          : []
    )
    .join('\n\n');
}

// ── Habilidades ──────────────────────────────────────────

const META_LINE = /^\*\*[^*]+?:\*\*/;

function metaPairs(line: string): [string, string][] {
  const pairs: [string, string][] = [];
  const re = /\*\*([^*]+?):\*\*\s*([^*]*?)(?=\s*\*\*[^*]+?:\*\*|\s*$)/g;
  for (const m of line.matchAll(re)) {
    pairs.push([m[1].trim(), noPeriod(m[2])]);
  }
  return pairs;
}

// Traits whose text says the rules are regulated later (Fase 08 / posteriormente).
const PENDING_BY_TEXT = new Set(['Sangue Rúnico', 'Renascimento Eterno']);

const ACTION_WORD = /^(acao|reacao)/;

function buildMeta(
  pairs: [string, string][],
  sharedNames: string[]
): IRaceTraitMeta | undefined {
  const meta: IRaceTraitMeta = {};
  const extra: { label: string; value: string }[] = [];
  let utilizacao: string | undefined;
  let frequencia: string | undefined;
  for (const [rawKey, rawValue] of pairs) {
    const key = fold(rawKey);
    const value = upperFirst(rawValue);
    if (!value) continue;
    if (key === 'tipo') meta.type = value;
    else if (key === 'utilizacao' || key === 'utilizacao da recuperacao')
      utilizacao = value;
    else if (key === 'frequencia') frequencia = value;
    else if (key === 'acao') meta.action = value;
    else if (['alcance', 'alcance de aplicacao', 'area'].includes(key))
      meta.range = value;
    else if (key === 'duracao') meta.duration = value;
    else if (key === 'escolha') {
      meta.choice = value;
      if (/pendente/i.test(value)) meta.status = 'pending';
    } else if (key === 'condicao') meta.condition = value;
    else if (key === 'desbloqueio') meta.condition = `Desbloqueio: ${value}`;
    else if (key === 'substitui') {
      const target = sharedNames.find((n) => fold(rawValue).includes(fold(n)));
      if (target) meta.replaces = target;
      else extra.push({ label: clean(rawKey), value });
    } else if (key === 'estado') {
      if (/pendente/i.test(value)) meta.status = 'pending';
      extra.push({ label: clean(rawKey), value });
    } else extra.push({ label: clean(rawKey), value });
  }
  if (frequencia) {
    meta.usage = frequencia;
    if (utilizacao && !meta.action) meta.action = utilizacao;
  } else if (utilizacao) {
    if (ACTION_WORD.test(fold(utilizacao)) && !meta.action)
      meta.action = utilizacao;
    else meta.usage = utilizacao;
  }
  if (extra.length) meta.extra = extra;
  return Object.keys(meta).length ? meta : undefined;
}

function parseTrait(
  name: string,
  lines: string[],
  sharedNames: string[],
  warn: (msg: string) => void
): IRaceTrait {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i += 1;
  const metaLines: string[] = [];
  if (i < lines.length && /^\*\*Tipo:\*\*/i.test(lines[i].trim())) {
    while (
      i < lines.length &&
      lines[i].trim() &&
      META_LINE.test(lines[i].trim())
    ) {
      metaLines.push(lines[i].trim());
      i += 1;
    }
  } else {
    warn(`Habilidade "${name}" sem linha **Tipo:**.`);
  }
  const pairs = metaLines.flatMap(metaPairs);
  const built = buildMeta(pairs, sharedNames);
  // The docs defer these rules in prose (no "Estado" pair on the sheet).
  const meta = PENDING_BY_TEXT.has(name)
    ? { ...built, status: 'pending' as const }
    : built;

  const elements = elementsOf(lines.slice(i));
  const firstOption = elements.findIndex((el) => el.t === 'h4');
  const body = firstOption === -1 ? elements : elements.slice(0, firstOption);
  const trait: IRaceTrait = { name, description: proseOf(body) };
  const tables = body.filter((el) => el.t === 'table');
  if (tables.length > 0 && tables[0].t === 'table')
    trait.table = tables[0].table;
  if (tables.length > 1) warn(`Habilidade "${name}" tem mais de uma tabela.`);
  if (meta) trait.meta = meta;

  if (firstOption !== -1) {
    const options: IRaceTrait[] = [];
    let current: { name: string; els: TElement[] } | null = null;
    for (const el of elements.slice(firstOption)) {
      if (el.t === 'h4') {
        current = { name: el.text, els: [] };
        options.push({ name: el.text, description: '' });
      } else if (current) {
        current.els.push(el);
        const option = options[options.length - 1];
        option.description = proseOf(current.els);
        const table = current.els.find((e) => e.t === 'table');
        if (table && table.t === 'table') option.table = table.table;
      }
    }
    trait.options = options;
  }
  return trait;
}

// ── Tabela de informações ────────────────────────────────

interface ISpeedParts {
  walk?: number;
  fly?: number;
  swim?: number;
}

interface IInfo {
  access?: 'convencional' | 'restrito' | 'exclusivo';
  rarity?: string;
  size?: string;
  height?: string;
  maturity?: string;
  longevity?: string;
  speed: ISpeedParts;
  facts: { label: string; value: string }[];
  apt?: string;
  origin?: string;
}

/** Rótulos que não viram fact (estrutura do documento, não conteúdo). */
const SKIP_LABELS = new Set([
  'classificacao',
  'raca principal',
  'sub-racas conhecidas',
  'sub-racas disponiveis',
  'sub-racas',
  'evolucoes conhecidas',
  'linhagens',
]);

/** "9 m — herdado" → undefined (herdado); "1,88 m — modificada" → "1,88 m". */
function ownValue(value: string, keepSuffix?: RegExp): string | undefined {
  const [main, ...rest] = value.split(' — ');
  const suffix = rest.join(' — ');
  if (suffix && /^(referencia )?herdad/.test(fold(suffix))) return undefined;
  if (suffix && keepSuffix?.test(suffix)) return value.trim();
  return main.trim();
}

function speedKind(label: string, part: string): keyof ISpeedParts {
  if (/a[eé]re|voo/i.test(part)) return 'fly';
  if (/nata[cç]|aqu[aá]t/i.test(part)) return 'swim';
  if (/terrestre/i.test(part)) return 'walk';
  if (/a[eé]reo/i.test(label)) return 'fly';
  if (/nata[cç]|aqu[aá]t/i.test(label)) return 'swim';
  return 'walk';
}

function readInfo(rows: string[][], warn: (msg: string) => void): IInfo {
  const info: IInfo = { speed: {}, facts: [] };
  for (const [label, rawValue = ''] of rows) {
    const key = fold(label);
    const value = rawValue.trim();
    if (!value) continue;
    if (SKIP_LABELS.has(key)) continue;
    if (key === 'raca original') {
      info.origin = value;
    } else if (key === 'aptidoes raciais' || key === 'aptidoes') {
      info.apt = value;
    } else if (key === 'acesso') {
      const f = fold(value);
      const access = f.startsWith('convencional')
        ? 'convencional'
        : f.startsWith('restrito')
          ? 'restrito'
          : f.startsWith('exclusivo')
            ? 'exclusivo'
            : undefined;
      if (!access) warn(`Acesso não reconhecido: "${value}".`);
      info.access = access;
      if (access && f !== access) info.facts.push({ label: 'Acesso', value });
    } else if (key === 'raridade') {
      info.rarity = value;
    } else if (
      ['categoria de tamanho', 'tamanho', 'tamanho mecanico'].includes(key)
    ) {
      const own = ownValue(value, /quadrados/i);
      if (own === undefined) continue;
      if (/conforme/i.test(own))
        info.facts.push({ label: 'Tamanho', value: own });
      else info.size = own;
    } else if (key.startsWith('altura')) {
      const own = ownValue(value);
      if (own === undefined) continue;
      if (/conforme/i.test(own))
        info.facts.push({ label: 'Altura', value: own });
      else info.height = own;
    } else if (key.startsWith('maturidade')) {
      const own = ownValue(value);
      if (own !== undefined) info.maturity = own;
    } else if (key === 'longevidade') {
      const own = ownValue(value);
      if (own !== undefined) info.longevity = own;
    } else if (
      key.startsWith('deslocamento') &&
      key !== 'deslocamento e altura'
    ) {
      if (ownValue(value) === undefined) continue;
      const parts = value.split(/[/;]/).map((p) => ownValue(p.trim()) ?? '');
      let numeric = false;
      for (const part of parts) {
        const m = /(\d+(?:[.,]\d+)?)\s*m\b/.exec(part);
        if (!m) continue;
        numeric = true;
        info.speed[speedKind(label, part)] = Number(m[1].replace(',', '.'));
      }
      if (!numeric) info.facts.push({ label: clean(label), value });
    } else {
      info.facts.push({ label: clean(label), value });
    }
  }
  return info;
}

const meters = (n: number) => `${String(n).replace('.', ',')} metros`;

/** Texto no formato que `parseSpeed` lê, ou undefined quando não há valor. */
function speedText(parts: ISpeedParts, fallbackWalk?: number) {
  const walk = parts.walk ?? fallbackWalk;
  if (walk === undefined && parts.fly === undefined && parts.swim === undefined)
    return undefined;
  const pieces: string[] = [];
  if (parts.fly === undefined && parts.swim === undefined) {
    return `Seu deslocamento base é de ${meters(walk as number)}.`;
  }
  if (walk !== undefined) pieces.push(`${meters(walk)} em terra`);
  if (parts.fly !== undefined) pieces.push(`${meters(parts.fly)} em voo`);
  if (parts.swim !== undefined) pieces.push(`${meters(parts.swim)} de natação`);
  return `Seu deslocamento base é de ${pieces.join(' e ')}.`;
}

// ── Blocos (raça, sub-raça, evolução) ────────────────────

type TKind = 'race' | 'sub' | 'evo';

interface IBlock {
  kind: TKind;
  name: string;
  headingEpithet?: string;
  lines: string[];
}

interface IParsedBlock {
  kind: TKind;
  name: string;
  slug: string;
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
  extraTables: IRaceTraitTable[];
}

const IGNORED_SECTION =
  /^(0\.\s*orienta|orienta[cç][oõ]es de implanta|estrutura de navega|confer[eê]ncia|registro de desenvolvimento)/i;

function splitBlocks(
  text: string,
  warn: (msg: string) => void
): { blocks: IBlock[]; conference: string[][] } {
  const blocks: IBlock[] = [];
  const conference: string[][] = [];
  let current: IBlock | null = null;
  let started = false;
  let skipping = false;
  let confLines: string[] | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1 && !line.startsWith('##')) {
      const title = h1[1].trim();
      let next: IBlock | null = null;
      let m: RegExpExecArray | null;
      if ((m = /^(.+?)\s+—\s+ra[cç]a principal$/i.exec(title))) {
        next = { kind: 'race', name: titleCase(m[1]), lines: [] };
      } else if ((m = /^SUB-RA[CÇ]A\s+\d+\s+—\s+(.+)$/i.exec(title))) {
        next = { kind: 'sub', name: titleCase(m[1]), lines: [] };
      } else if ((m = /^EVOLU[CÇ][AÃ]O\s+\d+\s+—\s+(.+)$/i.exec(title))) {
        next = {
          kind: 'evo',
          name: titleCase(m[1].split('/')[0].trim()),
          lines: [],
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
          lines: [],
        };
      } else if (started) {
        warn(`Título de nível 1 não reconhecido: "${title}".`);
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
    if (!started || skipping) continue;
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      const title = h2[1].trim();
      if (IGNORED_SECTION.test(title)) {
        confLines = [];
        if (/^confer/i.test(title)) conference.push(confLines);
        current?.lines.push(`## ${title}`);
        continue;
      }
      confLines = null;
    } else if (confLines) {
      confLines.push(line);
    }
    current?.lines.push(line);
  }
  return { blocks, conference };
}

function parseBlock(
  block: IBlock,
  sharedNames: string[],
  warn: (msg: string) => void
): IParsedBlock {
  const parsed: IParsedBlock = {
    kind: block.kind,
    name: block.name,
    slug: slugify(block.name),
    epithet: block.headingEpithet,
    info: { speed: {}, facts: [] },
    notes: [],
    traits: [],
    extraTables: [],
  };
  const where = `${block.name}`;
  const w = (msg: string) => warn(`${where}: ${msg}`);

  // Seções: tudo antes do primeiro "## " é o preâmbulo.
  const sections: { title: string; lines: string[] }[] = [
    { title: '', lines: [] },
  ];
  for (const line of block.lines) {
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      sections.push({ title: h2[1].trim(), lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }

  let akaLine: string | undefined;
  for (const section of sections) {
    const key = fold(section.title);
    if (section.title && IGNORED_SECTION.test(section.title)) continue;

    if (!section.title) {
      // Preâmbulo: epíteto, nomes alternativos, imagem; Fadas trazem o texto e
      // a tabela de informações aqui mesmo.
      const rest: string[] = [];
      for (const raw of section.lines) {
        const line = raw.trim();
        let m: RegExpExecArray | null;
        if ((m = /^\*([^*].*[^*])\*$/.exec(line))) {
          parsed.epithet = noPeriod(m[1]);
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
            /^\*\*Imagem[^*:]*:\*\*\s*([A-Z0-9-]+)\s*—\s*\[[^\]]*\]\((https?:[^)\s]+)\)/.exec(
              line
            ))
        ) {
          parsed.imageId = m[1];
          parsed.imageUrl = m[2];
        } else if ((m = /^\*\*URL direta:\*\*\s*(\S+)/.exec(line))) {
          if (parsed.imageUrl && m[1] !== parsed.imageUrl)
            w(`URL direta diverge do link da imagem (${m[1]}).`);
        } else {
          rest.push(raw);
        }
      }
      const els = elementsOf(rest);
      const prose = proseOf(els);
      if (prose) parsed.history = prose;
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
    if (key === 'apresentacao') {
      parsed.history = proseOf(els);
    } else if (
      key.startsWith('informacoes gerais') ||
      key.startsWith('informacoes especificas')
    ) {
      for (const el of els) {
        if (el.t === 'table') {
          if (fold(el.table.head[0] ?? '') === 'campo')
            parsed.info = readInfo(el.table.rows, w);
          else parsed.extraTables.push(el.table);
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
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
        w(`seção "${section.title}" fora do lugar esperado.`);
      // Reagrupa por "### Nome".
      let name: string | null = null;
      let body: string[] = [];
      const push = () => {
        if (name) parsed.traits.push(parseTrait(name, body, sharedNames, w));
      };
      for (const raw of section.lines) {
        const h3 = /^###\s+(.+)$/.exec(raw);
        if (h3 && !raw.startsWith('####')) {
          push();
          name = clean(h3[1]);
          body = [];
        } else if (name) {
          body.push(raw);
        } else if (raw.trim() && !/^-{3,}$/.test(raw.trim())) {
          w(
            `texto fora de habilidade em "${section.title}": "${raw.trim().slice(0, 50)}".`
          );
        }
      }
      push();
    } else if (key.startsWith('cultura')) {
      parsed.behavior = proseOf(els);
    } else if (key.startsWith('anatomia dracon')) {
      parsed.physical = proseOf(els);
    } else if (key.startsWith('linhagens draconicas')) {
      for (const el of els) {
        if (el.t === 'table') {
          parsed.lineages = el.table.rows.map(([n, element, color]) => ({
            name: n,
            element: element ?? '',
            color: color ?? '',
          }));
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
    } else if (key.startsWith('linhagens familiares')) {
      for (const el of els) {
        if (el.t === 'table') {
          for (const [sub, ancestry, examples] of el.table.rows) {
            parsed.notes.push(`${sub} (${ancestry}): ${examples}.`);
          }
        } else if (el.t === 'p') parsed.notes.push(el.text);
      }
    } else {
      w(`seção não reconhecida: "${section.title}".`);
    }
  }

  if (akaLine) {
    if (parsed.epithet)
      parsed.notes.push(`Também conhecidos como: ${akaLine}.`);
    else parsed.epithet = akaLine;
  }
  return parsed;
}

// ── Aptidões ─────────────────────────────────────────────

function bonusItems(text: string): { fixed: string[]; free: number[] } {
  const fixed: string[] = [];
  const free: number[] = [];
  for (const m of text.matchAll(/\+(\d+)\s*(FOR|DES|CON|INT|SAB|CAR)\b/g)) {
    fixed.push(`${m[2]}+${m[1]}`);
  }
  for (const m of text.matchAll(/\+(\d+)\s*(?:livre|à escolha)/gi)) {
    free.push(Number(m[1]));
  }
  return { fixed, free };
}

const overrideOf = (fixed: string[], free: number[]) =>
  [...fixed, ...free.map((n) => `LIVRE+${n}`)].join(', ');

function readableBonus(fixed: string[], free: number[]) {
  const items = [
    ...fixed.map((f) => {
      const [attr, n] = f.split('+');
      return `+${n} ${attr}`;
    }),
    ...free.map((n) => `+${n} à escolha`),
  ];
  return items.length <= 1
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

// ── Montagem de uma raça ─────────────────────────────────

interface IArtEntry {
  url: string;
  imageId: string;
}

interface IBuildResult {
  data: Omit<IRaceData, 'warnings'>;
  warnings: string[];
  errors: string[];
  images: { id: string; via: 'upload' | 'fallback'; url: string }[];
}

const compact = <T extends object>(obj: T): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0 && k !== 'traits') continue;
    out[k] = v;
  }
  return out as T;
};

function buildRace(
  docKey: string,
  text: string,
  art: Record<string, IArtEntry>
): IBuildResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const warn = (msg: string) => warnings.push(msg);
  const images: IBuildResult['images'] = [];

  const { blocks, conference } = splitBlocks(text, warn);
  const raceBlock = blocks.find((b) => b.kind === 'race');
  if (!raceBlock) throw new Error(`${docKey}: raça principal não encontrada.`);

  // Os nomes das habilidades compartilhadas resolvem o "Substitui:" das demais.
  const race = parseBlock(raceBlock, [], warn);
  const sharedTraitNames = race.traits.map((t) => t.name);
  const subBlocks = blocks.filter((b) => b.kind === 'sub');
  const evoBlocks = blocks.filter((b) => b.kind === 'evo');
  const subs = subBlocks.map((b) => parseBlock(b, sharedTraitNames, warn));
  const evos = evoBlocks.map((b) => parseBlock(b, sharedTraitNames, warn));

  const expected = EXPECTED[docKey];
  if (subs.length !== expected.subraces)
    errors.push(
      `esperava ${expected.subraces} sub-raças, achei ${subs.length}.`
    );
  if (evos.length !== expected.evolutions)
    errors.push(
      `esperava ${expected.evolutions} evoluções, achei ${evos.length}.`
    );

  // ── Imagens
  const imageOf = (b: IParsedBlock) => {
    if (!b.imageId || !b.imageUrl) {
      errors.push(`${b.name}: sem imagem no documento.`);
      return undefined;
    }
    const entry = art[b.imageId];
    if (entry) {
      if (entry.url !== b.imageUrl)
        warn(
          `${b.name}: URL de race-art.json (${entry.url}) difere do documento.`
        );
      images.push({
        id: b.imageId,
        via: 'upload',
        url: `/api/images/${entry.imageId}`,
      });
      return { url: `/api/images/${entry.imageId}` };
    }
    images.push({ id: b.imageId, via: 'fallback', url: b.imageUrl });
    return { url: b.imageUrl };
  };

  // Conferência de imagens: id → URL do documento.
  const confTables = conference.flatMap((lines) =>
    elementsOf(lines).flatMap((el) => (el.t === 'table' ? [el.table] : []))
  );
  const imageTable = confTables.find((t) =>
    ['id', 'identificador'].includes(fold(t.head[0] ?? ''))
  );
  const used = new Map(
    [race, ...subs, ...evos]
      .filter((b) => b.imageId)
      .map((b) => [b.imageId as string, b.imageUrl as string])
  );
  if (imageTable) {
    const listed = new Map(
      imageTable.rows.map((r) => [r[0], r[r.length - 1]] as const)
    );
    for (const [id, url] of used) {
      if (listed.get(id) !== url)
        errors.push(`imagem ${id}: URL diverge da tabela de conferência.`);
    }
    for (const id of listed.keys()) {
      if (!used.has(id)) errors.push(`imagem ${id} da tabela não foi usada.`);
    }
  } else {
    warn('tabela de conferência de imagens não encontrada.');
  }

  // ── Checagem de habilidades exclusivas (tabelas de conferência)
  const clauseName = (cell: string) =>
    cell.replace(/\s*\(.*?\)\s*/g, '').trim();
  const inheritTable = confTables.find(
    (t) => fold(t.head[0] ?? '') === 'caracteristica'
  );
  if (inheritTable) {
    const columns = inheritTable.head.slice(1).map((h) => fold(h));
    const expectedBySub = new Map<string, Set<string>>();
    for (const sub of subs) expectedBySub.set(fold(sub.name), new Set());
    for (const col of columns) {
      if (!expectedBySub.has(col))
        errors.push(`conferência cita sub-raça desconhecida "${col}".`);
    }
    for (const row of inheritTable.rows) {
      const name = clauseName(row[0]);
      const exclusive = row.slice(1).map((c) => /^exclusiva/i.test(c));
      if (!exclusive.some(Boolean)) {
        if (!race.traits.some((t) => fold(t.name) === fold(name)))
          errors.push(
            `conferência: "${name}" (herdada) não está nas habilidades da raça.`
          );
        continue;
      }
      exclusive.forEach((is, idx) => {
        if (is) expectedBySub.get(columns[idx])?.add(fold(name));
      });
    }
    for (const sub of subs) {
      const want = expectedBySub.get(fold(sub.name)) ?? new Set<string>();
      const have = new Set(sub.traits.map((t) => fold(t.name)));
      for (const n of want)
        if (!have.has(n))
          errors.push(`${sub.name}: falta a habilidade exclusiva "${n}".`);
      for (const n of have)
        if (!want.has(n))
          errors.push(
            `${sub.name}: habilidade "${n}" não está marcada como exclusiva.`
          );
    }
  } else {
    errors.push('tabela de conferência de herança não encontrada.');
  }
  const evoTable = confTables.find(
    (t) => fold(t.head[0] ?? '') === 'campo' && evos.length > 0
  );
  if (evos.length > 0) {
    if (!evoTable)
      errors.push('tabela de conferência das evoluções não encontrada.');
    else {
      const row = evoTable.rows.find(
        (r) => fold(r[0]) === 'caracteristicas evolutivas'
      );
      evoTable.head.slice(1).forEach((h, idx) => {
        const evo = evos.find((e) => fold(e.name) === fold(h));
        if (!evo) {
          errors.push(`conferência cita evolução desconhecida "${h}".`);
          return;
        }
        const names = (row?.[idx + 1] ?? '')
          .split(/,\s*|\s+e\s+/)
          .map(clean)
          .filter(Boolean);
        for (const n of names)
          if (!evo.traits.some((t) => fold(t.name) === fold(n)))
            errors.push(
              `${evo.name}: falta a característica evolutiva "${n}".`
            );
      });
    }
  }

  // ── Aptidões por sub-raça
  const aptTrait = race.traits.find((t) => fold(t.name) === 'aptidoes raciais');
  const isHumans = docKey === 'humanos';
  const aptOf = new Map<string, { override: string; text: string }>();
  if (!isHumans) {
    if (!aptTrait?.table)
      errors.push('"Aptidões Raciais" sem tabela por sub-raça.');
    for (const sub of subs) {
      const row = aptTrait?.table?.rows.find(
        (r) => fold(r[0]) === fold(sub.name)
      );
      if (!row) {
        errors.push(`${sub.name}: sem linha na tabela de Aptidões Raciais.`);
        continue;
      }
      const fixed = bonusItems(row[1]).fixed;
      const free = [Number(/\d+/.exec(row[2] ?? '')?.[0] ?? 0)].filter(Boolean);
      const total =
        fixed.reduce((n, f) => n + Number(f.split('+')[1]), 0) +
        free.reduce((n, f) => n + f, 0);
      if (total !== 3)
        errors.push(`${sub.name}: aptidões somam ${total}, esperado 3.`);
      const override = overrideOf(fixed, free);
      const parsedOverride = parseBonusOverride(override);
      if (!parsedOverride)
        errors.push(`${sub.name}: override inválido "${override}".`);
      aptOf.set(sub.slug, { override, text: readableBonus(fixed, free) });
      if (sub.info.apt) {
        const info = bonusItems(sub.info.apt.split(' — ')[0]);
        const a = overrideOf([...info.fixed].sort(), info.free);
        const b = overrideOf([...fixed].sort(), free);
        if (a !== b)
          warn(
            `${sub.name}: Aptidões da ficha da sub-raça (${a}) diferem da tabela (${b}).`
          );
      }
    }
  }

  // ── Perfil da raça
  const profileOf = (b: IParsedBlock): IRaceProfile => ({
    access: b.info.access,
    rarity: b.info.rarity,
    epithet: b.epithet,
    aka: b.aka,
    height: b.info.height,
    maturity: b.info.maturity,
    longevity: b.info.longevity,
    facts: b.info.facts,
    history: b.history,
    behavior: b.behavior,
    physical: b.physical,
    size: b.info.size,
    traits: b.traits,
    notes: b.notes,
  });

  const raceWalk = race.info.speed.walk;
  const raceProfile = compact({
    ...profileOf(race),
    speed: speedText(race.info.speed),
    abilityBonusOverride: isHumans ? 'LIVRE+1, LIVRE+1, LIVRE+1' : 'NENHUM',
    abilityScoreIncrease: isHumans
      ? '+1 em três atributos à escolha'
      : 'Definido pela sub-raça: 3 pontos (2 fixos e 1 à escolha)',
    creationGrants: CREATION_GRANTS[docKey]?.race,
  });
  if (raceProfile.speed) {
    const check = parseSpeed(raceProfile.speed);
    if (
      check.walk !== race.info.speed.walk ||
      check.fly !== race.info.speed.fly
    )
      errors.push(
        `deslocamento da raça não bate com parseSpeed: "${raceProfile.speed}".`
      );
  }

  // Disponibilidade por sexo (Fadas): coluna da tabela geral.
  const availability = new Map<string, 'M' | 'F'>();
  for (const table of race.extraTables) {
    const col = table.head.findIndex((h) => /disponibilidade/i.test(h));
    if (col === -1) continue;
    for (const row of table.rows) {
      const value = fold(row[col] ?? '');
      if (value.startsWith('masculin')) availability.set(fold(row[0]), 'M');
      else if (value.startsWith('feminin')) availability.set(fold(row[0]), 'F');
    }
  }

  const toSub = (b: IParsedBlock, evolution: boolean) => {
    const slug = PRESERVED_SLUGS[fold(b.name)] ?? b.slug;
    const own = b.info.speed;
    const hasOwn =
      own.walk !== undefined || own.fly !== undefined || own.swim !== undefined;
    const sp = hasOwn ? speedText(own, raceWalk) : undefined;
    if (sp) {
      const check = parseSpeed(sp);
      const want = { walk: own.walk ?? raceWalk, fly: own.fly, swim: own.swim };
      if (
        check.walk !== want.walk ||
        check.fly !== want.fly ||
        check.swim !== want.swim
      )
        errors.push(`${b.name}: deslocamento "${sp}" não bate com parseSpeed.`);
    }
    const apt = aptOf.get(b.slug);
    const sex = availability.get(fold(b.name));
    let availabilityNote: string | undefined;
    if (sex) {
      const sentences = (b.history ?? '').split(/(?<=\.)\s+/);
      const at = sentences.findIndex((x) =>
        /dispon[ií]vel exclusivamente/i.test(x)
      );
      if (at !== -1) {
        const follow = /preexistentes/i.test(sentences[at + 1] ?? '')
          ? ` ${sentences[at + 1]}`
          : '';
        availabilityNote = `${sentences[at]}${follow}`;
      }
    }
    const profile = compact({
      ...profileOf(b),
      speed: sp,
      abilityBonusOverride: apt?.override,
      abilityScoreIncrease: apt?.text,
      creationGrants: CREATION_GRANTS[docKey]?.subs?.[b.slug],
      availability: sex ? compact({ sex, note: availabilityNote }) : undefined,
      name: b.name,
      slug,
      image: imageOf(b),
    });
    if (evolution) {
      const origin = b.info.origin;
      return compact({ ...profile, origin }) as IEvolution;
    }
    return profile as ISubrace;
  };

  const subraces = subs.map((b) => toSub(b, false));
  const evolutions = evos.map((b) => toSub(b, true));
  // Aptidões Estelares: o conjunto vem da tabela da própria habilidade.
  for (const evo of evolutions) {
    const trait = evo.traits.find((t) => fold(t.name) === 'aptidoes estelares');
    const attrOfName: Record<string, string> = {
      forca: 'FOR',
      destreza: 'DES',
      constituicao: 'CON',
      inteligencia: 'INT',
      sabedoria: 'SAB',
      carisma: 'CAR',
    };
    if (trait?.table) {
      const items = trait.table.rows
        .filter((r) => attrOfName[fold(r[0])])
        .map((r) => `+${r[1].replace('+', '')} ${attrOfName[fold(r[0])]}`);
      const { fixed } = bonusItems(items.join(' '));
      const total = items.reduce(
        (n, i) => n + Number(/\d+/.exec(i)?.[0] ?? 0),
        0
      );
      evo.abilityScoreIncrease = `${readableBonus(fixed, [])} (total +${total})`;
    }
  }

  const lineages = race.lineages;
  const data: Omit<IRaceData, 'warnings'> = {
    ...(raceProfile as IRaceProfile),
    name: race.name,
    slug: race.slug,
    unique: false,
    images: (() => {
      const cover = imageOf(race);
      return cover ? [cover] : [];
    })(),
    subraces,
    managed: true,
    ...(docKey === 'fadas' ? { baseOnlyTraits: [] } : {}),
    ...(lineages ? { lineages } : {}),
    ...(evolutions.length ? { evolutions } : {}),
  };
  if (race.slug !== docKey)
    warn(`slug da raça "${race.slug}" difere da chave "${docKey}".`);
  return { data, warnings, errors, images };
}

// ── Banco: diff, aplicação ───────────────────────────────

type TDoc = Record<string, unknown>;

const SCALARS = [
  'name',
  'access',
  'rarity',
  'epithet',
  'aka',
  'height',
  'maturity',
  'longevity',
  'size',
  'speed',
  'age',
  'alignment',
  'languages',
  'languagesOverride',
  'abilityScoreIncrease',
  'abilityBonusOverride',
  'creationGrants',
  'managed',
  'sourceUrl',
] as const;

const LONG = ['history', 'behavior', 'physical'] as const;

const show = (v: unknown) => {
  if (v === undefined || v === null || v === '') return '∅';
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > 70 ? `${s.slice(0, 67)}…` : s;
};

function diffProfile(before: TDoc | undefined, after: TDoc, label: string) {
  const lines: string[] = [];
  const cleared: string[] = [];
  for (const key of [...SCALARS, ...LONG]) {
    const b = before?.[key];
    const a = after[key];
    if (JSON.stringify(b ?? null) === JSON.stringify(a ?? null)) continue;
    if (b && !a) cleared.push(`${label}.${key}`);
    if ((LONG as readonly string[]).includes(key)) {
      lines.push(
        `${label}.${key}: ${String(b ?? '').length} → ${String(a ?? '').length} caracteres`
      );
    } else {
      lines.push(`${label}.${key}: ${show(b)} → ${show(a)}`);
    }
  }
  return { lines, cleared };
}

function imageIds(doc?: TDoc | null) {
  if (!doc) return new Set<string>();
  const subs = (doc.subraces as TDoc[] | undefined) ?? [];
  const evos = (doc.evolutions as TDoc[] | undefined) ?? [];
  const urls = [
    ...((doc.images as { url?: string }[] | undefined) ?? []).map((i) => i.url),
    ...[...subs, ...evos].map(
      (s) => (s.image as { url?: string } | undefined)?.url
    ),
  ];
  return uploadedImageIds(urls);
}

async function main() {
  const apply = process.argv.includes('--apply');
  if (apply && process.argv.includes('--dry')) {
    throw new Error('Use --dry OU --apply, não os dois.');
  }
  const only = process.argv
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',')
    .map((s) => fold(s))
    .filter(Boolean);

  const artLoaded = fs.existsSync(ART_FILE);
  const art: Record<string, IArtEntry> = artLoaded
    ? JSON.parse(fs.readFileSync(ART_FILE, 'utf8'))
    : {};
  console.log(
    artLoaded
      ? `Imagens: ${Object.keys(art).length} entradas em race-art.json.`
      : 'Imagens ainda não enviadas (scripts/data/race-art.json não existe): usando as URLs diretas do documento como fallback.'
  );

  const files = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const m = /^IF_2\.0_([^_]+)_Cadastro/.exec(f);
      return { file: f, key: m ? fold(m[1]) : '' };
    })
    .filter((f) => EXPECTED[f.key]);
  const missing = Object.keys(EXPECTED).filter(
    (k) => !files.some((f) => f.key === k)
  );
  if (missing.length)
    throw new Error(`Documentos ausentes: ${missing.join(', ')}.`);
  const selected = files.filter((f) => !only || only.includes(f.key));
  if (selected.length === 0)
    throw new Error('--only não casou com nenhuma raça.');

  const uri = getConnectionString();
  if (!uri) throw new Error('Conexão com o banco não configurada no .env.');
  await mongoose.connect(uri);

  const players = mongoose.connection.collection('players');
  const citizens = mongoose.connection.collection('citizens');
  let failed = 0;
  const allWarnings: string[] = [];

  const builds = selected.map(({ file, key }) => ({
    key,
    built: buildRace(
      key,
      fs.readFileSync(path.join(DOCS_DIR, file), 'utf8'),
      art
    ),
  }));
  const withErrors = builds.filter((b) => b.built.errors.length > 0);
  if (apply && withErrors.length > 0) {
    for (const { key, built } of withErrors) {
      console.log(`${key}:`);
      for (const e of built.errors) console.log(`  ✗ ${e}`);
    }
    throw new Error('Há erros no parser; nada foi gravado. Rode o --dry.');
  }

  for (const { built } of builds) {
    const { data } = built;
    const existing = await RaceModel.findOne({ slug: data.slug }).lean<TDoc>();
    const doc: TDoc = { ...data };
    const subs = data.subraces;

    console.log(
      `\n${'═'.repeat(70)}\n${data.name} (${data.slug}) — ${existing ? 'atualizada' : 'criada'}`
    );
    console.log(
      `  acesso ${data.access} · raridade ${data.rarity ?? '—'} · tamanho ${data.size ?? '—'} · deslocamento ${data.speed ?? '—'}`
    );
    console.log(
      `  habilidades comuns: ${data.traits.length} (${data.traits.map((t) => t.name).join(', ')})`
    );
    console.log(
      `  baseOnlyTraits: ${data.baseOnlyTraits ? data.baseOnlyTraits.length : '—'} · override ${data.abilityBonusOverride} · grants ${data.creationGrants ?? '—'}`
    );
    if (data.lineages)
      console.log(
        `  linhagens (${data.lineages.length}): ${data.lineages.map((l) => `${l.name}/${l.element}`).join(', ')}`
      );
    if (data.notes?.length)
      console.log(`  notas da raça: ${data.notes.length}`);
    console.log(`  capa: ${data.images[0]?.url ?? '—'}`);
    console.log(`  sub-raças (${subs.length}):`);
    for (const s of subs) {
      console.log(
        `    · ${s.name} [${s.slug}] apt ${s.abilityBonusOverride ?? '(herda)'} | desl. ${s.speed ?? '(herda)'} | ${s.traits.length} hab. (${s.traits.map((t) => t.name).join(', ')}) | ${s.image?.url ?? 'sem imagem'}${s.availability ? ` | sexo ${s.availability.sex}` : ''}`
      );
    }
    if (data.evolutions?.length) {
      console.log(`  evoluções (${data.evolutions.length}):`);
      for (const e of data.evolutions) {
        console.log(
          `    · ${e.name} [${e.slug}] acesso ${e.access} (${e.rarity ?? '—'}) | ${e.traits.length} hab. (${e.traits.map((t) => `${t.name}${t.options ? `[${t.options.length} opções]` : ''}`).join(', ')}) | ${e.image?.url ?? 'sem imagem'}`
        );
      }
    }
    const upload = built.images.filter((i) => i.via === 'upload').length;
    const fallback = built.images.filter((i) => i.via === 'fallback').length;
    console.log(
      `  imagens: ${upload} via upload, ${fallback} via URL do documento (fallback)`
    );

    // Diff do banco
    const diff = diffProfile(existing ?? undefined, doc, 'raça');
    const cleared = [...diff.cleared];
    const lines = [...diff.lines];
    const oldSubs = new Map(
      ((existing?.subraces as TDoc[] | undefined) ?? []).map((s) => [
        s.slug as string,
        s,
      ])
    );
    for (const s of subs) {
      const d = diffProfile(
        oldSubs.get(s.slug),
        s as unknown as TDoc,
        `sub:${s.slug}`
      );
      lines.push(...(oldSubs.has(s.slug) ? d.lines : [`sub:${s.slug}: NOVA`]));
      cleared.push(...d.cleared);
    }
    const gone = [...oldSubs.keys()].filter(
      (slug) => !subs.some((s) => s.slug === slug)
    );
    if (gone.length) lines.push(`sub-raças removidas: ${gone.join(', ')}`);
    console.log('  diff (escalares):');
    for (const l of lines) console.log(`    ${l}`);
    console.log(
      `  campos limpos: ${cleared.length ? cleared.join(', ') : 'nenhum'}`
    );

    // Fichas apontando para sub-raça que some
    if (existing) {
      const orphan = [
        ...(await players
          .find({ raceId: existing._id })
          .project({ slug: 1, name: 1, raceChoice: 1 })
          .toArray()),
        ...(await citizens
          .find({ raceId: existing._id })
          .project({ slug: 1, name: 1, raceChoice: 1 })
          .toArray()),
      ].filter((p) => {
        const sub = (p.raceChoice as { subrace?: string } | undefined)?.subrace;
        return sub && !subs.some((s) => s.slug === sub);
      });
      if (orphan.length)
        console.log(
          `  fichas com sub-raça removida: ${orphan.map((p) => `${p.slug} (${(p.raceChoice as { subrace?: string }).subrace})`).join(', ')}`
        );
    }

    // Validação de schema
    try {
      await new RaceModel({ ...doc, importedAt: new Date() }).validate();
    } catch (error) {
      built.errors.push(
        `schema: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    if (process.argv.includes('--show')) {
      console.log(JSON.stringify(data, null, 1));
    }

    if (built.warnings.length) {
      console.log('  avisos do parser:');
      for (const w of built.warnings) console.log(`    ⚠ ${w}`);
      allWarnings.push(...built.warnings.map((w) => `${data.name}: ${w}`));
    } else {
      console.log('  avisos do parser: nenhum');
    }
    if (built.errors.length) {
      failed += 1;
      console.log('  ERROS:');
      for (const e of built.errors) console.log(`    ✗ ${e}`);
      continue;
    }

    // Elfos: ficha do Elfo Estelar antigo é religada à evolução.
    let relink: { id: unknown; slug: string }[] = [];
    let oldEstelar: TDoc | null = null;
    if (data.slug === 'elfos') {
      oldEstelar = await RaceModel.findOne({
        slug: 'elfo-estelar',
      }).lean<TDoc>();
      if (oldEstelar) {
        relink = (
          await players
            .find({ raceId: oldEstelar._id })
            .project({ slug: 1 })
            .toArray()
        ).map((p) => ({ id: p._id, slug: String(p.slug) }));
        console.log(
          `  religar fichas: ${relink.map((r) => r.slug).join(', ') || 'nenhuma'} → raceId elfos, raceChoice {evolution:'elfo-estelar'}; remover raça antiga elfo-estelar`
        );
      } else {
        console.log('  raça antiga elfo-estelar: não existe (nada a religar).');
      }
    }

    if (!apply) continue;

    // ── Gravação
    const before = existing
      ? await RaceModel.findOne({ slug: data.slug })
          .select('_id createdAt summary images subraces evolutions')
          .lean<TDoc>()
      : null;
    const summary = existing?.summary;
    const replaced = await RaceModel.findOneAndReplace(
      { slug: data.slug },
      {
        ...doc,
        ...(summary ? { summary } : {}),
        importedAt: new Date(),
        ...(before ? { createdAt: before.createdAt } : {}),
      },
      { upsert: true, runValidators: true, returnDocument: 'after' }
    );
    const keep = imageIds(replaced?.toObject() as TDoc);
    await deleteUnreferencedImages(
      [...imageIds(before)].filter((id) => !keep.has(id))
    );
    console.log('  ✓ gravada.');

    if (data.slug === 'elfos' && oldEstelar && replaced) {
      // Players store raceId as ObjectId (db/players/schema.ts). Citizens have
      // no race today (raceId is a string there), so only players are relinked.
      for (const r of relink) {
        await players.updateOne(
          { _id: r.id as never },
          {
            $set: {
              raceId: replaced._id,
              race: data.name,
              raceChoice: { evolution: 'elfo-estelar' },
            },
          }
        );
      }
      const removed = await removeRace('elfo-estelar');
      console.log(
        `  ✓ ${relink.length} ficha(s) religada(s); raça antiga elfo-estelar ${removed.success ? 'removida' : 'NÃO removida'}.`
      );
    }
  }

  console.log(`\n${'═'.repeat(70)}`);
  console.log(`Avisos do parser: ${allWarnings.length}`);
  for (const w of allWarnings) console.log(`  ⚠ ${w}`);
  if (failed)
    console.log(
      `\n${failed} raça(s) com erro; nada além das corretas foi gravado.`
    );
  console.log(
    apply
      ? '\nGravação concluída.'
      : '\nDry-run: nada gravado. Use --apply para gravar.'
  );
  await mongoose.disconnect();
  if (failed) process.exit(1);
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
