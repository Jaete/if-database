/**
 * Curadoria dos dados da classe Berserker, para a ficha abrir os passos certos.
 *
 *   npx tsx scripts/curateBerserker.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateBerserker.ts --apply    # grava na coleção `classes`
 *
 * O texto do tópico bate com o banco linha por linha; o que estava errado era
 * a ORGANIZAÇÃO dele:
 *
 * 1. A importação deixou o cabeçalho do grupo seguinte ("Nível 6:") colado no
 *    fim da descrição anterior — 25 vezes, na classe e nos arquétipos. O
 *    jogador via "Nível 6:" solto no fim do texto, e o nível que o cabeçalho
 *    declarava (o das habilidades de arquétipo) foi jogado fora.
 * 2. As habilidades dos três arquétipos ficaram sem `level`, e a ficha cai na
 *    primeira frase do texto para adivinhar. Adivinha errado em três casos:
 *    Berserk e suas seis subhabilidades (sem nível no texto: abririam já no 3,
 *    quando o grupo é do 5) e Contra-Golpe ("No 8º nível" no texto, grupo do
 *    18). Aqui o nível sai do grupo em que o tópico as põe.
 * 3. Contra-Golpe diz "No 8º nível" por erro do autor; o grupo, a tabela do
 *    arquétipo e a ordem dizem 18. O texto é corrigido.
 * 4. Regra do usuário: onde texto e tabela divergem, vale a TABELA. Tenacidade
 *    Implacável diz "No 19º nível", mas o grupo do tópico é o 18 e a tabela
 *    da classe só abre vaga de arquétipo nos níveis 3, 18 e 20 (no 19 só há
 *    Imparável). Fica no 18 e o texto é corrigido. Sede de Sangue diz "No 8º
 *    nível", e a tabela a põe no 9: o texto é corrigido. (O usuário chegou a
 *    escolher 19 para a Tenacidade antes de dar esta regra; a regra é a
 *    decisão mais recente e mais geral.)
 * 5. "Golpe Poderoso" existe duas vezes nos poderes de fúria. A que custa 3
 *    rodadas e confirma o crítico (Berserker 12) vira "Golpe Decisivo" — nome
 *    escolhido pelo usuário. A de +1 de dano fica com o nome, porque é dela
 *    que dependem Golpe Aleijante e Golpe Retumbante.
 * 6. A tabela do berserker foi copiada da dos guerreiros: cita "Unidade com a
 *    Arma", "Mira Crítica" e "Golpe Imparável" no nível 17, e nenhuma existia
 *    como característica. Os textos dos guerreiros foram adaptados (sem
 *    "grupo de armas escolhido"), com duas decisões do usuário: Unidade com a
 *    Arma NÃO dá "mágica e adamante", e Mira Crítica acumula. TEXTO PROPOSTO,
 *    sem fonte no tópico do berserker: o Nocturne deve confirmar.
 * 7. "Berseker" (sem o segundo "r") no dado de vida e nos PV por nível.
 *
 * NÃO faz: extrair o "Pré-requisito:" dos poderes de fúria. Item de lista da
 * classe não tem campo de pré-requisito nem trava na ficha (só talento tem), e
 * criar isso é recurso novo, não curadoria. O pré-requisito segue legível no
 * texto de cada poder.
 *
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeature } from '../db/classes/class.d';
import { archetypePickOf, featureKey } from '../db/l10n/classes';

const APPLY = process.argv.includes('--apply');

const changes: string[] = [];
const note = (s: string) => changes.push(s);

/** "\n\nNível 6:" no fim do texto: o cabeçalho do grupo seguinte. */
const GLUED_HEADER = /\s*\n\s*N[ií]vel\s+(\d+)\s*:?\s*$/;

/* ------------------------------------------------------------------ *
 * 2 e 4. Nível das habilidades de arquétipo, pelo grupo do tópico
 * ------------------------------------------------------------------ */

const ARCH_LEVELS: Record<string, Record<string, number>> = {
  'guerreiro-frenetico': {
    Frenesi: 3,
    Berserk: 5,
    'Explosão de Velocidade': 5,
    Fúria: 5,
    Rancor: 5,
    'Ira Justa': 5,
    'Apreensão de Yokai': 5,
    'Investida Selvagem': 5,
    Ferocidade: 10,
    'Passo Constante': 10,
    'Frenesi Imortal': 15,
    'Grande Frenesi': 15,
    Incansável: 18,
    'Tenacidade Implacável': 18, // o grupo e a tabela dizem 18; o texto diz 19
    'Frenesi Poderoso': 20,
  },
  'furia-aterradora': {
    'Físico Intimidante': 3,
    'Predar o Medo': 3,
    'Ataque Intimidante': 3,
    'Alimentar-se do Medo': 5,
    'Olhar Amedrontador': 5,
    'Intimidação em Mente Vazia': 5,
    'Olhar Severos': 10,
    'Poderes de Fúria': 10,
    'Escárnio Provocador': 10,
    'Rugido Aterrorizante': 10,
    'Desmoralização em Massa': 10,
    'Aparência do Desespero': 10,
    'Bêbado Furioso': 10,
    'Aura de Medo': 10,
    'Mestre da Intimidação': 15,
    'Abalar a Confiança': 15,
    'Golpe Intimidante': 15,
    'Crítico Aterrorizante': 18,
    'Persuasor Poderoso': 18,
    'Viver do Medo': 18,
    'Olhos do Terror': 20,
    'Sombra do Pavor': 20,
  },
  saqueador: {
    'Ataque Poderoso': 3,
    'Golpe Descendente': 5,
    Ponteiro: 5,
    'Golpe Estilhaçante': 10,
    'Ataque Poderoso Aprimorado': 10,
    'Treinamento em Armas': 15,
    'Contra-Golpe': 18,
    'Golpe Devastador': 20,
  },
};

/* ------------------------------------------------------------------ *
 * 3. Texto de Contra-Golpe
 * ------------------------------------------------------------------ */

const COUNTER_STRIKE_FIX: [RegExp, string] = [/^No 8º nível/, 'No 18º nível'];

/** Regra "a tabela vence": o texto cede ao nível que a tabela dá. */
const TABLE_WINS: {
  where: 'classe' | string; // 'classe' ou o slug do arquétipo
  name: string;
  from: RegExp;
  to: string;
}[] = [
  {
    where: 'classe',
    name: 'Sede de Sangue',
    from: /^No 8º nível/,
    to: 'No 9º nível',
  },
  {
    where: 'guerreiro-frenetico',
    name: 'Tenacidade Implacável',
    from: /^No 19º nível/,
    to: 'No 18º nível',
  },
];

/* ------------------------------------------------------------------ *
 * 5. Golpe Poderoso duplicado
 * ------------------------------------------------------------------ */

const DUP_NAME = 'Golpe Poderoso';
const DUP_NEW_NAME = 'Golpe Decisivo';
/** O que distingue a versão do crítico automático da de +1 de dano. */
const DUP_MARKER = /3 rodadas de f[úu]ria/i;

/* ------------------------------------------------------------------ *
 * 6. As três características do nível 17
 * ------------------------------------------------------------------ */

const LEVEL_17: IClassFeature[] = [
  {
    name: 'Unidade com a Arma',
    level: 17,
    description:
      'As armas do berserker tornam-se quase uma extensão de seu corpo. Uma ' +
      'arma que ele esteja empunhando não pode ser desarmada nem destruída ' +
      'por manobras de combate, e sacar uma arma é uma ação livre para ele. ' +
      'Um berserker indefeso não recebe os benefícios dessa habilidade.',
    tables: [],
  },
  {
    name: 'Mira Crítica',
    level: 17,
    description:
      'A margem de ameaça de crítico de todas as armas corpo a corpo ' +
      'empunhadas pelo berserker é aumentada em 1. No 19º nível, esse ' +
      'aumento sobe mais 1. Esse aumento acumula com Crítico Aprimorado ou ' +
      'com o efeito Afiado, mas é aplicado depois deles.',
    tables: [],
  },
  {
    name: 'Golpe Imparável',
    level: 17,
    description:
      'O berserker pode gastar uma ação padrão para realizar um ataque ' +
      'corpo a corpo que ignora redução de dano (ou dureza, se estiver ' +
      'atacando um objeto).',
    tables: [],
  },
];

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'berserker' });
  if (!doc) throw new Error('Classe "berserker" não existe.');
  const k = doc as unknown as ICharacterClass;

  // ---- 1. cabeçalhos colados ----------------------------------------
  const unglue = (where: string, f: { name: string; description?: string }) => {
    const text = f.description ?? '';
    const m = text.match(GLUED_HEADER);
    if (!m) return;
    f.description = text.replace(GLUED_HEADER, '');
    note(`${where} · ${f.name}: tirado "Nível ${m[1]}:" do fim do texto.`);
  };
  for (const f of k.features ?? []) unglue('classe', f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) unglue(a.name, f);
  }

  // ---- 2 e 4. nível das habilidades de arquétipo --------------------
  for (const a of k.archetypes ?? []) {
    const levels = ARCH_LEVELS[a.slug];
    if (!levels) {
      note(`AVISO: arquétipo "${a.slug}" sem mapa de níveis.`);
      continue;
    }
    const names = new Set((a.features ?? []).map((f) => f.name));
    const missing = Object.keys(levels).filter((n) => !names.has(n));
    const extra = [...names].filter((n) => !(n in levels));
    if (missing.length || extra.length) {
      throw new Error(
        `${a.name}: as habilidades mudaram. Faltam: [${missing}] · ` +
          `sem nível mapeado: [${extra}]. Confira antes de gravar.`
      );
    }
    for (const f of a.features ?? []) {
      const level = levels[f.name];
      if (f.level === level) continue;
      note(`${a.name} · ${f.name}: nível ${f.level ?? 'vazio'} → ${level}.`);
      f.level = level;
    }
  }

  // ---- 3. Contra-Golpe ----------------------------------------------
  const saq = (k.archetypes ?? []).find((a) => a.slug === 'saqueador');
  const cs = saq?.features?.find((f) => f.name === 'Contra-Golpe');
  if (cs && COUNTER_STRIKE_FIX[0].test(cs.description ?? '')) {
    cs.description = (cs.description ?? '').replace(...COUNTER_STRIKE_FIX);
    note('Saqueador · Contra-Golpe: "No 8º nível" → "No 18º nível" no texto.');
  }

  // ---- 4. a tabela vence ---------------------------------------------
  for (const fix of TABLE_WINS) {
    const pool =
      fix.where === 'classe'
        ? k.features
        : (k.archetypes ?? []).find((a) => a.slug === fix.where)?.features;
    const f = pool?.find((x) => x.name === fix.name);
    if (!f) {
      note(`AVISO: "${fix.name}" não encontrada para acertar o texto.`);
    } else if (fix.from.test(f.description ?? '')) {
      f.description = (f.description ?? '').replace(fix.from, fix.to);
      note(
        `${fix.name}: "${fix.from.source.slice(1)}" → "${fix.to}" no texto.`
      );
    }
  }

  // ---- 5. Golpe Poderoso duplicado ----------------------------------
  const powers = (k.catalogs ?? []).find((c) => c.slug === 'poderes-de-furia');
  if (!powers) {
    note('AVISO: lista "Poderes de Fúria" não encontrada.');
  } else {
    const items = powers.items ?? [];
    const twins = items.filter((i) => i.name === DUP_NAME);
    const decisive = items.find((i) => i.name === DUP_NEW_NAME);
    if (decisive && twins.length === 1) {
      note(`"${DUP_NEW_NAME}" já existe; "${DUP_NAME}" é único.`);
    } else if (twins.length !== 2) {
      throw new Error(
        `Esperava 2× "${DUP_NAME}" nos poderes de fúria, achei ${twins.length}.`
      );
    } else {
      const crit = twins.filter((i) => DUP_MARKER.test(i.description ?? ''));
      if (crit.length !== 1) {
        throw new Error(
          `Não consegui separar as duas versões de "${DUP_NAME}" ` +
            `(${crit.length} citam "3 rodadas de fúria").`
        );
      }
      crit[0].name = DUP_NEW_NAME;
      note(
        `Poderes de Fúria: o "${DUP_NAME}" de 3 rodadas (crítico automático) ` +
          `→ "${DUP_NEW_NAME}".`
      );
    }
  }

  // ---- 6. nível 17 ---------------------------------------------------
  const have = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  for (const feat of LEVEL_17) {
    if (have.has(featureKey(feat.name))) {
      note(`Característica "${feat.name}" já existe.`);
      continue;
    }
    k.features = [...(k.features ?? []), feat];
    note(`Característica "${feat.name}" criada (nível 17, texto proposto).`);
  }

  // ---- 7. "Berseker" -------------------------------------------------
  for (const field of ['hitDie', 'hpPerLevel'] as const) {
    const v = (k as unknown as Record<string, string>)[field];
    if (typeof v === 'string' && /Berseker/.test(v)) {
      (k as unknown as Record<string, string>)[field] = v.replace(
        /Berseker/g,
        'Berserker'
      );
      note(`${field}: "Berseker" → "Berserker".`);
    }
  }

  // ---- conferência: toda célula da tabela resolve --------------------
  const keys = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const lvl of k.levels ?? []) {
    for (const g of lvl.grants ?? []) {
      for (const o of g.options) {
        if (archetypePickOf(o.name)) continue;
        if (/^talentos?$/i.test(featureKey(o.name))) continue;
        if (!keys.has(featureKey(o.name))) {
          orphans.push(`nv ${lvl.level}: ${o.name}`);
        }
      }
    }
  }
  note(
    orphans.length
      ? `AVISO: células da tabela sem característica: ${orphans.join('; ')}.`
      : 'Conferência: toda célula da tabela resolve para uma característica.'
  );

  // ---- gravação ------------------------------------------------------
  console.log(`== berserker ==`);
  for (const c of changes) console.log(`  ${c}`);
  if (changes.length === 0) console.log('  nada a mudar.');

  if (APPLY) {
    doc.markModified('archetypes');
    doc.markModified('catalogs');
    doc.markModified('features');
    doc.markModified('hitDie');
    doc.markModified('hpPerLevel');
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
