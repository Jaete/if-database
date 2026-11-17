/**
 * Curadoria dos dados da classe Dragoon, para a ficha abrir os passos certos.
 *
 *   npx tsx scripts/curateDragoon.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateDragoon.ts --apply    # grava na coleção `classes`
 *
 * O que corrige, e por quê:
 *
 * 1. Treze "talentos de dragoon" não são talentos: são a lista inteira de
 *    habilidades do arquétipo Lançador Distante, que a importação não criou.
 *    O texto delas se denuncia ("No 3º nível, o Lançador Distante..."), e
 *    nenhuma tem pré-requisito, ao contrário das outras 38. Enquanto estão na
 *    lista de talentos, aparecem escolhíveis já no nível 2, por qualquer
 *    dragoon, inclusive de outro arquétipo. Viram o arquétipo que sempre
 *    foram, com o nível que o próprio texto declara.
 * 2. Sangue de Dragão guardou só os três parágrafos de introdução. Os cinco
 *    marcadores (Lancet, Sopro do Dragão, Golpe de Cauda, Visão Dracônica e
 *    Mergulho Estelar) se perderam na importação. Decisão do usuário: voltam
 *    colados no texto do nível 8, como no documento de origem — não viram
 *    característica por nível.
 * 3. `Salto` e `Salto Evasivo` estão sem `level`. As duas são citadas na
 *    tabela (níveis 1 e 8), então o nível existe; é o campo que ficou vazio.
 * 4. Quatro células da tabela escrevem um nome que não é o da característica.
 *    `featureKey` dobra acento e caixa, mas não singular/plural nem duas
 *    coisas grudadas numa célula só. A CÉLULA é que cede, sempre: o nome da
 *    característica é endereço estável (`feature:dragoon:<chave>`), a célula
 *    não é endereço de nada.
 * 5. O talento `Salto Evasivo` tem o mesmo nome da característica de nível 8 e
 *    pede "característica Salto Elusivo", que não existe em lugar nenhum.
 *    Decisão do usuário: a característica mantém o nome do documento e o
 *    talento vira `Salto Evasivo Aprimorado`, seguindo o padrão que atirador e
 *    arqueiro já usam para talento que melhora uma característica.
 * 6. Dois pré-requisitos citam característica com o nome trocado: "Lance
 *    Vital" é o Lancet (decisão do usuário: vale Lancet, o nome do documento)
 *    e "Sangue do Dragão" é "Sangue de Dragão".
 *
 * Não mexe em `requirement`: tirar o pré-requisito de dentro da descrição é
 * trabalho do `scripts/splitTalentRequirements.ts`, que é genérico e roda
 * depois deste.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IArchetype, IClassFeature } from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');

const changes: string[] = [];
const note = (s: string) => changes.push(s);

/* ------------------------------------------------------------------ *
 * 1. Arquétipo Lançador Distante
 * ------------------------------------------------------------------ */

const ARCH_NAME = 'Lançador Distante';
const ARCH_SLUG = 'lancador-distante';

const ARCH_DESCRIPTION =
  'Os Lançadores Distantes são escaramuçadores especializados e mestres na ' +
  'arte de arremessar lanças e alabardas com rapidez e precisão. São ' +
  'guerreiros leves que preferem táticas de golpear e recuar em vez de ' +
  'confiar em força bruta. De longe, enfraquecem seus inimigos atingindo ' +
  'pontos vitais e, através do trabalho em equipe, derrubam seus oponentes ' +
  'com eficiência.';

/**
 * O nível de cada habilidade do arquétipo, na ordem em que o tópico as
 * agrupa. O texto de cada uma repete esse nível na primeira frase, então a
 * fonte é dupla — mas o texto não é confiável como campo, porque algumas
 * descrevem também o que ganham em níveis posteriores.
 */
const ARCH_LEVELS: Record<string, number> = {
  'Arremessador Habilidoso': 3,
  'Arremesso Poderoso': 3,
  'Tiro à Queima-Roupa': 5,
  'Arremesso em Investida': 5,
  'Golpe de Longo Alcance': 10,
  'Arremessador Rápido': 10,
  'Encontrar a Brecha': 12,
  Evasão: 12,
  'Lança Espiritual': 15,
  'Fúria Elemental': 15,
  'Projétil Debilitante': 17,
  'Chuva de Arremessos': 17,
  'Arremesso da Verdade': 20,
};

/* ------------------------------------------------------------------ *
 * 2. Sangue de Dragão: os cinco marcadores
 * ------------------------------------------------------------------ */

/** Marca que o texto do nível 8 já foi restaurado (idempotência). */
const BLOOD_MARK = '- Lancet:';

const BLOOD_ABILITIES = `- Lancet: No 8º nível, o dragoon pode fortalecer seu próximo ataque corpo a corpo com uma lança ou arma perfurante para drenar a energia vital de um inimigo vivo (ação bônus). Ele recebe +5 de bônus circunstancial no ataque e se cura em 5d6 pontos de vida. O bônus de ataque e a quantidade de dados de cura aumentam em +1 para cada dois níveis de dragoon após o 8º. Esse efeito dura até o fim do turno do dragoon ou até ser gasto em um ataque bem-sucedido.

- Sopro do Dragão: No 9º nível, o dragoon pode exalar um sopro em forma de cone de 5 metros ou linha (à escolha) que causa 1d6 de dano elemental por nível de dragoon (ação padrão). O dragoon escolhe o tipo de elemento no momento de usar a habilidade: terra, fogo, gelo, relâmpago, água ou vento. Um teste de Destreza bem-sucedido reduz o dano pela metade.

- Golpe de Cauda: No 10º nível, o dragoon pode realizar uma manobra de derrubar com sua lança ou arma de haste contra criaturas em uma área que ele ameace (ação padrão). A área afetada deve conter pelo menos três quadrados contíguos. Além disso, ele recebe um bônus no teste de manobra de combate igual à metade de seu nível de dragoon. Essa ação não provoca ataques de oportunidade, e o dragoon não cai caso falhe por 10 ou mais.

- Visão Dracônica: No 11º nível, o dragoon pode canalizar seu sangue dracônico para aumentar drasticamente sua percepção por 1 minuto (ação bônus). Durante esse tempo, suas íris brilham em vermelho intenso, e ele pode:

    - Enxergar no escuro e em escuridão mágica,
    - Perceber com precisão criaturas ou objetos sob efeitos de distorção (como blur ou deslocamento),
    - Ver criaturas ou objetos invisíveis normalmente em até 36 metros, como se estivesse sob o efeito de visão da verdade.
    - Além disso, ele recebe um bônus de Percepção igual ao seu nível de dragoon.
    - O dragoon pode estender a duração por mais 1 minuto como ação livre, gastando 1 ponto adicional de sangue dracônico enquanto a habilidade estiver ativa.

- Mergulho Estelar: No 17º nível, como parte de um ataque de mergulho, o dragoon pode fazer com que o impacto detone uma explosão de chamas, incendiando criaturas próximas ao alvo. Em um ataque de mergulho bem-sucedido, o dragoon causa dano de fogo igual ao dano adicional do Lanceiro Mortal a todas as criaturas (exceto o alvo principal e ele próprio) a até 3 metro do alvo. O dragoon pode aumentar o raio da explosão em 2 metros adicional para cada 3 metros de diferença de altitude. As criaturas dentro da área podem fazer teste de Destreza para reduzir o dano pela metade. O dragoon não pode usar o Mergulho Estelar como parte de um Multi-Salto.`;

/* ------------------------------------------------------------------ *
 * 3. Níveis que ficaram sem preencher
 * ------------------------------------------------------------------ */

const FEATURE_LEVELS: Record<string, number> = {
  Salto: 1,
  'Salto Evasivo': 8,
};

/* ------------------------------------------------------------------ *
 * 4. Células da tabela que não batem com o nome da característica
 * ------------------------------------------------------------------ */

/**
 * Célula → o que ela deveria dizer. Uma célula pode virar duas entradas,
 * porque o nível 20 grudou arquétipo e característica numa string só.
 */
const CELL_FIXES: Record<string, string[]> = {
  'Combate com Haste': ['Combate com Hastes'],
  Talentos: ['Talentos de Dragoon'],
  'Treinamento com Haste': ['Treinamento com Hastes'],
  'Habilidade do arquétipo e Dragoon Mestre': [
    'Habilidade de Arquétipo',
    'Dragoon Mestre',
  ],
};

/* ------------------------------------------------------------------ *
 * 5 e 6. Renomes e pré-requisitos com o nome trocado
 * ------------------------------------------------------------------ */

const TALENT_RENAME: Record<string, string> = {
  'Salto Evasivo': 'Salto Evasivo Aprimorado',
};

/**
 * Talentos que escapam da regra da classe sobre repetição.
 *
 * "Talentos de Dragoon" diz "a menos que seja indicado o contrário, o dragoon
 * não pode escolher o mesmo talento mais de uma vez", e essa frase é uma das
 * que `classForbidsRepeatedTalent` (services/talentSlots.ts) reconhece. O
 * "indicado o contrário" mora no texto de cada talento, que a ficha não lê —
 * quem ela lê é `stackable`. Sem preencher, a segunda escolha destes quatro
 * seria barrada, e os graus por nível que eles descrevem nunca aconteceriam.
 */
const STACKABLE: Record<string, boolean> = {
  'Manobras Acrobáticas': true, // até duas vezes
  'Bônus de Defesa Crítica': true, // até três (graus nv 2, 6, 10)
  'Bônus de Precisão Corpo a Corpo': true, // duas (graus nv 2, 10)
  'Rajada Dracônica': true, // até três (graus nv 6, 10, 14)
  'Talento de Combate': false, // "só pode ser escolhido uma vez", explícito
};

/** Trocas feitas no texto do talento, por nome do talento (após o renome). */
const TEXT_FIXES: Record<string, [RegExp, string][]> = {
  'Salto Evasivo Aprimorado': [[/Salto Elusivo/g, 'Salto Evasivo']],
  'Queima de Mana': [[/Lance Vital/g, 'Lancet']],
  Adrenalina: [[/Sangue do Dragão/g, 'Sangue de Dragão']],
  'Rugido do Dragão': [[/Sangue do Dragão/g, 'Sangue de Dragão']],
};

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'dragoon' });
  if (!doc) throw new Error('Classe "dragoon" não existe.');
  const k = doc as unknown as ICharacterClass;

  // ---- 1. arquétipo -------------------------------------------------
  const archExists = (k.archetypes ?? []).some((a) => a.slug === ARCH_SLUG);
  const moving = (k.talents ?? []).filter((t) => t.name in ARCH_LEVELS);

  if (archExists) {
    note(`Arquétipo "${ARCH_NAME}" já existe.`);
  } else if (moving.length !== Object.keys(ARCH_LEVELS).length) {
    throw new Error(
      `Esperava ${Object.keys(ARCH_LEVELS).length} habilidades do ${ARCH_NAME} ` +
        `na lista de talentos, achei ${moving.length}. Os dados mudaram: ` +
        `confira antes de gravar.\n` +
        `Achados: ${moving.map((t) => t.name).join(', ')}`
    );
  } else {
    const features: IClassFeature[] = moving.map((t) => ({
      name: t.name,
      level: ARCH_LEVELS[t.name],
      description: t.description,
      tables: t.tables ?? [],
    }));
    const archetype: IArchetype = {
      name: ARCH_NAME,
      slug: ARCH_SLUG,
      description: ARCH_DESCRIPTION,
      features,
    };
    k.archetypes = [...(k.archetypes ?? []), archetype];
    k.talents = (k.talents ?? []).filter((t) => !(t.name in ARCH_LEVELS));
    note(
      `Arquétipo "${ARCH_NAME}" criado com ${features.length} habilidades ` +
        `(níveis ${[...new Set(features.map((f) => f.level))].join(', ')}), ` +
        `tiradas da lista de talentos.`
    );
    note(
      `Talentos de dragoon: ${moving.length + k.talents.length} → ${k.talents.length}.`
    );
  }

  // ---- 2. Sangue de Dragão ------------------------------------------
  const blood = (k.features ?? []).find((f) => f.name === 'Sangue de Dragão');
  if (!blood) {
    note('AVISO: característica "Sangue de Dragão" não encontrada.');
  } else if ((blood.description ?? '').includes(BLOOD_MARK)) {
    note('Sangue de Dragão: os cinco marcadores já estavam no texto.');
  } else {
    const before = (blood.description ?? '').length;
    blood.description = `${(blood.description ?? '').trim()}\n\n${BLOOD_ABILITIES}`;
    note(
      `Sangue de Dragão: cinco marcadores devolvidos ao texto do nível 8 ` +
        `(${before} → ${blood.description.length} caracteres).`
    );
  }

  // ---- 3. níveis vazios ---------------------------------------------
  for (const [name, level] of Object.entries(FEATURE_LEVELS)) {
    const f = (k.features ?? []).find((x) => x.name === name);
    if (!f) {
      note(`AVISO: característica "${name}" não encontrada.`);
    } else if (f.level === level) {
      note(`"${name}" já está no nível ${level}.`);
    } else {
      note(`"${name}": nível ${f.level ?? 'vazio'} → ${level}.`);
      f.level = level;
    }
  }

  // ---- 4. células da tabela -----------------------------------------
  for (const lvl of k.levels ?? []) {
    const cells = lvl.features ?? [];
    if (!cells.some((c) => c in CELL_FIXES)) continue;
    const fixed = cells.flatMap((c) => CELL_FIXES[c] ?? [c]);
    note(
      `Tabela nv ${lvl.level}: [${cells.join(' | ')}] → [${fixed.join(' | ')}].`
    );
    lvl.features = fixed;
    // `grants` espelha `features`: cada entrada é uma concessão com uma opção
    // só. Reconstruir mantém os dois lados dizendo a mesma coisa.
    lvl.grants = fixed.map((name) => ({ options: [{ name }] }));
  }

  // ---- 5. renome de talento -----------------------------------------
  for (const [from, to] of Object.entries(TALENT_RENAME)) {
    const t = (k.talents ?? []).find((x) => x.name === from);
    if (!t) {
      const already = (k.talents ?? []).some((x) => x.name === to);
      note(
        already
          ? `Talento "${to}" já estava renomeado.`
          : `AVISO: talento "${from}" não encontrado.`
      );
      continue;
    }
    t.name = to;
    note(`Talento "${from}" → "${to}".`);
  }

  // ---- 6. nomes trocados dentro do texto ----------------------------
  for (const [name, fixes] of Object.entries(TEXT_FIXES)) {
    const t = (k.talents ?? []).find((x) => x.name === name);
    if (!t) {
      note(`AVISO: talento "${name}" não encontrado para corrigir o texto.`);
      continue;
    }
    for (const [pattern, replacement] of fixes) {
      const text = t.description ?? '';
      if (!pattern.test(text)) continue;
      pattern.lastIndex = 0;
      const hits = text.match(pattern)?.length ?? 0;
      t.description = text.replace(pattern, replacement);
      note(
        `"${name}": ${hits}× "${pattern.source}" → "${replacement}" no texto.`
      );
    }
  }

  // ---- 7. repetição de talento --------------------------------------
  for (const [name, value] of Object.entries(STACKABLE)) {
    const t = (k.talents ?? []).find((x) => x.name === name);
    if (!t) {
      note(`AVISO: talento "${name}" não encontrado para marcar repetição.`);
    } else if (t.stackable === value) {
      note(`"${name}": stackable já era ${value}.`);
    } else {
      note(
        `"${name}": stackable ${t.stackable ?? 'não definido'} → ${value}` +
          `${value ? ' (pode repetir)' : ' (uma vez só)'}.`
      );
      t.stackable = value;
    }
  }

  // ---- gravação ------------------------------------------------------
  console.log(`== dragoon ==`);
  for (const c of changes) console.log(`  ${c}`);
  if (changes.length === 0) console.log('  nada a mudar.');

  if (APPLY) {
    doc.markModified('archetypes');
    doc.markModified('talents');
    doc.markModified('features');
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
