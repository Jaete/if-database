/**
 * Curadoria dos dados da classe Cavaleiro, para a ficha abrir os passos certos.
 *
 *   npx tsx scripts/curateCavaleiro.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateCavaleiro.ts --apply    # grava na coleção `classes`
 *
 * O texto do tópico bate com o banco linha por linha; o que estava errado era
 * a ORGANIZAÇÃO dele, e dois talentos que a importação perdeu:
 *
 * 1. "Intuição" não é característica: é a primeira opção da lista de perícias
 *    do Refinamento Cortês, que o importador tomou por um cabeçalho novo. O
 *    Refinamento ficou cortado em "Ele escolhe duas perícias dentre:" e as
 *    opções, com a frase final, foram parar numa característica falsa. Volta
 *    tudo para o texto do Refinamento e a falsa some.
 * 2. Existiam duas características "Proteger Aliado" (níveis 1 e 9). A do 9 é
 *    a interceptação de ataque, que o nível 12 chama de "Aliado Protegido".
 *    Decisão do usuário: o nível 9 passa a "Aliado Protegido". A célula do 9
 *    na tabela cede (o nome da característica é o endereço estável).
 * 3. A célula do nível 10 diz "Foritifcação"; a característica é
 *    "Fortificação". A célula cede.
 * 4. Dois talentos avançados se perderam na importação: "Égide" (o primeiro da
 *    lista, com um "Spoiler:" colado) e "Defesa Maior de Aliado" (o nome tem
 *    "ou o talento" no parêntese). Voltam ao grupo, nas posições do tópico.
 * 5. Quatro colisões e nomes trocados, decisões do usuário:
 *    "Treinamento Defensivo" (talento) → "Treinamento Defensivo Extra", porque
 *    a característica do nível 2 tem o mesmo nome; o "Inamovível" avançado →
 *    "Inamovível Maior"; "Receber o Golpe" → "Tomar o Golpe" e "Golpe
 *    Blindado" → "Golpe de Armadura", que são os nomes que os pré-requisitos
 *    de outros talentos usam.
 * 6. 19 talentos trazem o pré-requisito colado no nome entre parênteses
 *    ("Guardião Dedicado (Protetor Dedicado, Cavaleiro 6)"), numa forma que o
 *    `splitTalentRequirements.ts` não reconhece (ele só lê "(requer X)").
 *    Vai para `requirement`, com as referências acertadas: "Defender Aliado" é
 *    a característica do nível 1; "Antagonizar" é uma ação do talento
 *    Provocar. Característica citada entra como "característica X": só
 *    informa, nunca trava (regra do projeto para texto livre). Os dois
 *    "Movimento Desimpedido (Armadura …)" NÃO entram: o parêntese é parte do
 *    nome, são duas variantes.
 * 7. Os talentos avançados (os 25 de cavaleiro e os 6 do Senhor da Guerra)
 *    liberam no 12 e nada impedia pegá-los antes: ganham `level: 12`. Os 18 do
 *    Senhor da Guerra ganham `requirement` "arquétipo Senhor da Guerra" — texto
 *    livre, só informa: o talento de classe não tem filtro por arquétipo, e
 *    construir isso é recurso novo (hoje todo cavaleiro os vê). O grupo "Talentos
 *    Avançados" do Senhor da Guerra ganha o nome por extenso.
 * 8. Os seis talentos de tática perderam o asterisco do nome (o importador só
 *    reconhece o `*` no fim do nome, e o tópico o escreve antes dos dois
 *    pontos). Ele significa "adiciona efeitos às Táticas de Batalha; só um por
 *    vez, escolhido ao ativar a tática": vira uma linha no texto.
 * 9. "Líder de Combate" ficou sem `level`; o texto e o grupo dizem 3.
 *
 * Já corretos, e por isso NÃO tocados: os grupos dos talentos (a importação os
 * separou bem) e o `stackable` (a detecção pelo texto já pega os nove que se
 * repetem; conferido um a um).
 *
 * NÃO faz: transformar as Árvores de Talento, as Arcanas Cavalheirescas e as
 * Táticas de Batalha em listas (hoje coladas dentro de habilidades de
 * arquétipo) nem a escolha de duas perícias do Refinamento Cortês (a
 * `choice` da característica guarda um valor só). São frentes à parte.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { ITalent } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';

const APPLY = process.argv.includes('--apply');

const changes: string[] = [];
const note = (s: string) => changes.push(s);

const ADV_GROUP = 'Talentos Avançados de Cavaleiro';
const WARLORD_GROUP = 'Talentos de Senhor da Guerra';
const WARLORD_ADV_OLD = 'Talentos Avançados';
const WARLORD_ADV_GROUP = 'Talentos Avançados de Senhor da Guerra';

/* ------------------------------------------------------------------ *
 * 4. Talentos que a importação perdeu
 * ------------------------------------------------------------------ */

const LOST_TALENTS: {
  name: string;
  /** Entra antes deste talento (do mesmo grupo); sem isso, no início. */
  before: string;
  requirement?: string;
  description: string;
}[] = [
  {
    name: 'Égide',
    before: 'Postura de Contra-Ataque',
    description:
      'Este talento dobra a redução de dano do cavaleiro contra acertos ' +
      'críticos e ataques furtivos. Ele também recebe um bônus na CA contra ' +
      'jogadas para confirmar acertos críticos igual à metade de seu nível ' +
      'de cavaleiro.',
  },
  {
    name: 'Defesa Maior de Aliado',
    before: 'Golpe de Armadura Maior',
    requirement:
      'característica Proteger Aliado, característica Aliado Protegido ou ' +
      'talento Tomar o Golpe',
    description:
      'Quando o cavaleiro usa Defender o Aliado, Proteger o Aliado ou Tomar ' +
      'o Golpe sobre um aliado, enquanto este estiver dentro do alcance da ' +
      'habilidade usada, todos os ataques feitos contra esse aliado até o ' +
      'próximo turno do cavaleiro devem ser rolados duas vezes e o pior ' +
      'resultado deve ser utilizado.',
  },
];

/* ------------------------------------------------------------------ *
 * 5. Renomes de talento
 * ------------------------------------------------------------------ */

/** [nome atual, grupo (undefined = os normais), nome novo] */
const TALENT_RENAMES: [string, string | undefined, string][] = [
  ['Treinamento Defensivo', undefined, 'Treinamento Defensivo Extra'],
  ['Inamovível', ADV_GROUP, 'Inamovível Maior'],
  ['Receber o Golpe', undefined, 'Tomar o Golpe'],
  ['Golpe Blindado', undefined, 'Golpe de Armadura'],
];

/* ------------------------------------------------------------------ *
 * 6. Pré-requisito colado no nome, entre parênteses
 * ------------------------------------------------------------------ */

const PAREN_NAME = /^(.*?)\s*\(([^()]+)\)\s*$/;

/** Variantes: o parêntese é parte do nome. */
const KEEP_PAREN = new Set([
  'Movimento Desimpedido (Armadura Média)',
  'Movimento Desimpedido (Armadura Pesada)',
]);

/** Característica de classe: só informa. */
const FEATURE_REFS: Record<string, string> = {
  'Postura Defensiva': 'característica Postura Defensiva',
  'Defender Aliado': 'característica Proteger Aliado',
  'Defesa Blindada': 'característica Defesa Blindada',
};

/** "Antagonizar" é uma ação do talento Provocar. */
const TALENT_REFS: Record<string, string> = {
  Antagonizar: 'talento Provocar',
};

const LEVEL_PIECE = /^Cavaleiro\s+\d+$/i;

function requirementFromParen(inner: string): string {
  return inner
    .split(',')
    .map((raw) => raw.trim())
    .map((piece) => {
      if (LEVEL_PIECE.test(piece)) return piece;
      if (piece in FEATURE_REFS) return FEATURE_REFS[piece];
      if (piece in TALENT_REFS) return TALENT_REFS[piece];
      return `talento ${piece}`;
    })
    .join(', ');
}

/* ------------------------------------------------------------------ *
 * 8. O asterisco das táticas
 * ------------------------------------------------------------------ */

const TACTIC_TALENTS = [
  'Fogo de Cobertura',
  'Aguardem!',
  'Capturem-nos Vivos!',
  'Plano Reserva',
  'Formação',
  'Táticas Duradouras',
];
const TACTIC_NOTE =
  'Efeito de Táticas de Batalha (*): adiciona efeitos à habilidade Táticas ' +
  'de Batalha. Apenas um desses talentos pode estar em efeito por vez, e a ' +
  'decisão de aplicá-lo a uma tática deve ser feita no momento em que a ' +
  'tática é ativada, não podendo ser adicionada depois, enquanto ela está ' +
  'sendo mantida.';

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'cavaleiro' });
  if (!doc) throw new Error('Classe "cavaleiro" não existe.');
  if (doc.edition === 2) {
    throw new Error(
      'classes/cavaleiro é da edição 2: esta curadoria era da edição 1.'
    );
  }
  const k = doc as unknown as ICharacterClass;
  const talents = (k.talents ?? []) as ITalent[];

  // ---- 1. Refinamento Cortês + falsa "Intuição" ----------------------
  const refinement = (k.features ?? []).find(
    (f) => f.name === 'Refinamento Cortês'
  );
  const fake = (k.features ?? []).find((f) => f.name === 'Intuição');
  if (!refinement) {
    note('AVISO: característica "Refinamento Cortês" não encontrada.');
  } else if (!fake) {
    note('Refinamento Cortês: a falsa "Intuição" já não existe.');
  } else {
    const parts = (fake.description ?? '')
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length < 3) {
      throw new Error(
        `A "Intuição" falsa mudou de forma (${parts.length} blocos): confira.`
      );
    }
    const [skillA, skillB, ...rest] = parts;
    refinement.description =
      `${(refinement.description ?? '').trim()}\n` +
      `• Intuição\n• ${skillA}\n• ${skillB}\n\n${rest.join('\n\n')}`;
    k.features = (k.features ?? []).filter((f) => f !== fake);
    note(
      'Refinamento Cortês: opções e frase final devolvidas ao texto; ' +
        'característica falsa "Intuição" removida.'
    );
  }

  // ---- 2. nível 9: "Proteger Aliado" → "Aliado Protegido" ------------------
  const level9 = (k.features ?? []).find(
    (f) => f.name === 'Proteger Aliado' && f.level === 9
  );
  if (level9) {
    level9.name = 'Aliado Protegido';
    note('Característica do nível 9: "Proteger Aliado" → "Aliado Protegido".');
  } else {
    note('Nível 9: "Aliado Protegido" já estava renomeada (ou não achei).');
  }

  // ---- 2 e 3. células da tabela ---------------------------------------
  const CELL_FIXES: { level: number; from: string; to: string }[] = [
    { level: 9, from: 'Proteger aliado', to: 'Aliado Protegido' },
    { level: 10, from: 'Foritifcação', to: 'Fortificação' },
  ];
  for (const fix of CELL_FIXES) {
    const row = (k.levels ?? []).find((l) => l.level === fix.level);
    if (!row) continue;
    let touched = false;
    row.features = (row.features ?? []).map((n) => {
      if (n !== fix.from) return n;
      touched = true;
      return fix.to;
    });
    for (const grant of row.grants ?? []) {
      for (const option of grant.options) {
        if (option.name === fix.from) option.name = fix.to;
      }
    }
    if (touched) {
      note(`Tabela nv ${fix.level}: "${fix.from}" → "${fix.to}".`);
    }
  }

  // ---- 5. renomes de talento ------------------------------------------
  for (const [from, group, to] of TALENT_RENAMES) {
    const t = talents.find((x) => x.name === from && x.group === group);
    if (t) {
      t.name = to;
      note(`Talento "${from}"${group ? ` (${group})` : ''} → "${to}".`);
    } else if (!talents.some((x) => x.name === to)) {
      note(`AVISO: talento "${from}" não encontrado para renomear.`);
    }
  }

  // ---- 6. pré-requisito colado no nome ---------------------------------
  let glued = 0;
  for (const t of talents) {
    if (KEEP_PAREN.has(t.name)) continue;
    const m = PAREN_NAME.exec(t.name);
    if (!m) continue;
    if (t.requirement) {
      note(`AVISO: "${t.name}" já tem requirement; nome não mexido.`);
      continue;
    }
    glued += 1;
    const requirement = requirementFromParen(m[2]);
    note(`"${t.name}" → "${m[1]}" | requirement: ${requirement}`);
    t.name = m[1];
    t.requirement = requirement;
  }
  note(`Pré-requisito tirado do nome: ${glued} talento(s).`);

  // ---- 8. asterisco das táticas ------------------------------------------
  for (const name of TACTIC_TALENTS) {
    const t = talents.find((x) => x.name === name);
    if (!t) {
      note(`AVISO: talento de tática "${name}" não encontrado.`);
    } else if (
      !(t.description ?? '').includes('Efeito de Táticas de Batalha')
    ) {
      t.description = `${(t.description ?? '').trim()}\n\n${TACTIC_NOTE}`;
      note(`"${name}": linha do asterisco acrescentada ao texto.`);
    }
  }

  // ---- nome do grupo do Senhor da Guerra --------------------------------
  const renamedGroup = talents.filter((t) => t.group === WARLORD_ADV_OLD);
  for (const t of renamedGroup) t.group = WARLORD_ADV_GROUP;
  if (renamedGroup.length) {
    note(
      `Grupo "${WARLORD_ADV_OLD}" → "${WARLORD_ADV_GROUP}" ` +
        `(${renamedGroup.length} talentos).`
    );
  }

  // ---- 4. talentos perdidos ------------------------------------------------
  const advSample = talents.find((t) => t.group === ADV_GROUP);
  for (const lost of LOST_TALENTS) {
    if (talents.some((t) => t.name === lost.name)) {
      note(`Talento "${lost.name}" já existe.`);
      continue;
    }
    if (!advSample) throw new Error('Grupo de avançados não encontrado.');
    const at = talents.findIndex(
      (t) => t.group === ADV_GROUP && t.name === lost.before
    );
    if (at < 0) {
      throw new Error(
        `Não achei "${lost.before}" para posicionar "${lost.name}".`
      );
    }
    const created: ITalent = {
      name: lost.name,
      description: lost.description,
      group: ADV_GROUP,
      ...(advSample.unlock ? { unlock: advSample.unlock } : {}),
      ...(lost.requirement ? { requirement: lost.requirement } : {}),
    };
    talents.splice(at, 0, created);
    note(`Talento "${lost.name}" restaurado (antes de "${lost.before}").`);
  }

  // ---- 7. nível dos avançados e filtro de arquétipo -----------------------
  let leveled = 0;
  let tagged = 0;
  for (const t of talents) {
    const advanced = t.group === ADV_GROUP || t.group === WARLORD_ADV_GROUP;
    if (advanced && t.level !== 12) {
      t.level = 12;
      leveled += 1;
    }
    const warlord = t.group === WARLORD_GROUP || t.group === WARLORD_ADV_GROUP;
    if (warlord && !(t.requirement ?? '').includes('Senhor da Guerra')) {
      t.requirement = t.requirement
        ? `arquétipo Senhor da Guerra, ${t.requirement}`
        : 'arquétipo Senhor da Guerra';
      tagged += 1;
    }
  }
  if (leveled) note(`Talentos avançados: nível 12 gravado em ${leveled}.`);
  if (tagged) {
    note(
      `Talentos do Senhor da Guerra: "arquétipo Senhor da Guerra" em ${tagged} ` +
        `(texto livre, só informa).`
    );
  }
  // "Líder Nato" também exige o talento Liderança, que está no fim do texto.
  const leader = talents.find((t) => t.name === 'Líder Nato');
  if (leader && !(leader.requirement ?? '').includes('Liderança')) {
    leader.requirement = `${leader.requirement}, talento Liderança`;
    note('"Líder Nato": acrescentado "talento Liderança" ao requirement.');
  }

  // ---- 9. Líder de Combate ------------------------------------------------
  const warlordArch = (k.archetypes ?? []).find(
    (a) => a.slug === 'senhor-da-guerra'
  );
  const combatLeader = warlordArch?.features?.find(
    (f) => f.name === 'Líder de Combate'
  );
  if (combatLeader && combatLeader.level !== 3) {
    combatLeader.level = 3;
    note('Senhor da Guerra · Líder de Combate: nível vazio → 3.');
  }

  // ---- conferência ---------------------------------------------------------
  const byKey = new Map<string, string[]>();
  for (const f of k.features ?? []) {
    byKey.set(featureKey(f.name), [
      ...(byKey.get(featureKey(f.name)) ?? []),
      `característica ${f.name}`,
    ]);
  }
  for (const t of talents) {
    byKey.set(featureKey(t.name), [
      ...(byKey.get(featureKey(t.name)) ?? []),
      `talento ${t.name}`,
    ]);
  }
  const dups = [...byKey.values()].filter((v) => v.length > 1);
  note(
    dups.length
      ? `AVISO: nomes repetidos: ${dups.map((d) => d.join(' / ')).join('; ')}.`
      : 'Conferência: nenhum nome repetido entre características e talentos.'
  );
  const cells: string[] = [];
  const keys = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  for (const lvl of k.levels ?? []) {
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
      ? `AVISO: células da tabela sem característica: ${cells.join('; ')}.`
      : 'Conferência: toda célula da tabela resolve para uma característica.'
  );
  const groupCount = new Map<string, number>();
  for (const t of talents) {
    const g = t.group ?? '(normais)';
    groupCount.set(g, (groupCount.get(g) ?? 0) + 1);
  }
  note(
    `Talentos por grupo: ${[...groupCount].map(([g, n]) => `${g} ${n}`).join(' · ')} ` +
      `(total ${talents.length}).`
  );

  // ---- gravação --------------------------------------------------------------
  console.log('== cavaleiro ==');
  for (const c of changes) console.log(`  ${c}`);
  if (changes.length === 0) console.log('  nada a mudar.');

  if (APPLY) {
    doc.markModified('features');
    doc.markModified('levels');
    doc.markModified('talents');
    doc.markModified('archetypes');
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
