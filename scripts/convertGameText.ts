/**
 * One-off conversion of the class texts to the marked format. Dry by default:
 * reads the database and writes an HTML preview in `novas-classes/`.
 *
 *   npx tsx --env-file=.env scripts/convertGameText.ts
 *   npx tsx --env-file=.env scripts/convertGameText.ts --apply [--by=<nome>]
 *
 * Rules are saved as an on-screen edit (they can be reverted there); staff notes
 * are written straight on `kit.notes` and `kitBase.notes`. Running it again
 * changes nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { EJSON } from 'bson';
import type { IKitEdit } from '../db/classes/class.d';
import type { IClassKit } from '../db/classes/classKit.d';
import { getConnectionString } from '../lib/db';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import { documentValue, validateKitEdit } from '../lib/classKitEdits';
import { planKitPublish } from '../lib/classKitEdits/publish';
import {
  collapse,
  convertRules,
  MANA_TITLE,
  missingWords,
  noteUpdates,
  splitFlatTable,
  type IRulesConversion,
} from '../lib/gameText/convert';
import { parse, type TBlock, type TLine } from '../lib/gameText/parse';

const DIR = path.join(__dirname, '..', 'novas-classes');
const PREVIEW = path.join(DIR, 'previa-conversao-texto.html');
const BACKUPS = path.join(DIR, 'backups');
const RULES = { target: 'class', field: 'rules' };

type TNote = IClassKit['notes'][number];

interface IStored {
  _id: mongoose.mongo.ObjectId;
  slug: string;
  edition?: number;
  kit?: IClassKit;
  kitBase?: IClassKit;
  kitEdits?: IKitEdit[];
  kitRev?: number;
  updatedAt?: Date;
}

type TKind = 'title' | 'mana' | 'table' | 'bullets' | 'numbered';

const KINDS: Record<TKind, string> = {
  title: 'Títulos em maiúsculas viram ## Título',
  mana: 'Linhas de custo de mana viram tabela',
  table: 'Nota da staff: tabela achatada',
  bullets: 'Nota da staff: lista com marcadores achatada',
  numbered: 'Nota da staff: lista numerada achatada',
};

interface IChange {
  slug: string;
  kind: TKind;
  where: string;
  before: string;
  after: string;
  /** How the breaks were found, for notes. */
  how?: string;
}

interface INoteFix {
  index: number;
  field: 'kit' | 'kitBase';
  text: string;
}

interface IClassPlan {
  stored: IStored & { kit: IClassKit };
  rules: IRulesConversion;
  notes: INoteFix[];
  document?: IClassKit;
}

function documentKit(stored: IStored): IClassKit | undefined {
  const overlayFile = path.join(DIR, `${stored.slug}.overlay.json`);
  if (!fs.existsSync(overlayFile)) return undefined;
  const overlay = JSON.parse(
    fs.readFileSync(overlayFile, 'utf8')
  ) as IClassOverlay;
  const source = path.join(DIR, path.basename(overlay.document ?? ''));
  if (!overlay.document || !fs.existsSync(source)) return undefined;
  const previous = stored.kitBase ?? stored.kit;
  return (
    buildClassDoc(fs.readFileSync(source, 'utf8'), overlay, {
      previous: previous?.powers,
    }).kit ?? undefined
  );
}

const noteKind = (text: string): TKind =>
  /^\s*\|/.test(text) ? 'table' : /^\s*\d/.test(text) ? 'numbered' : 'bullets';

/** A note that reads as more than one item or row, all on one line. */
const flattened = (text: string) =>
  !text.includes('\n') &&
  (/\|\s*:?-{3,}/.test(text) ||
    /^\s*[-*•·]\s.*\s- \S/.test(text) ||
    /^\s*1[.)]\s.*\s2[.)]\s/.test(text));

/**
 * The breaks come from the source document when it still says the same words;
 * a table can also be split by its column count. Anything else is left alone.
 */
function fixNote(
  note: TNote,
  document: IClassKit | undefined
): { text: string; how: string } | null {
  if (note.text.includes('\n')) return null;
  const source = document?.notes.find(
    (n) =>
      n.section === note.section &&
      n.text.includes('\n') &&
      collapse(n.text) === collapse(note.text)
  );
  if (source) return { text: source.text, how: 'quebras do documento' };
  const table = splitFlatTable(note.text);
  return table ? { text: table, how: 'número de colunas' } : null;
}

function planClass(stored: IStored & { kit: IClassKit }) {
  const document = documentKit(stored);
  const rules = convertRules(documentValue(stored.kit, RULES));
  const changes: IChange[] = [];
  const unsettled = rules.unsettled.map((line) => ({
    slug: stored.slug,
    where: 'Regras',
    text: line,
  }));
  for (const title of rules.titles) {
    changes.push({
      slug: stored.slug,
      kind: 'title',
      where: 'Regras da classe',
      ...title,
    });
  }
  if (rules.mana) {
    changes.push({
      slug: stored.slug,
      kind: 'mana',
      where: 'Regras da classe',
      before: rules.mana.lines.join('\n\n'),
      after: rules.mana.table,
    });
  }

  const notes: INoteFix[] = [];
  for (const field of ['kit', 'kitBase'] as const) {
    (stored[field]?.notes ?? []).forEach((note, index) => {
      const fixed = fixNote(note, document);
      if (fixed) {
        notes.push({ field, index, text: fixed.text });
        if (field === 'kit') {
          changes.push({
            slug: stored.slug,
            kind: noteKind(note.text),
            where: `Nota ${index + 1}: ${note.section}`,
            before: note.text,
            after: fixed.text,
            how: fixed.how,
          });
        }
      } else if (field === 'kit' && flattened(note.text)) {
        unsettled.push({
          slug: stored.slug,
          where: `Nota ${index + 1}: ${note.section}`,
          text: note.text,
        });
      }
    });
  }
  const plan: IClassPlan = { stored, rules, notes, document };
  return { plan, changes, unsettled };
}

const withNotes = (
  kit: IClassKit,
  plan: IClassPlan,
  field: 'kit' | 'kitBase'
) =>
  ({
    ...kit,
    notes: kit.notes.map((note, i) => {
      const fix = plan.notes.find((n) => n.field === field && n.index === i);
      return fix ? { ...note, text: fix.text } : note;
    }),
  }) as IClassKit;

/**
 * Republishes the document over the stored class, before and after the
 * conversion: no edit may become orphan because of it.
 */
function simulate(plan: IClassPlan) {
  const { stored, rules } = plan;
  const oldBase = stored.kitBase ?? stored.kit;
  const newBase = withNotes(oldBase, plan, stored.kitBase ? 'kitBase' : 'kit');
  const edits = stored.kitEdits ?? [];
  let next = edits;
  if (rules.value !== documentValue(stored.kit, RULES)) {
    // Throws when the screen would refuse the value.
    const value = validateKitEdit(oldBase, RULES, rules.value, stored.kit);
    next = [
      ...edits.filter((e) => e.target !== 'class' || e.field !== 'rules'),
      { ...RULES, value, by: 'simulação', at: new Date() },
    ];
  }
  const draft = plan.document ?? newBase;
  const orphans = (base: IClassKit, list: IKitEdit[]) =>
    planKitPublish(draft, { kitBase: base, kitEdits: list })
      .report.filter((r) => r.fate === 'orphan')
      .map((r) => `${r.edit.target} ${r.edit.field}`);
  const before = orphans(oldBase, edits);
  const after = orphans(newBase, next);
  return {
    slug: stored.slug,
    edits: next.length,
    before: before.length,
    created: after.filter((o) => !before.includes(o)),
    noteMismatch: plan.document
      ? plan.notes.filter(
          (fix) => !plan.document!.notes.some((n) => n.text === fix.text)
        ).length
      : 0,
  };
}

// ── Preview ──────────────────────────────────────────────

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const inline = (line: TLine) => line.map((part) => escape(part.text)).join('');

function blockHtml(block: TBlock): string {
  switch (block.type) {
    case 'p':
      return `<p>${block.lines.map(inline).join('<br>')}</p>`;
    case 'h2':
    case 'h3':
      return `<${block.type}>${inline(block.inline)}</${block.type}>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items.map(
        (item) =>
          `<li>${item.checked === undefined ? '' : item.checked ? '☑ ' : '☐ '}${item.lines.map(inline).join('<br>')}${(item.sublists ?? []).map(blockHtml).join('')}</li>`
      );
      return `<${tag}${block.start ? ` start="${block.start}"` : ''}>${items.join('')}</${tag}>`;
    }
    case 'table': {
      const cells = (row: TLine[], tag: string) =>
        `<tr>${row.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      return `<div class="scroll"><table>${cells(block.head, 'th')}${block.rows.map((r) => cells(r, 'td')).join('')}</table></div>`;
    }
    case 'tableRef':
      return '';
  }
}

const render = (text: string) => parse(text).map(blockHtml).join('');

interface IReport {
  changes: IChange[];
  unsettled: { slug: string; where: string; text: string }[];
  bullets: { where: string; text: string }[];
  simulations: ReturnType<typeof simulate>[];
}

function totals(changes: IChange[]) {
  const removed = changes.flatMap((c) => missingWords(c.before, c.after));
  const added = changes.flatMap((c) => missingWords(c.after, c.before));
  return { removed, added };
}

const tally = (list: string[]) => {
  const count = new Map<string, number>();
  for (const word of list) count.set(word, (count.get(word) ?? 0) + 1);
  return [...count].map(([w, n]) => `${w} (${n})`).join(', ') || 'nenhuma';
};

function preview({ changes, unsettled, bullets, simulations }: IReport) {
  // The mana table writes each column label once instead of on every line.
  const mana = totals(changes.filter((c) => c.kind === 'mana'));
  const rest = totals(changes.filter((c) => c.kind !== 'mana'));
  const summary = (Object.keys(KINDS) as TKind[])
    .map(
      (kind) =>
        `<tr><td>${KINDS[kind]}</td><td>${changes.filter((c) => c.kind === kind).length}</td></tr>`
    )
    .join('');
  const sections = (Object.keys(KINDS) as TKind[])
    .map((kind) => {
      const list = changes.filter((c) => c.kind === kind);
      if (!list.length) return '';
      return `<h2 class="group">${KINDS[kind]} (${list.length})</h2>${list
        .map((c) => {
          const lost = missingWords(c.before, c.after);
          const gained = missingWords(c.after, c.before);
          return `<section><h3 class="where">${escape(c.slug)} · ${escape(c.where)}${c.how ? ` <small>${c.how}</small>` : ''}</h3>
<div class="cols"><div><b>Antes</b><pre>${escape(c.before)}</pre></div>
<div><b>Depois (como será gravado)</b><pre>${escape(c.after)}</pre></div></div>
<div class="shown"><b>Como a tela vai ler</b>${render(c.after)}</div>
${lost.length || gained.length ? `<p class="words">Palavras que deixam de se repetir: ${escape(tally(lost))}. Acrescentadas: ${escape(tally(gained))}.</p>` : ''}</section>`;
        })
        .join('')}`;
    })
    .join('');
  return `<!doctype html>
<html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prévia da conversão de texto</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1200px;padding:24px;color:#222;background:#fafaf7}
section{border:1px solid #ccc;border-radius:8px;padding:12px 16px;margin:16px 0;background:#fff}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.cols>div{min-width:0}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f1f1ec;padding:8px;font-size:13px;max-height:420px;overflow:auto}
table{border-collapse:collapse;font-size:13px}
td,th{border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top}
.scroll{overflow:auto}
.words{color:#6a4a00}
@media(max-width:800px){.cols{grid-template-columns:1fr}}
</style>
<h1>Prévia da conversão de texto</h1>
<p>Nada foi gravado.</p>
<table><tr><th>Tipo de mudança</th><th>Quantidade</th></tr>${summary}</table>
<h2>Palavras</h2>
<ul>
<li>Removidas: <b>${rest.removed.length}</b> fora das tabelas de mana. Nas tabelas, nenhum valor sai; os rótulos que se repetiam em cada linha passam a aparecer só no cabeçalho: ${escape(tally(mana.removed))}.</li>
<li>Acrescentadas: ${escape(tally([...mana.added, ...rest.added]))} (título "${MANA_TITLE}" e cabeçalho "Círculo").</li>
</ul>
<h2>O que fica como está</h2>
${unsettled.length ? `<ul>${unsettled.map((u) => `<li>${escape(u.slug)} · ${escape(u.where)}: ${escape(u.text.slice(0, 300))}</li>`).join('')}</ul>` : '<p>Nenhum título, linha de mana ou nota achatada ficou sem tratamento.</p>'}
<p>Marcadores <code>•</code> no meio da linha (só relatados, não convertidos): ${bullets.length}.</p>
<ul>${bullets.map((b) => `<li>${escape(b.where)}: <code>${escape(b.text.slice(0, 200))}</code></li>`).join('')}</ul>
<h2>Simulação de reimportação</h2>
<table><tr><th>Classe</th><th>Edições na tela</th><th>Já órfãs hoje</th><th>Órfãs criadas pela conversão</th><th>Notas que o importador escreveria diferente</th></tr>
${simulations.map((s) => `<tr><td>${s.slug}</td><td>${s.edits}</td><td>${s.before}</td><td>${s.created.length}</td><td>${s.noteMismatch}</td></tr>`).join('')}</table>
${sections}
</html>
`;
}

// ── Writing ──────────────────────────────────────────────

async function apply(plans: IClassPlan[], by: string) {
  // Imported here so that a dry run never loads anything that writes.
  const { default: CharacterClassModel } =
    await import('../db/classes/classes');
  const { saveClassKitEdit } =
    await import('../services/classKitEdits.service');
  const collection = CharacterClassModel.collection;

  const backup: Record<string, unknown> = {};
  for (const { stored } of plans) {
    backup[`classes/${stored.slug}`] = await collection.findOne({
      _id: stored._id,
    });
  }
  fs.mkdirSync(BACKUPS, { recursive: true });
  const file = path.join(
    BACKUPS,
    `convert-text-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  );
  fs.writeFileSync(file, EJSON.stringify(backup, { relaxed: false }, 2));
  console.log(`Cópia de segurança: ${file}`);

  for (const plan of plans) {
    const { slug } = plan.stored;
    if (plan.rules.value !== documentValue(plan.stored.kit, RULES)) {
      const current = await CharacterClassModel.findOne({
        slug,
      }).lean<IStored>();
      // Someone edited the rules since the preview was made.
      if (
        documentValue(current!.kit!, RULES) !==
        documentValue(plan.stored.kit, RULES)
      ) {
        throw new Error(`${slug}: as regras mudaram. Rode de novo.`);
      }
      await saveClassKitEdit(
        slug,
        { action: 'set', ...RULES, value: plan.rules.value },
        by
      );
      console.log(`${slug}: regras gravadas.`);
    }
    if (!plan.notes.length) continue;
    const current = (await CharacterClassModel.findOne({ slug })
      .select('+kitBase')
      .lean<IStored>())!;
    const set = noteUpdates(current, plan.notes);
    if (!set) throw new Error(`${slug}: as notas mudaram. Rode de novo.`);
    if (!Object.keys(set).length) continue;
    const { matchedCount } = await CharacterClassModel.updateOne(
      {
        _id: current._id,
        kitRev: current.kitRev ?? null,
        updatedAt: current.updatedAt ?? null,
      },
      { $set: { ...set, kitRev: (current.kitRev ?? 0) + 1 } },
      { runValidators: true }
    );
    if (!matchedCount) throw new Error(`${slug} mudou: rode de novo.`);
    console.log(`${slug}: ${Object.keys(set).length} texto(s) de nota.`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--apply');
  const by = args.find((a) => a.startsWith('--by='))?.slice(5);
  if (args.some((a) => a !== '--apply' && !a.startsWith('--by='))) {
    throw new Error('Uso: convertGameText.ts [--apply] [--by=<nome>]');
  }
  await mongoose.connect(getConnectionString(), {
    autoIndex: false,
    autoCreate: false,
  });
  const documents = (await mongoose.connection
    .db!.collection('classes')
    .find()
    .sort({ slug: 1 })
    .toArray()) as unknown as IStored[];

  const plans: IClassPlan[] = [];
  const report: IReport = {
    changes: [],
    unsettled: [],
    bullets: [],
    simulations: [],
  };
  const scan = (value: unknown, where: string) => {
    if (typeof value === 'string') {
      for (const line of value.split('\n')) {
        if (/\S.*•/.test(line)) report.bullets.push({ where, text: line });
      }
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        scan(child, `${where}.${key}`);
      }
    }
  };

  for (const stored of documents) {
    for (const [key, value] of Object.entries(stored)) {
      // Copies of the same texts that no screen shows.
      if (!['_id', 'kitBase', 'kitEdits'].includes(key)) {
        scan(value, `${stored.slug}.${key}`);
      }
    }
    const { kit } = stored;
    if (stored.edition !== 2 || kit?.status !== 'published') continue;
    const { plan, changes, unsettled } = planClass({ ...stored, kit });
    report.unsettled.push(...unsettled);
    if (!changes.length && !plan.notes.length) continue;
    plans.push(plan);
    report.changes.push(...changes);
    report.simulations.push(simulate(plan));
  }

  fs.writeFileSync(PREVIEW, preview(report));
  for (const kind of Object.keys(KINDS) as TKind[]) {
    console.log(
      `${KINDS[kind]}: ${report.changes.filter((c) => c.kind === kind).length}`
    );
  }
  const { removed, added } = totals(report.changes);
  console.log(`Palavras removidas (repetições): ${tally(removed)}`);
  console.log(`Palavras acrescentadas: ${tally(added)}`);
  console.log(
    `Remoções fora das tabelas de mana: ${totals(report.changes.filter((c) => c.kind !== 'mana')).removed.length}`
  );
  console.log(`Sem tratamento: ${report.unsettled.length}`);
  for (const u of report.unsettled) {
    console.log(`  ${u.slug} ${u.where}: ${u.text.slice(0, 120)}`);
  }
  console.log(`Linhas com • no meio: ${report.bullets.length}`);
  for (const b of report.bullets) console.log(`  ${b.where}`);
  console.log('Simulação', report.simulations);
  console.log(`Prévia: ${PREVIEW}`);

  if (!write) {
    console.log('Dry-run: nada gravado.');
    return;
  }
  if (report.simulations.some((s) => s.created.length)) {
    throw new Error('A conversão deixaria edições órfãs: nada gravado.');
  }
  await apply(plans, by || 'conversão de texto');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
