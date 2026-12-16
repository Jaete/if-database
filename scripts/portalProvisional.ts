import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import Portal from '../db/portal/portals';
import PortalRevision from '../db/portalRevisions/portalRevisions';
import { upgradePortalContent } from '../lib/portalMigrate';
import { validatePortalContent } from '../lib/portalValidate';
import type { IPortalContent } from '../db/portal/portal';
import { PORTAL_KEY, saveDraft } from '../services/portal.service';

/**
 * Monta o portal provisório enxuto (mesa, online + mapa, destaques do mundo)
 * e grava SÓ NO RASCUNHO de 'main'. Nunca publica. Os blocos `mapa` e `mundo`
 * vêm da revisão 50 do histórico. Dry-run por padrão; idempotente.
 *
 *   npm run portal:provisional
 *   npm run portal:provisional -- --apply
 */
const SOURCE_REV = 50;
const ACTOR = { username: 'jaete' };
const EVENT_HREF = '/t405-evento-de-narracao-seu-passado-te-condena';
const PAIR_ROW_ID = 'linha-online-mapa';

type Json = Record<string, unknown>;
type Row = { id: string; kind: string; blocks: Json[] };

const rowsOf = (c: IPortalContent) => c.rows as unknown as Row[];

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val: unknown) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(
          Object.entries(val).sort(([a], [b]) => a.localeCompare(b))
        )
      : val
  );

function diff(a: unknown, b: unknown, path: string, out: string[]) {
  if (stable(a) === stable(b)) return;
  const isObj = (v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v);
  if (isObj(a) && isObj(b)) {
    const x = a as Json;
    const y = b as Json;
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      diff(x[k], y[k], path ? `${path}.${k}` : k, out);
    }
    return;
  }
  const show = (v: unknown) => {
    const s = v === undefined ? '(ausente)' : JSON.stringify(v);
    return s.length > 90 ? `${s.slice(0, 90)}…` : s;
  };
  out.push(`  ${path}: ${show(a)} -> ${show(b)}`);
}

const describe = (c: IPortalContent) =>
  rowsOf(c).map(
    (r) =>
      `  ${r.id} [${r.kind}] ${r.blocks.map((b) => `${b.id}(${b.type})`).join(' + ')}`
  );

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();
  const doc = await Portal.findOne({ key: PORTAL_KEY }).lean<{
    rev: number;
    draft: unknown;
  } | null>();
  if (!doc) throw new Error(`Documento '${PORTAL_KEY}' não existe.`);
  const source = await PortalRevision.findOne({
    portalKey: PORTAL_KEY,
    rev: SOURCE_REV,
  }).lean<{ content: unknown } | null>();
  if (!source) throw new Error(`Revisão ${SOURCE_REV} não encontrada.`);

  const current = upgradePortalContent(doc.draft) as IPortalContent;
  const old = upgradePortalContent(source.content) as IPortalContent;
  const oldBlock = (id: string) => {
    const found = rowsOf(old)
      .flatMap((r) => r.blocks)
      .find((b) => b.id === id);
    if (!found)
      throw new Error(`Bloco '${id}' não existe na revisão ${SOURCE_REV}.`);
    return structuredClone(found);
  };
  const currentRows = structuredClone(rowsOf(current));
  const rowWith = (blockId: string) => {
    const row = currentRows.find((r) => r.blocks.some((b) => b.id === blockId));
    if (!row) throw new Error(`Bloco '${blockId}' não existe no rascunho.`);
    return row;
  };

  // Row 1: the spotlight, with the event poster linking to the topic.
  const mesaRow = rowWith('mesa');
  const items = (mesaRow.blocks[0].items ?? []) as Json[];
  const poster = items.find((i) => i.alt === 'Evento: Seu passado te condena');
  if (!poster) throw new Error('Cartaz do evento não encontrado na mesa.');
  poster.href = EVENT_HREF;

  // Row 2: online (as is) + map.
  const onlineBlock = rowWith('online').blocks[0];
  const mapa = oldBlock('mapa');
  Object.assign(mapa, {
    eyebrow: 'CONTINENTE SALAZAR',
    title: 'Entre pelo fórum',
    items: [
      'Narrações: as aventuras em andamento',
      "Filler's: cenas curtas entre as aventuras",
      'População: os NPCs e moradores do continente',
      'Eventos fixos: narrações abertas a todos',
      'Bestiário e Panteão: o que já se sabe do mundo',
    ],
    action: { label: 'Abrir o fórum', href: '/forum' },
  });
  const pairRow: Row = {
    id: PAIR_ROW_ID,
    kind: 'pair',
    blocks: [onlineBlock, mapa],
  };

  // Row 3: world highlights, first title accented.
  const mundoRow = structuredClone(
    rowsOf(old).find((r) => r.blocks.some((b) => b.id === 'mundo'))
  ) as Row;
  const mundo = mundoRow.blocks[0];
  const regions = mundo.items as Json[];
  regions[0].title = "Império Sy'Kar";

  const next = {
    ...current,
    hero: {
      ...current.hero,
      lines: [
        'Um novo mundo, infinitas histórias.',
        'O sistema está sendo refeito; as narrações continuam no fórum.',
      ],
    },
    rows: [mesaRow, pairRow, mundoRow],
  };

  const check = validatePortalContent(next);
  if (!check.ok) {
    console.error('Conteúdo novo inválido, nada foi gravado:');
    for (const e of check.errors) console.error(`  ${e.path}: ${e.message}`);
    process.exitCode = 1;
    return;
  }
  const currentValid = validatePortalContent(current);
  const same =
    currentValid.ok && stable(currentValid.content) === stable(check.content);

  console.log(
    apply ? 'Modo: GRAVANDO RASCUNHO\n' : 'Modo: simulação (use --apply)\n'
  );
  console.log(`Rascunho atual: rev ${doc.rev}`);
  console.log('Linhas antes:');
  describe(current).forEach((l) => console.log(l));
  console.log('Linhas depois:');
  describe(check.content).forEach((l) => console.log(l));
  const changes: string[] = [];
  diff(current.hero, check.content.hero, 'hero', changes);
  const before = new Map(
    rowsOf(current)
      .flatMap((r) => r.blocks)
      .map((b) => [b.id, b])
  );
  const after = new Map(
    rowsOf(check.content)
      .flatMap((r) => r.blocks)
      .map((b) => [b.id, b])
  );
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    if (!after.has(id)) changes.push(`  bloco '${id}': REMOVIDO`);
    else if (!before.has(id)) changes.push(`  bloco '${id}': ADICIONADO`);
    else diff(before.get(id), after.get(id), `bloco '${id}'`, changes);
  }
  console.log('Mudanças:');
  changes.forEach((c) => console.log(c));

  if (same) {
    console.log('\nNada a fazer: o rascunho já é igual ao resultado.');
    return;
  }
  if (!apply) return;

  // Draft only: saveDraft never touches `published`/`publishedRev`.
  const state = await saveDraft(PORTAL_KEY, check.content, doc.rev, ACTOR);
  console.log(`\nRascunho gravado (rev ${state.rev}). Nada foi publicado.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
