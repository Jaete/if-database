/**
 * Tira o pré-requisito que o parser deixou no começo da descrição de um item de
 * lista da classe (poderes de fúria, danças místicas, técnicas blitz…) e o põe
 * em `requirement`, onde a trava da subida o lê. Também limpa o prefixo de árvore
 * do fórum no nome ("└– Precisão Letal" → "Precisão Letal").
 *
 *   npx tsx scripts/splitCatalogRequirements.ts                    # dry-run
 *   npx tsx scripts/splitCatalogRequirements.ts --class=berserker  # uma classe
 *   npx tsx scripts/splitCatalogRequirements.ts --apply
 *
 * Formatos lidos (lib/requirementHeader.ts): "Pré-requisito(s): X" no começo,
 * "– Requisito: X – texto" (técnicas blitz) e "— X — texto" (fúria do monge).
 * Idempotente: depois de gravado o cabeçalho não está mais na descrição.
 * Itens com o requisito no FIM do texto (atirador) não são tratados e saem em
 * "fora do padrão".
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import {
  splitCatalogItem,
  type ICatalogSplitChange,
} from '../lib/requirementHeader';

const APPLY = process.argv.includes('--apply');
const ONLY = process.argv
  .find((a) => a.startsWith('--class='))
  ?.slice('--class='.length);

interface IRow extends ICatalogSplitChange {
  list: string;
}

async function main() {
  await connectDB();
  const classes = await ClassModel.find(ONLY ? { slug: ONLY } : {});
  if (ONLY && classes.length === 0)
    throw new Error(`Classe "${ONLY}" não existe.`);

  const rows: IRow[] = [];
  const skipped: string[] = [];
  const leftovers: string[] = [];

  for (const doc of classes) {
    const k = doc as unknown as ICharacterClass;
    let touched = false;
    for (const catalog of k.catalogs ?? []) {
      const list = `${k.slug}/${catalog.slug ?? catalog.name}`;
      const names = (catalog.items ?? []).map((i) => i.name);
      for (const item of catalog.items ?? []) {
        const r = splitCatalogItem(item, names);
        if (r.skipped) skipped.push(`${list}: ${r.skipped}`);
        if (r.leftover) leftovers.push(`${list}: ${r.leftover}`);
        if (!r.change) continue;
        rows.push({ ...r.change, list });
        touched = true;
        item.name = r.item.name;
        if (r.item.requirement) item.requirement = r.item.requirement;
        if (r.change.headerRemoved) item.description = r.item.description;
      }
    }
    if (touched && APPLY) {
      doc.markModified('catalogs');
      await doc.save();
    }
  }

  if (rows.length === 0) {
    console.log('Nada a mudar nos itens das listas.');
  } else {
    let current = '';
    for (const r of rows) {
      if (r.list !== current) {
        current = r.list;
        console.log(`\n== ${current} ==`);
      }
      console.log(`  "${r.before}"`);
      const parts: string[] = [];
      if (r.cleanedName) parts.push(`nome: "${r.name}"`);
      if (r.headerRemoved)
        parts.push(
          r.requirement
            ? `requirement: "${r.requirement}"`
            : 'travessão = sem requisito'
        );
      if (r.headerRemoved) parts.push('cabeçalho removido');
      console.log(`    → ${parts.join(' | ')}`);
    }
    console.log('\nTotais por lista (nome limpo / requisito / travessão):');
    const lists = [...new Set(rows.map((r) => r.list))];
    for (const l of lists) {
      const rs = rows.filter((r) => r.list === l);
      console.log(
        `  ${l}: ${rs.length} item(ns) — ${rs.filter((r) => r.cleanedName).length} nome(s) limpo(s), ${rs.filter((r) => r.requirement).length} requisito(s), ${rs.filter((r) => r.headerRemoved && !r.requirement).length} travessão(ões)`
      );
    }
  }
  for (const s of skipped) console.log(`  (pulado) ${s}`);
  if (leftovers.length > 0) {
    console.log('\nFora do padrão (não tratado):');
    for (const l of leftovers) console.log(`  ${l}`);
  }

  console.log(
    APPLY && rows.length > 0
      ? '\n✅ Gravado em `classes`.'
      : '\n(dry-run: nada foi gravado. Rode com --apply para gravar.)'
  );
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
