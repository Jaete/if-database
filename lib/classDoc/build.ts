import type { IClassKit } from '../../db/classDrafts/classKit.d';
import type {
  IDraftPending,
  IDraftReview,
} from '../../db/classDrafts/classDraft.d';
import { fold, sanitizeDoc } from '../raceDoc/text';
import { countKit } from './counts';
import { sectionsOf } from './lines';
import { applyOverlay } from './overlay';
import { imageOf, parseSections, type IParseContext } from './parse';
import type { IClassDocResult, IClassOverlay } from './types';

export interface IClassDocOptions {
  /** ref → id of the previous draft: a renamed power keeps its id. */
  previousIds?: Record<string, string>;
}

/** Editorial remarks that slipped into public texts. */
const EDITORIAL =
  /\bconfirmar\b|posteriormente|sem inventar|oportunidade futura|a conferir|conferir redação|desenvolvimento futuro|serão (desenvolvid|registrad)|em atualização/i;

const sentences = (text: string) => text.split(/(?<=[.;]) +(?=\p{Lu})|\n+/u);

function reviewOf(kit: IClassKit): IDraftReview[] {
  const texts: [string, string | undefined][] = [
    ['classe', kit.identity],
    ...kit.description.map((t): [string, string] => ['classe', t]),
    ...kit.sharedRules.map((t): [string, string] => ['regras', t]),
    ...kit.archetypes
      .filter((a) => a.status !== 'reserved')
      .flatMap((a) =>
        [...a.description, ...a.notes].map((t): [string, string] => [
          `archetype:${a.id}`,
          t,
        ])
      ),
    ...kit.powers.map((p): [string, string] => [p.ref!, p.description]),
  ];
  return texts.flatMap(([target, text]) =>
    sentences(text ?? '')
      .filter((s) => EDITORIAL.test(s))
      .map((excerpt) => ({ target, excerpt }))
  );
}

/** Requirements and upgrades the text states by name. */
function linkPowers(kit: IClassKit) {
  const names = [...kit.powers].sort((a, b) => b.name.length - a.name.length);
  const named = (text: string) => names.find((p) => text.startsWith(p.name));
  for (const power of kit.powers) {
    for (const match of power.description.matchAll(/\b[Rr]equer /g)) {
      const other = named(
        power.description.slice(match.index + match[0].length)
      );
      if (other && other !== power) {
        power.requires = [
          ...(power.requires ?? []),
          { kind: 'power', id: other.id },
        ];
      }
    }
    for (const match of power.description.matchAll(
      /\b(?:Evolui(?: apenas)?|Amplia) /g
    )) {
      const other = named(
        power.description.slice(match.index + match[0].length)
      );
      if (other && other !== power) power.improves = [other.id];
    }
    if (power.origin === 'exclusive' && power.archetypeId) {
      power.requires = [
        { kind: 'archetype', id: power.archetypeId },
        ...(power.requires ?? []),
      ];
    }
    if (/repetível/i.test(power.description)) {
      power.repeatable = {
        distinctChoice: /(escolhas|estilos|escolas) distint/i.test(
          power.description
        ),
      };
    }
  }
}

/** Holes in the P numbering: powers the documents mention but do not bring. */
function missingRefs(kit: IClassKit): IDraftPending[] {
  const numbers = new Set(kit.powers.map((p) => Number(p.ref!.slice(1))));
  if (!numbers.size) return [];
  const out: IDraftPending[] = [];
  for (let n = Math.min(...numbers); n < Math.max(...numbers); n++) {
    if (!numbers.has(n)) {
      out.push({
        target: `P${n}`,
        text: `P${n} falta na numeração do documento.`,
      });
    }
  }
  return out;
}

function pendingsOf(kit: IClassKit): IDraftPending[] {
  const out: IDraftPending[] = [];
  const add = (target: string, list: string[]) =>
    out.push(...list.map((text) => ({ target, text })));
  kit.info.forEach((i) => add('classe', i.pending));
  kit.progression.forEach((l) => add(`nivel:${l.level}`, l.pending));
  kit.stances.forEach((s) => add(`stance:${s.id}`, s.pending));
  kit.archetypes.forEach((a) => add(`archetype:${a.id}`, a.pending));
  kit.powers.forEach((p) => add(p.ref!, p.pending));
  kit.choiceSets.forEach((c) => add(`escolha:${c.id}`, c.pending));
  kit.resources.forEach((r) => add(`recurso:${r.id}`, r.pending));
  return out;
}

/** Document + overlay → kit. Pure: no database, no files. */
export function buildClassDoc(
  input: string,
  overlay: IClassOverlay = {},
  options: IClassDocOptions = {}
): IClassDocResult {
  const { text, tags, longLines, unclosedComment } = sanitizeDoc(input);
  const lines = text.split('\n');
  const kit: IClassKit = {
    slug: '',
    name: '',
    status: 'draft',
    roles: [],
    description: [],
    info: [],
    progression: [],
    stances: [],
    sharedRules: [],
    fragments: [],
    archetypes: [],
    powers: [],
    choiceSets: [],
    resources: [],
    notes: [],
  };
  const ctx: IParseContext = {
    kit,
    issues: [],
    used: new Set(),
    ignored: new Map(),
    media: new Map(),
    inline: new Map(),
    overview: new Map(),
  };
  const fail = (where: string, message: string, line?: number) =>
    ctx.issues.push({ level: 'error', where, message, line });

  if (tags || longLines.length || unclosedComment) {
    fail('Documento', 'Há HTML, comentário aberto ou linha longa demais.');
  }
  parseSections(ctx, sectionsOf(lines));
  if (!kit.name) fail('Documento', 'Cabeçalho da classe não encontrado.');
  if (overlay.slug && overlay.slug !== kit.slug) {
    fail('Overlay', `O overlay é de "${overlay.slug}", não "${kit.slug}".`);
  }

  lines.forEach((line, i) => {
    if (!line.trim() || /^-{3,}$/.test(line.trim())) return;
    if (!ctx.used.has(i) && !ctx.ignored.has(i)) {
      fail('Linha não lida', line.slice(0, 120), i + 1);
    }
  });

  // Images: the media table is the reference, inline images must agree.
  const imageFor = (name: string, key: string) => {
    const listed = ctx.media.get(key === 'capa' ? fold(kit.name) : key);
    const inline = ctx.inline.get(key);
    if (listed !== inline) {
      fail(name, `Imagem diverge entre o texto e o registro de mídia.`);
    }
    return listed ? imageOf(name, listed) : undefined;
  };
  const cover = imageFor(kit.name, 'capa');
  if (cover) kit.image = cover;
  for (const archetype of kit.archetypes) {
    if (archetype.status === 'reserved') continue;
    const image = imageFor(archetype.name, fold(archetype.name));
    if (image) archetype.image = image;
  }
  if (ctx.overview.size !== kit.archetypes.length) {
    fail('Arquétipos', 'A tabela geral e as seções não têm o mesmo total.');
  }

  for (const power of kit.powers) {
    const previous = options.previousIds?.[power.ref!];
    if (previous) power.id = previous;
  }
  const ids = new Set<string>();
  const refs = new Set<string>();
  for (const power of kit.powers) {
    if (ids.has(power.id)) fail(power.ref!, `Id repetido: ${power.id}.`);
    if (refs.has(power.ref!)) fail(power.ref!, 'Referência repetida.');
    ids.add(power.id);
    refs.add(power.ref!);
  }

  linkPowers(kit);
  const loose = applyOverlay(kit, overlay, text, ctx.issues);

  for (const a of kit.archetypes) {
    if (a.status === 'reserved') continue;
    if (
      a.availability &&
      a.availability !== 'Convencional' &&
      !a.requires.length
    ) {
      fail(a.name, `Requisito sem estrutura no overlay: ${a.availability}`);
    }
  }
  for (const piece of [...kit.powers, ...kit.archetypes]) {
    if (piece.status !== 'reserved' && piece.pending.length) {
      piece.status = 'pending';
    }
  }
  for (const piece of [...kit.progression, ...kit.stances]) {
    if (piece.pending.length) piece.status = 'pending';
  }

  const counts = countKit(kit);
  for (const [key, expected] of Object.entries(overlay.expected ?? {})) {
    if (counts[key] !== expected) {
      fail('Contagem', `${key}: esperado ${expected}, lido ${counts[key]}.`);
    }
  }

  return {
    kit: kit.name ? kit : null,
    pendings: [...pendingsOf(kit), ...missingRefs(kit), ...loose],
    review: reviewOf(kit),
    issues: ctx.issues,
    ignored: [...ctx.ignored]
      .filter(([i]) => !ctx.used.has(i))
      .sort(([a], [b]) => a - b)
      .map(([i, reason]) => ({ line: i + 1, reason, text: lines[i] })),
    counts,
  };
}
