/**
 * Curadoria mínima dos dados da classe Dançarino (fatia 5).
 *
 *   npx tsx scripts/curateDancarino.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateDancarino.ts --apply    # grava na coleção `classes`
 *
 * 1. Nível 19: "Habildiade de arquétipo ou talento" (com erro de digitação)
 *    estava na coluna de atributos. Vira a concessão com duas opções, a forma
 *    que `archetypeBranchOf` reconhece, e a coluna é limpa.
 * 2. Nível 16: "Dança da píton esmagadora + evasão aprimorada + Dança do Tigre
 *    Saltador" também estava na coluna de atributos, mas as três já existem
 *    como características de nível 16. Viram três concessões (uma por
 *    característica, com o nome canônico) e a coluna é limpa.
 *
 * NÃO faz: danças duplicadas / nomes errados (Danças Místicas) — rodada futura.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassLevel } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { archetypeBranchesOf } from '../services/talentSlots';

const APPLY = process.argv.includes('--apply');
const changes: string[] = [];
const note = (s: string) => changes.push(s);

const L19_TYPO = 'Habildiade de arquétipo ou talento';
const L16_CELL =
  'Dança da píton esmagadora + evasão aprimorada + Dança do Tigre Saltador';

const show = (l: IClassLevel) =>
  JSON.stringify({
    features: l.features,
    abilityScoreIncrease: l.abilityScoreIncrease,
    grants: l.grants,
  });

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'dancarino' });
  if (!doc) throw new Error('Classe "dancarino" não existe.');
  const k = doc as unknown as ICharacterClass;
  const levels = k.levels ?? [];
  const row = (n: number) => levels.find((l) => l.level === n);

  // ---- nível 19 ----------------------------------------------------------
  const r19 = row(19);
  if (!r19) note('AVISO: linha do nível 19 não encontrada.');
  else if ((r19.abilityScoreIncrease ?? '').trim() === L19_TYPO) {
    note(`ANTES nv 19: ${show(r19)}`);
    r19.grants = [
      { options: [{ name: 'Habilidade de Arquétipo' }, { name: 'Talento' }] },
    ];
    r19.features = ['Habilidade de Arquétipo', 'Talento'];
    r19.abilityScoreIncrease = undefined;
    note(`DEPOIS nv 19: ${show(r19)}`);
  } else {
    note('Nível 19: já corrigido (ou o texto mudou; nada feito).');
  }

  // ---- nível 16 ----------------------------------------------------------
  const r16 = row(16);
  if (!r16) note('AVISO: linha do nível 16 não encontrada.');
  else if ((r16.abilityScoreIncrease ?? '').trim() === L16_CELL) {
    const names = (k.features ?? [])
      .filter((f) => f.level === 16)
      .map((f) => f.name);
    const wanted = L16_CELL.split('+').map((s) => featureKey(s.trim()));
    const resolved = wanted.map((w) => names.find((n) => featureKey(n) === w));
    if (resolved.some((n) => !n)) {
      note(
        `PENDÊNCIA nv 16: nem todas as características existem (${names.join(', ')}); não mexido.`
      );
    } else {
      note(`ANTES nv 16: ${show(r16)}`);
      const ok = resolved as string[];
      r16.grants = ok.map((name) => ({ options: [{ name }] }));
      r16.features = ok;
      r16.abilityScoreIncrease = undefined;
      note(`DEPOIS nv 16: ${show(r16)}`);
    }
  } else {
    note('Nível 16: já corrigido (ou o texto mudou; nada feito).');
  }

  // ---- pendências observadas (só informa) ------------------------------------
  const r17 = row(17);
  if (
    r17?.abilityScoreIncrease &&
    !/talentos?\s*$/i.test(r17.abilityScoreIncrease)
  ) {
    note(
      `PENDÊNCIA nv 17: coluna de atributos termina truncada: "${r17.abilityScoreIncrease}" ("Talent"); fora do escopo.`
    );
  }

  // ---- conferência ---------------------------------------------------------
  const keys = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  const cells: string[] = [];
  for (const lvl of levels) {
    for (const g of lvl.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/^talentos?$/.test(key) || /arquetipo/.test(key)) continue;
        if (!keys.has(key)) cells.push(`nv ${lvl.level}: ${o.name}`);
      }
    }
  }
  note(
    cells.length
      ? `Células sem característica (exatas): ${cells.join('; ')}.`
      : 'Conferência: toda célula da tabela resolve para uma característica.'
  );
  const leftovers = levels
    .filter(
      (l) => l.abilityScoreIncrease && !/atributo/i.test(l.abilityScoreIncrease)
    )
    .map((l) => `nv ${l.level}: "${l.abilityScoreIncrease}"`);
  if (leftovers.length) {
    note(`Colunas de atributos com texto estranho: ${leftovers.join('; ')}.`);
  }
  note(
    `archetypeBranchesOf (estado simulado): ${JSON.stringify(archetypeBranchesOf(levels))}`
  );

  console.log('== dancarino ==');
  for (const c of changes) console.log(`  ${c}`);

  if (APPLY) {
    doc.markModified('levels');
    await doc.save();
    console.log('\n✅ Gravado em `classes`.');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
