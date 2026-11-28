/**
 * Curadoria do Bardo, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateBardo.ts            # dry-run (padrão)
 *   npx tsx scripts/curateBardo.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: nível 2 "Talento de canção" →
 *    "Talentos de Canção" (o nome da característica que traz o cronograma).
 * 2. "Performance Versátil" (nível 2): "pode escolher um tipo de habilidade de
 *    Atuação" → `choice` com os 9 tipos da tabela da própria característica.
 * 3. "Performances Versáteis Avançadas": "No 6º nível, e a cada quatro níveis
 *    de bardo depois disso" → cronograma gravado (6, 10, 14, 18). A opção
 *    "Talento de Bardo" diz "ganha um talento de bardo": a vaga passa a aceitar
 *    um talento da classe (`orTalent: 'class'`), que não gasta vaga de talento.
 * 4. Concessões de talento (coleção `talentgrants`): "Talento de Bardo" (a
 *    escolha da vaga, tratada acima) e "Performance Marcial" (Foco em Arma só se
 *    o bardo já for proficiente com a arma escolhida) ficam curadas e vazias.
 *    Quem cria o resto é `applyTalentGrants.ts --class=bardo`.
 *
 * NÃO faz (dúbio ou sem suporte, ver relatório): célula "Truque Mágico
 * adicional" (nível 14, sem texto em lugar nenhum); Versatilidade Expandida,
 * Performance Marcial (arma) e Obra-Prima (sem lista); calendário dos talentos
 * de canção (texto: 2º e a cada dois níveis; tabela: só o 2º).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type ICharacterClass from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { describeSchedule, pickLevelsOf } from '../lib/catalogPicks';

const APPLY = process.argv.includes('--apply');
const UPDATED_BY = 'curateBardo';
const out: string[] = [];
const note = (s: string) => out.push(s);

export const CELL_RENAMES: Record<number, Record<string, string>> = {
  2: { 'Talento de canção': 'Talentos de Canção' },
};

const ADVANCED_SLUG = 'performances-versateis-avancadas';
export const ADVANCED_LEVELS = [6, 10, 14, 18];

/** Concessões que o leitor entende errado: o texto é escolha/condicional. */
const EMPTY_GRANTS: { ref: string; name: string }[] = [
  {
    ref: 'cat:bardo/performances-versateis-avancadas:talento-de-bardo',
    name: 'Performances Versáteis Avançadas / Talento de Bardo',
  },
  {
    ref: 'cat:bardo/performances-versateis-avancadas:performance-marcial',
    name: 'Performances Versáteis Avançadas / Performance Marcial',
  },
];

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'bardo' });
  if (!doc) throw new Error('Classe "bardo" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];

  // 1. células ---------------------------------------------------------
  for (const row of k.levels ?? []) {
    const map = CELL_RENAMES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`1. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // 2. Performance Versátil -------------------------------------------
  const versatil = k.features.find(
    (f) => featureKey(f.name) === featureKey('Performance Versátil')
  );
  if (!versatil)
    throw new Error('Característica "Performance Versátil" não existe.');
  const types = (versatil.tables?.[0]?.rows ?? []).map((r) => r[0]);
  if (types.length !== 9) {
    throw new Error(`Esperava 9 tipos de Atuação, achei ${types.length}.`);
  }
  const wanted = { label: 'Habilidade de Atuação', options: types };
  if (JSON.stringify(versatil.choice) === JSON.stringify(wanted)) {
    note('2. Performance Versátil: escolha já gravada.');
  } else {
    versatil.choice = wanted;
    note(`2. Performance Versátil: escolha de ${types.join(', ')}.`);
  }

  // 3. Performances Versáteis Avançadas -------------------------------
  const adv = k.catalogs.find((c) => c.slug === ADVANCED_SLUG);
  if (!adv) throw new Error(`Lista "${ADVANCED_SLUG}" não existe.`);
  const before = JSON.stringify([adv.pickable, adv.pickLevels, adv.orTalent]);
  adv.pickable = true;
  adv.pickLevels = ADVANCED_LEVELS;
  adv.orTalent = 'class';
  note(
    JSON.stringify([adv.pickable, adv.pickLevels, adv.orTalent]) === before
      ? '3. Performances Versáteis Avançadas: já configurada.'
      : `3. Performances Versáteis Avançadas: pickable, níveis ${ADVANCED_LEVELS.join(', ')}, orTalent=class.`
  );

  // 4. concessões ------------------------------------------------------
  const grantWrites: (() => Promise<void>)[] = [];
  for (const spec of EMPTY_GRANTS) {
    const g = await TalentGrantModel.findOne({ ref: spec.ref });
    if (g && g.curated && g.grants.length === 0) {
      note(`4. ${spec.ref}: já curado e vazio.`);
      continue;
    }
    note(`4. ${spec.ref}: ${g ? 'passa a' : 'criado'} curado e vazio.`);
    grantWrites.push(async () => {
      if (g) {
        g.grants = [];
        g.curated = true;
        g.updatedBy = UPDATED_BY;
        g.markModified('grants');
        await g.save();
      } else {
        await TalentGrantModel.create({
          ref: spec.ref,
          classSlug: 'bardo',
          sourceKind: 'cat',
          sourceName: spec.name,
          grants: [],
          curated: true,
          reviewed: false,
          updatedBy: UPDATED_BY,
        });
      }
    });
  }

  // conferências -------------------------------------------------------
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/talent/.test(key) || /^\+\d/.test(o.name.trim())) continue;
        if (/arquetipo/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: ${orphans.length} célula(s) sem característica: ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );
  note(
    `Conferência: "${adv.name}" — cronograma [${describeSchedule(adv)}] (${pickLevelsOf(adv).length} escolhas).`
  );

  console.log(`== bardo ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of ['features', 'levels', 'catalogs']) doc.markModified(p);
    await doc.save();
    for (const w of grantWrites) await w();
    console.log('\nGravado em `classes` (bardo) e `talentgrants`.');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

if (process.argv[1]?.endsWith('curateBardo.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
