import type { IClassKit, IKitPower } from '../../db/classes/classKit.d';
import { isOpenToAll } from '../classView/visibility';
import { fold, sanitizeDoc } from '../raceDoc/text';
import { activationGroup, classifyActivation } from './activation';
import { limitExpression } from './limits';
import { countKit } from './counts';
import { sectionsOf } from './lines';
import { applyOverlay } from './overlay';
import { pendingsOf, targetOf } from './pendings';
import { imageOf, parseSections, type IParseContext } from './parse';
import type {
  IClassDocIssue,
  IClassDocResult,
  IClassOverlay,
  IDocPending,
  IDocReview,
} from './types';

export interface IClassDocOptions {
  /** Powers of the stored class: the ones found again keep their id. */
  previous?: IPreviousPower[];
}

export interface IPreviousPower {
  id: string;
  name: string;
  ref?: string;
  archetypeId?: string;
}

/**
 * Matched by editorial number, else by current name (within the archetype
 * first): a renamed numbered power and a power that lost its number keep ids.
 */
function keepIds(kit: IClassKit, previous: IPreviousPower[]) {
  const free = new Set(previous);
  const passes: ((a: IKitPower, b: IPreviousPower) => boolean)[] = [
    (a, b) => !!a.ref && a.ref === b.ref,
    (a, b) => fold(a.name) === fold(b.name) && a.archetypeId === b.archetypeId,
    (a, b) => fold(a.name) === fold(b.name),
  ];
  const pending = new Set(kit.powers);
  for (const same of passes) {
    for (const power of pending) {
      const found = [...free].find((old) => same(power, old));
      if (!found) continue;
      power.id = found.id;
      free.delete(found);
      pending.delete(power);
    }
  }
  return [...free];
}

/** Editorial remarks that slipped into public texts. */
const EDITORIAL =
  /\bconfirmar (a|o|se|no|na)\b|(serão|será) \S+ posteriormente|identidade futura|do futuro\b|futuro bestiário|redução aprovada|não restaurar|gatilho aprovado|inicial registrada|oportunidade futura|sem inventar|a conferir|conferir redação|desenvolvimento futuro|serão (desenvolvid|registrad)|em atualização|regra substituta|sem criar (uma |a )?(nova )?regra|editorialmente|dependência editorial|\bvalidar (as|os) notas\b|requer(em)? validação|catálogo validado|apêndice de validação|não executar [^.]* em produção|regra [^.]*\bvigente\b|versão visual|referência editorial|atualização posterior/i;

const sentences = (text: string) => text.split(/(?<=[.;]) +(?=\p{Lu})|\n+/u);

function reviewOf(kit: IClassKit): IDocReview[] {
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
    ...kit.powers.flatMap((p): [string, string][] => [
      [targetOf(p), p.summary ?? ''],
      [targetOf(p), p.description],
    ]),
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

/**
 * A cost on an ability that reads as Passiva only may be an optional spend the
 * label did not tell apart. Classifications from the overlay are settled.
 */
function unsettledCosts(
  kit: IClassKit,
  fromLabel: Map<IKitPower, IKitPower['activations']>
): IClassDocIssue[] {
  return kit.powers
    .filter(
      (p) =>
        p.costs.some((c) => c.amount !== 0 || c.stance?.amount) &&
        p.activations === fromLabel.get(p) &&
        p.activations?.every((a) => a.kind === 'passive')
    )
    .map((p) => ({
      level: 'warning',
      where: targetOf(p),
      message: `"${p.name}" é só Passiva e tem custo (${p.costs.map((c) => c.text).join(', ')}): confira se há gasto opcional.`,
    }));
}

/** Holes in the P numbering: powers the documents mention but do not bring. */
function missingRefs(kit: IClassKit): IDocPending[] {
  const numbers = new Set(
    kit.powers.flatMap((p) =>
      // Other trails ("MON-T01") are ids, not a numbering with holes.
      p.ref && /^P\d+$/.test(p.ref) ? [Number(p.ref.slice(1))] : []
    )
  );
  if (!numbers.size) return [];
  const out: IDocPending[] = [];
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
    activationLabels: new Map(),
    baseSections: overlay.baseSections,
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

  // Images: the media table is the reference and inline images, when there are
  // any, must agree. A document with no such table has only the inline ones.
  const imageFor = (name: string, key: string) => {
    const listed = ctx.media.get(key === 'capa' ? fold(kit.name) : key);
    const inline = ctx.inline.get(key);
    if (ctx.media.size && ctx.inline.size && listed !== inline) {
      fail(name, `Imagem diverge entre o texto e o registro de mídia.`);
    }
    const url = ctx.media.size ? listed : inline;
    return url ? imageOf(name, url) : undefined;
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

  const gone = keepIds(kit, options.previous ?? []);
  for (const power of gone) {
    ctx.issues.push({
      level: 'warning',
      where: power.ref ?? power.name,
      message: `"${power.name}" (${power.id}) estava na classe e sumiu.`,
    });
  }
  const ids = new Set<string>();
  const refs = new Set<string>();
  for (const power of kit.powers) {
    if (ids.has(power.id)) fail(power.name, `Id repetido: ${power.id}.`);
    ids.add(power.id);
    if (!power.ref) continue;
    if (refs.has(power.ref)) fail(power.ref, 'Referência repetida.');
    refs.add(power.ref);
  }

  // The progression table and the base abilities must tell the same story.
  const base = kit.powers.filter((p) => p.origin === 'base');
  for (const level of base.length ? kit.progression : []) {
    const named = (level.baseAbilities ?? '')
      .split(';')
      .map((name) => fold(name.trim()))
      .filter((name) => name && !name.startsWith('sem '));
    const granted = base
      .filter((p) => p.level === level.level)
      .map((p) => fold(p.name));
    if (named.sort().join() !== granted.sort().join()) {
      ctx.issues.push({
        level: 'warning',
        where: `nivel:${level.level}`,
        message: 'Progressão e tabela de habilidades-base divergem.',
      });
    }
  }

  linkPowers(kit);
  // Before the overlay, which declares what the labels do not say.
  const unread = new Map<IKitPower, { label?: string; text: string }>();
  const fromLabel = new Map<IKitPower, IKitPower['activations']>();
  for (const power of kit.powers) {
    const label = ctx.activationLabels.get(power) ?? power.type;
    const read = classifyActivation(label, power.description);
    if ('reason' in read) unread.set(power, { label, text: read.reason });
    else {
      Object.assign(power, read);
      fromLabel.set(power, read.activations);
    }
  }
  const loose = applyOverlay(kit, overlay, text, ctx.issues);
  ctx.issues.push(...unsettledCosts(kit, fromLabel));

  for (const a of kit.archetypes) {
    if (a.status === 'reserved') continue;
    if (a.availability && !isOpenToAll(a.availability) && !a.requires.length) {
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

  // Holes only mean something while every power is numbered.
  const holes = missingRefs(kit);
  const numbered = kit.powers.every((p) => p.ref);
  if (!numbered && holes.length) {
    ctx.issues.push({
      level: 'warning',
      where: 'Numeração',
      message: `Sem uso: ${holes.map((h) => h.target).join(', ')}.`,
    });
  }

  return {
    kit: kit.name ? kit : null,
    pendings: [...pendingsOf(kit), ...(numbered ? holes : []), ...loose],
    review: reviewOf(kit),
    limitHints: kit.powers.flatMap((p) => {
      const excerpt = p.limits?.length ? undefined : limitExpression(p);
      return excerpt
        ? [{ target: targetOf(p), id: p.id, name: p.name, excerpt }]
        : [];
    }),
    // Apart from `pending`: it must not change the status of any piece.
    unclassified: [...unread]
      .filter(([power]) => activationGroup(power) === 'none')
      .map(([power, { label, text }]) => ({
        target: targetOf(power),
        id: power.id,
        name: power.name,
        ...(label ? { label } : {}),
        text,
      })),
    issues: ctx.issues,
    ignored: [...ctx.ignored]
      .filter(([i]) => !ctx.used.has(i))
      .sort(([a], [b]) => a - b)
      .map(([i, reason]) => ({ line: i + 1, reason, text: lines[i] })),
    counts,
  };
}
