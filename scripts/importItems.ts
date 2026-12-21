import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import {
  SHOPS,
  importItems,
  loadItemSources,
  type IEntityReport,
  type IImportReport,
  type IShopResult,
} from '../services/itemImport.service';
import {
  columnsReportOf,
  formatColumnsPreview,
  planCategoryColumns,
} from '../lib/itemImportColumns';
import {
  excerpt,
  type IEffectsTopicResult,
  type IForumEffect,
  type IItemArmorClass,
  type IItemDamage,
  type IItemWarning,
  type IParsedItem,
  type ItemEffect,
} from '../services/itemTopic.service';

/**
 * Importa as lojas do Mercado e o tópico de efeitos (t280).
 *
 *   npx tsx ./scripts/importItems.ts                       # dry-run
 *   npx tsx ./scripts/importItems.ts --preview itens-preview.md
 *   npx tsx ./scripts/importItems.ts --fixtures            # páginas salvas
 *   npx tsx ./scripts/importItems.ts --only t17            # só uma loja (ao vivo)
 *   npx tsx ./scripts/importItems.ts --only t17 --from-fixture __tests__/fixtures/items/v2
 *   npx tsx ./scripts/importItems.ts --from-fixture <arquivo.html>   # uma loja só
 *   npx tsx ./scripts/importItems.ts --only t18 --include-paused  # loja pausada (hoje nenhuma)
 *   npx tsx ./scripts/importItems.ts --apply               # grava
 *
 * `--only` aceita vários ids separados por vírgula (`t17,t18`). Com ele a
 * importação só enxerga essas lojas: o resto do catálogo não é tocado nem vira
 * `offShop`. `--from-fixture` lê páginas salvas de uma pasta (ou de um arquivo
 * `<slug>.html`, que escolhe a loja); nunca com `--apply`.
 *
 * Sem `--apply` é só leitura (o banco é consultado para o antes/depois, mas
 * nada é gravado). Com `--apply` cria e atualiza categorias, efeitos e itens;
 * nunca apaga (o que sumiu do fórum vira `offShop`), não toca em item do app e
 * não sobrescreve campo em `curatedFields`.
 */

// ─── Formatação do preview ─────────────────────────────────────────────────

const cell = (text: string | null | undefined): string =>
  (text ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim() || '—';

function fmtDamage(d: IItemDamage | null): string {
  if (!d) return '—';
  const base = d.die ? `${d.count}d${d.die}` : String(d.fixed ?? '');
  const abilities = d.abilities.length
    ? ` + ${d.abilities.join(d.abilityMode === 'highest' ? '|' : '+')}${d.abilityMode === 'highest' ? ' (maior)' : ''}`
    : d.abilityMode
      ? ' + *'
      : '';
  const bonus = d.bonus ? ` + ${d.bonus}` : '';
  const type = d.type ? ` ${d.type}` : '';
  const crit = d.critMultiplier ? ` (crít. x${d.critMultiplier})` : '';
  return `${base}${abilities}${bonus}${type}${crit}`;
}

function fmtArmorClass(ac: IItemArmorClass | null): string {
  if (!ac) return '—';
  if (ac.base === null) return `+${ac.bonus}`;
  const dex = ac.addDex
    ? ` + Dex${ac.dexCap ? ` (máx ${ac.dexCap})` : ''}`
    : '';
  return `${ac.base}${dex}${ac.bonus ? ` + ${ac.bonus}` : ''}`;
}

function fmtEffect(
  effect: ItemEffect,
  byId: Map<string, IForumEffect>
): string {
  switch (effect.type) {
    case 'ref': {
      const found = effect.effectId ? byId.get(effect.effectId) : undefined;
      return found
        ? `**${effect.name}** \`${effect.forumKey}\` → ${excerpt(found.description, 80)}`
        : `**${effect.name}** \`${effect.forumKey}\` ⚠ sem correspondência no t280`;
    }
    case 'damage':
      return `dano ${effect.dice}${effect.element ? ` ${effect.element}` : ''}${effect.when ? ` (${effect.when})` : ''}`;
    case 'condition':
      return `${effect.mode === 'cure' ? 'cura' : 'aplica'} ${effect.condition}${effect.touch ? ' (toque)' : ''}`;
    case 'heal':
      return `${effect.alternative ? 'ou ' : ''}restaura ${effect.amount}${effect.resource === 'hp' ? ' HP' : ` slot nv ${effect.slotLevel}`}`;
    case 'modifier':
      return `${effect.value > 0 ? '+' : ''}${effect.value}${effect.unit === 'percent' ? '%' : ''} ${effect.target}`;
    case 'element':
      return `${effect.element} (${effect.mode === 'attack' ? 'ataque' : 'toque'})`;
    case 'custom':
      return `texto: "${effect.text}"`;
  }
}

const fmtTier = (item: IParsedItem): string =>
  item.tier
    ? item.tierRaw !== null
      ? `${item.tier} (${item.tierRaw})`
      : item.tier
    : '—';

function fmtExtra(item: IParsedItem): string {
  const pairs = Object.entries(item.extra).map(([k, v]) => `${k}: ${v}`);
  return pairs.join('; ');
}

function itemTable(
  items: IParsedItem[],
  byId: Map<string, IForumEffect>
): string[] {
  const header = [
    'Nome',
    'Slug',
    'Tipo',
    'Tier (raw)',
    'Preço',
    'Disp.',
    'Dano',
    'CA',
    'Alvo',
    'Duas mãos',
    'Extra',
    'Efeitos',
    'Texto do efeito',
    'Descrição / conteúdo',
  ];
  const rows = items.map((item) => {
    const effects = item.effects.map((e) => fmtEffect(e, byId)).join('; ');
    const notes = item.notes.length ? ` ⟶ nota: ${item.notes.join(' / ')}` : '';
    const body = item.contents
      ? `${item.contents.length} magias`
      : [item.description, item.contentsText].filter(Boolean).join(' — ');
    return [
      item.name,
      `\`${item.slug}\``,
      item.kind,
      fmtTier(item),
      item.price === null ? '—' : String(item.price),
      item.availability === null ? '—' : `${item.availability}%`,
      fmtDamage(item.damage),
      fmtArmorClass(item.armorClass),
      item.target ?? '—',
      item.twoHanded ? 'sim' : 'não',
      fmtExtra(item),
      effects + notes,
      item.effectText ? excerpt(item.effectText, 70) : '',
      body,
    ].map(cell);
  });
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ];
}

function grimoireSections(items: IParsedItem[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    if (!item.contents) continue;
    out.push(
      `#### ${item.name} — ${item.price ?? '?'} Gil (${item.contents.length} magias)`,
      '',
      '| Magia | Custo de mana | Círculo | Extra | Descrição |',
      '| --- | --- | --- | --- | --- |',
      ...item.contents.map(
        (s) =>
          `| ${cell(s.name)} | ${s.manaCost ?? '—'} | ${s.circle ?? 'null (manual)'} | ${cell(
            Object.entries(s.extra ?? {})
              .map(([k, v]) => `${k}: ${v}`)
              .join('; ')
          )} | ${cell(excerpt(s.description, 90))} |`
      ),
      ''
    );
  }
  return out;
}

function renderPreview(args: {
  shops: IShopResult[];
  events: IParsedItem[];
  effects: IEffectsTopicResult;
  warnings: IItemWarning[];
}): string {
  const { shops, events, effects, warnings } = args;
  const byId = new Map<string, IForumEffect>();
  for (const e of effects.effects) if (!byId.has(e.id)) byId.set(e.id, e);

  const out: string[] = [
    '# Itens — preview da Fase 0',
    '',
    '> Gerado por `scripts/importItems.ts`. **Nada foi gravado no banco.**',
    '',
    '## Resumo',
    '',
    '| Fonte | Categorias | Itens |',
    '| --- | --- | --- |',
    ...shops.map(
      (s) =>
        `| ${s.title} (${s.id}) | ${s.categories.length} | ${s.items.length} |`
    ),
    `| Efeitos (t280) | 5 seções | ${effects.effects.length} entradas, ${new Set(effects.effects.map((e) => e.key)).size} nomes únicos |`,
    `| Itens do app | — | ${events.length} |`,
    `| **Avisos** | | ${warnings.length} |`,
    '',
  ];

  for (const shop of shops) {
    out.push(`## ${shop.title} (${shop.id})`, '');
    for (const category of shop.categories) {
      const items = shop.items.filter(
        (i) => i.categorySlug === category.slug && i.category === category.name
      );
      out.push(
        `### ${category.name} — ${items.length} itens${category.ignored ? ' — IGNORADA por ora' : ''}`,
        ''
      );
      if (category.banner) out.push(`Banner: ${category.banner}`, '');
      if (category.description) {
        out.push(`> ${excerpt(category.description, 400)}`, '');
      }
      const facts = [
        `tipo: ${category.kind}`,
        `duas mãos (ocupa ambos os slots): ${category.twoHanded ? 'sim' : 'não'}`,
      ];
      if (category.properties.length) {
        facts.push(`propriedades: ${category.properties.join('; ')}`);
      }
      out.push(facts.join(' · '), '');
      if (category.notes.length) {
        out.push(
          ...category.notes.map((n) => `- nota: ${excerpt(n, 200)}`),
          ''
        );
      }
      out.push(...itemTable(items, byId), '');
      out.push(...grimoireSections(items));
    }
  }

  out.push('## Itens do app (candidatos)', '');
  for (const item of events) {
    out.push(
      `### ${item.name}`,
      '',
      `- origem: \`${item.source}\` · tipo: ${item.kind} · slug: \`${item.slug}\``,
      `- imagem: ${item.imageUrl} — ⚠ link do Discord, expira: marcado \`needs-image-reupload\` (não baixada)`,
      `- descrição: ${item.description?.replace(/\n+/g, ' ')}`,
      ''
    );
  }

  out.push(
    '## Propriedades (glossário do t280)',
    '',
    ...effects.properties.map(
      (p) => `- **${p.name}** — ${excerpt(p.description, 160)}`
    ),
    '',
    `Refinamento: máximo +${effects.refine.maxLevel ?? '?'}, +${effects.refine.bonusPerLevel ?? '?'} por nível, armas à distância +${effects.refine.rangedRangePerLevelM ?? '?'}m de alcance por nível.`,
    '',
    `## Efeitos (${effects.effects.length})`,
    '',
    '| Escopo | Seção | Nome | Chave | Mecânica estruturada | Observação | Texto |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...effects.effects.map((e) => {
      const flags = [
        e.duplicateInSection ? 'duplicado na seção' : '',
        e.subEntryOf ? `sub-item de ${e.subEntryOf}` : '',
      ]
        .filter(Boolean)
        .join('; ');
      return `| ${e.scope} | ${cell(e.section)} | ${cell(e.name)} | \`${e.key}\` | ${cell(
        e.mechanics.map((m) => fmtEffect(m, byId)).join('; ')
      )} | ${cell(flags)} | ${cell(excerpt(e.description, 140))} |`;
    }),
    ''
  );

  const byType = new Map<string, IItemWarning[]>();
  for (const w of warnings)
    byType.set(w.type, [...(byType.get(w.type) ?? []), w]);
  out.push(`## Avisos (${warnings.length})`, '');
  out.push('| Tipo | Quantidade |', '| --- | --- |');
  for (const [type, list] of byType) out.push(`| ${type} | ${list.length} |`);
  out.push('');
  for (const [type, list] of byType) {
    out.push(`### ${type} (${list.length})`, '');
    out.push(
      ...list.map((w) => `- ${w.topic ? `[${w.topic}] ` : ''}${w.message}`),
      ''
    );
  }

  return out.join('\n');
}

// ─── Execução ──────────────────────────────────────────────────────────────

function printReport(report: IEntityReport) {
  const r = report;
  console.log(`\n${r.label}`);
  console.log(
    `  antes:  ${r.before.total} registros (${r.before.offShop} fora da loja)`
  );
  console.log(
    `  criados ${r.created} · atualizados ${r.updated} · protegidos ${r.protected} (${r.blockedFields} campos travados) · fora da loja ${r.offShop} · voltaram ${r.restored} · inalterados ${r.unchanged} · app intocados ${r.appUntouched} · adotados ${r.adopted}`
  );
  console.log(
    `  depois: ${r.after.total} registros (${r.after.offShop} fora da loja)`
  );
  if (r.protectedList.length) {
    console.log(`  protegidos: ${r.protectedList.join(', ')}`);
  }
}

const argValue = (flag: string): string | undefined => {
  const at = process.argv.indexOf(flag);
  if (at === -1) return undefined;
  const value = process.argv[at + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} precisa de um valor.`);
  }
  return value;
};

/** Pasta de fixtures e lojas pedidas por `--from-fixture` / `--only`. */
function sourceOptions(): { fixturesDir?: string; shops?: string[] } {
  const only = argValue('--only')
    ?.split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const from = argValue('--from-fixture');
  if (!from) return { shops: only };
  const target = path.resolve(from);
  if (!fs.existsSync(target)) throw new Error(`Não existe: ${target}`);
  if (fs.statSync(target).isFile()) {
    const slug = path.basename(target, '.html');
    const shop = SHOPS.find((s) => s.slug === slug);
    if (!shop) {
      throw new Error(
        `"${slug}" não é uma loja conhecida (${SHOPS.map((s) => s.slug).join(', ')}).`
      );
    }
    return { fixturesDir: path.dirname(target), shops: [shop.id] };
  }
  // Pasta: sem `--only`, as lojas que têm página nela.
  const present = SHOPS.filter(
    (s) => !s.paused && fs.existsSync(path.join(target, `${s.slug}.html`))
  ).map((s) => s.id);
  const shops = only ?? present;
  if (shops.length === 0)
    throw new Error(`Nenhuma página de loja em ${target}.`);
  return { fixturesDir: target, shops };
}

function printColumns(report: IImportReport) {
  console.log('\nColunas inferidas por categoria (formato novo)');
  if (report.columns.length === 0)
    console.log('  (nenhuma categoria do formato novo)');
  for (const entry of report.columns) {
    console.log(formatColumnsPreview(entry).join('\n'));
  }
}

function printWarningsAndOffShop(
  report: IImportReport,
  warnings: IItemWarning[]
) {
  const byCategory = new Map<string, string[]>();
  for (const w of warnings) {
    if (!w.category) continue;
    byCategory.set(w.category, [
      ...(byCategory.get(w.category) ?? []),
      w.message,
    ]);
  }
  console.log('\nAvisos por categoria');
  if (byCategory.size === 0) console.log('  (nenhum)');
  for (const [category, list] of byCategory) {
    console.log(`  ${category} (${list.length})`);
    for (const m of list) console.log(`    - ${m}`);
  }
  for (const [label, entity] of [
    ['Categorias', report.categories],
    ['Itens', report.items],
  ] as const) {
    const off = entity.details.filter((d) => d.status === 'offShop');
    console.log(
      `\n${label} que iriam para fora da loja (offShop): ${off.length}`
    );
    const groups = new Map<string, string[]>();
    for (const d of off) {
      groups.set(d.group, [...(groups.get(d.group) ?? []), d.name]);
    }
    for (const [group, names] of groups) {
      console.log(
        `  ${group || '—'} (${names.length}): ${names.slice(0, 8).join(', ')}${names.length > 8 ? ', …' : ''}`
      );
    }
  }
}

function printGuards(report: IImportReport) {
  if (report.blockedShops.length) {
    console.log('\nLOJAS BLOQUEADAS (não aplicadas)');
    for (const b of report.blockedShops) {
      console.log(
        `  ${b.title} (${b.id}): ${b.reason} — leu ${b.loaded}, tinha ${b.had}`
      );
    }
  } else console.log('\nLojas bloqueadas: nenhuma.');
  if (report.cellWarnings.length) {
    console.log(
      `\nCélulas recusadas pelas colunas (${report.cellWarnings.length})`
    );
    for (const w of report.cellWarnings.slice(0, 20)) console.log(`  ${w}`);
  }
  console.log(
    `\nImpacto nas fichas: ${report.sheetImpact.length} itens existentes mudam o que as fichas leem`
  );
  for (const i of report.sheetImpact.slice(0, 30)) {
    console.log(`  ${i.group} › ${i.name}: ${i.fields.join(', ')}`);
  }
  if (report.sheetImpact.length > 30) {
    console.log(`  … e mais ${report.sheetImpact.length - 30}`);
  }
}

async function main() {
  const fromFixture = process.argv.includes('--from-fixture');
  const offline = process.argv.includes('--fixtures') || fromFixture;
  const apply = process.argv.includes('--apply');
  const previewIndex = process.argv.indexOf('--preview');
  const previewFile =
    previewIndex !== -1 ? process.argv[previewIndex + 1] : undefined;
  if (previewIndex !== -1 && !previewFile) {
    throw new Error('--preview precisa do caminho do arquivo .md.');
  }
  if (apply && offline) {
    throw new Error(
      '--apply não roda com --fixtures nem --from-fixture: grava só do fórum ao vivo.'
    );
  }

  const sources = await loadItemSources({
    offline,
    ...sourceOptions(),
    allowPaused: process.argv.includes('--include-paused'),
  });
  const { shops, effects, warnings } = sources;

  for (const shop of shops) {
    console.log(`${shop.title} (${shop.id}): ${shop.items.length} itens`);
    for (const c of shop.categories) {
      console.log(
        `  ${c.name}: ${c.itemCount}${c.ignored ? ' (ignorada)' : ''}`
      );
    }
  }
  console.log(
    `Efeitos t280: ${effects.effects.length} entradas, ${new Set(effects.effects.map((e) => e.key)).size} chaves únicas, ${effects.properties.length} propriedades`
  );
  const byType = new Map<string, number>();
  for (const w of warnings) byType.set(w.type, (byType.get(w.type) ?? 0) + 1);
  console.log(`\nAvisos: ${warnings.length}`);
  for (const [type, n] of byType) console.log(`  ${type}: ${n}`);

  if (previewFile) {
    const target = path.resolve(previewFile);
    fs.writeFileSync(
      target,
      renderPreview({
        shops,
        events: sources.events.items,
        effects,
        warnings,
      })
    );
    console.log(`\nPreview escrito em ${target}`);
  }

  let report: IImportReport;
  if (offline && !process.env.MONGODB_HOST) {
    // Sem banco: só o plano das colunas.
    const plans = planCategoryColumns(sources.categories, sources.items);
    console.log('\nColunas inferidas por categoria (formato novo)');
    for (const plan of plans.values()) {
      console.log(
        formatColumnsPreview(
          columnsReportOf(plan),
          'colunas inferidas (banco não consultado)'
        ).join('\n')
      );
    }
    console.log('\nNada gravado (sem banco configurado).');
    return;
  }
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  try {
    report = await importItems(sources, { apply });
  } finally {
    await disconnectDB();
  }

  console.log(
    `\n${apply ? 'APLICADO' : 'DRY-RUN (nada gravado)'} — antes e depois`
  );
  printReport(report.categories);
  printReport(report.effects);
  printReport(report.items);
  printColumns(report);
  printWarningsAndOffShop(report, warnings);
  printGuards(report);
  if (report.droppedEffects.length) {
    console.log(
      `\nEfeitos com chave repetida, só o primeiro vale (${report.droppedEffects.length}): ${report.droppedEffects.join('; ')}`
    );
  }
  console.log(`\n${report.changed ? 'Houve alterações.' : '0 alterações.'}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
