/**
 * Curadoria dos dados da classe Atirador, para a ficha abrir os passos certos.
 *
 *   npx tsx scripts/curateAtirador.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateAtirador.ts --apply    # grava na coleção `classes`
 *
 * O que corrige, e por quê:
 *
 * 1. Armeiro — o import quebrou a característica em quatro: o corpo ficou na
 *    característica e "Criar Armas de Fogo", "Criar Munição" e "Restaurar uma
 *    Arma de Fogo Quebrada" viraram TALENTOS DE CLASSE falsos, poluindo a pool
 *    de Talentos de Artilharia. Tudo volta a ser um texto só, e os três talentos
 *    falsos saem da lista.
 * 2. Modificações — o parágrafo dos níveis 5/9/13/17 se perdeu no corte (o
 *    texto terminava em "No"). Volta como característica própria, com os níveis
 *    marcados na tabela para a ficha anunciá-los.
 * 3. "Estilo do Atirador" estava sem `level`: vira 1.
 * 4. "Tiro em Movimento", na Maestria no Estilo Atirador, é outra grafia de
 *    "Disparo em Movimento" — o nome que Arqueiro, Dragoon e o próprio
 *    Treinamento de Mobilidade usam. A concessão passa a oferecer o canônico e
 *    o documento vira `curated`, para `applyTalentGrants` nunca o desfazer.
 * 5. Armeiro e Treinamento com Armas de Fogo mandam ESCOLHER algo que não é
 *    talento (a arma inicial, o tipo de arma de fogo). As duas ganham `choice`,
 *    e a ficha passa a abrir um passo nos níveis 1 e 8.
 * 6. "Escamurça" na linha 2 da tabela não casa com a característica
 *    "Escaramuça" (`featureKey` dobra acento, mas não erro de letra), então o
 *    nível 2 não mostrava a descrição.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type ICharacterClass from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');

const ARMEIRO = `No 1º nível, um atirador recebe uma das seguintes armas de fogo à sua escolha: pistola de aprendiz, rifle de aprendiz ou espingarda de aprendiz. Sua arma inicial é desgastada, e somente ele sabe usá-la adequadamente. Todas as outras criaturas tratam sua arma como se estivesse com a condição quebrada. Se a arma já tiver a condição quebrada, ela simplesmente não funciona para mais ninguém que tente usá-la. Essa arma inicial só pode ser vendida como sucata (vale 4d10 gil quando vendida). O atirador também recebe Armeiro como talento bônus.

Armeiro
Você conhece os segredos de reparar e restaurar armas de fogo e armas mecânicas.

Efeito: Se você tiver acesso a um kit de armeiro, pode criar e restaurar armas de fogo/armas mecânicas, fabricar balas e misturar pólvora negra para todos os tipos de armas de fogo. Você não precisa fazer um teste de Ofício para criar armas de fogo, armas mecânicas ou munição, nem para restaurar armas de fogo.

Criar Armas de Fogo: Você pode fabricar qualquer arma de fogo ou arma mecânica por um custo em matérias-primas igual à metade do preço da arma. Criar uma arma de fogo dessa maneira leva 1 dia de trabalho.

Criar Munição: Você pode fabricar um lote de munição por um custo em matérias-primas igual a 50% do preço. Se você tiver pelo menos 1 graduação em Ofício (alquimia), pode fabricar cartuchos alquímicos por um custo em matérias-primas igual à metade do preço do cartucho. Criar um lote de munição leva 1 dia de trabalho.

Restaurar uma Arma de Fogo Quebrada: A cada dia, com uma hora de trabalho, você pode usar este talento para reparar uma única arma de fogo com a condição quebrada. Você pode usar o tempo de descanso para restaurar uma arma de fogo quebrada com este talento.

Especial: Se você tiver uma característica de classe que concede uma arma danificada como parte da própria classe, este talento concede o seguinte benefício adicional: você pode usar este talento para reparar e restaurar sua arma inicial danificada. Custa 300 Gil e 1 dia de trabalho para aprimorá-la para uma arma de fogo de qualidade superior (1 rank acima) do mesmo tipo.`;

const MODIFICACOES_NAME = 'Modificações de Arma de Fogo';
const MODIFICACOES = `No 5º nível e a cada quatro níveis de atirador após isso, o atirador pode reconfigurar sua arma de fogo com uma única modificação, gastando 1 hora de trabalho. A maioria das modificações pode ser feita apenas uma vez, a menos que especificado. Ele pode reconfigurar sua arma quantas vezes quiser, mas só pode ter até 4 modificações ativas (no 17º nível). O atirador só pode modificar 1 arma por vez, até o máximo permitido por este recurso para cada arma (no 17º nível, ele pode colocar 4 modificações em qualquer número de armas). Ele pode desmontar modificações de sua arma atual gastando 1 hora de trabalho, mas perde a modificação e qualquer gil gasto. Essas modificações só funcionam para o próprio atirador.`;

const MODIFICACOES_LEVELS = [5, 9, 13, 17];
const FAKE_TALENTS = [
  'Criar Armas de Fogo',
  'Criar Munição',
  'Restaurar uma Arma de Fogo Quebrada',
];

/** As modificações de arma de fogo, na ordem do tópico da classe. */
const MODIFICACOES_ITEMS: { name: string; description: string }[] = [
  {
    name: 'Cano de Adamantina',
    description:
      'Usar adamantina permite cargas de pólvora mais fortes sem risco de deformar ou danificar o cano. Esta arma recebe +2 nos dados de dano da arma de fogo. Não aumenta a dureza da arma. Não pode ser usado com: Cano Pesado, Cano Alongado, Cano de Metal Exótico ou Cano de Molibdênio.\n\nCusto: 1.100 gil.\nPré-requisito: 9º nível.',
  },
  {
    name: 'Mecanismo de Desobstrução',
    description:
      'Permite ao atirador remover a condição quebrada desta arma como uma ação de rodada completa, desde que tenha sido causada por uma falha de disparo.\n\nCusto: 1.500 gil.',
  },
  {
    name: 'Furo de Canhão',
    description:
      'Disparos desta arma recebem +6 de dano, mas ataques após o primeiro sofrem –3 na jogada de ataque. Não pode ser usado com Furo Largo ou Furo Enorme.\n\nCusto: 6.600 gil.\nPré-requisito: 17º nível.',
  },
  {
    name: 'Mira Mecânica Lateral',
    description:
      'As miras são deslocadas para o lado, permitindo o uso de ótica no trilho superior e oferecendo opção de mira de ferro para curta distância. Concede +1 nas jogadas de ataque contra alvos a até 6 metros.\n\nCusto: 500 gil.',
  },
  {
    name: 'Empunhadura Confortável',
    description:
      'Ataques com esta arma são resolvidos contra RD no primeiro e segundo incrementos de alcance. Não pode ser usada com Empunhadura “Batata”.\n\nCusto: 6.600 gil.\nPré-requisito: 9º nível.',
  },
  {
    name: 'Compensador',
    description:
      'Preso à ponta do cano, reduz o recuo direcionando a energia para cima. Concede +1 nas jogadas de ataque após o primeiro ataque do atirador no turno.\n\nCusto: 500 gil.',
  },
  {
    name: 'Balanceamento Duplo',
    description:
      'Ao empunhar duas armas com essa modificação, reduza as penalidades de lutar com duas armas em 1 para ambas.\n\nCusto: 1.100 gil.',
  },
  {
    name: 'Cano Alongado',
    description:
      'Permite uma mira mais precisa e concede +1 nas jogadas de ataque com a arma de fogo.\n\nCusto: 500 gil.',
  },
  {
    name: 'Cano de Metal Exótico',
    description:
      'Forjado de ligas desconhecidas obtidas em aventuras. Disparos causam dano como se fossem de uma categoria de tamanho maior e recebem +4 nos danos da arma de fogo. Não pode ser usado com Cano de Adamantina, Alongado, Pesado ou de Molibdênio.\n\nCusto: 6.600 gil.\nPré-requisito: 13º nível.',
  },
  {
    name: 'Capacidade de Munição Aumentada',
    description:
      'A arma pode carregar 50% mais munição que o normal.\n\nCusto: 1.500 gil.',
  },
  {
    name: 'Cano Pesado',
    description:
      'Permite cargas mais fortes sem risco de deformação. Concede +1 no dano da arma de fogo. Não pode ser usado com Adamantina, Alongado, Metal Exótico ou Molibdênio.\n\nCusto: 500 gil.',
  },
  {
    name: 'Furo Enorme',
    description:
      'Disparos recebem +4 de dano, mas ataques após o primeiro sofrem –2. Não pode ser usado com Furo Largo ou Furo de Canhão.\n\nCusto: 3.700 gil.\nPré-requisito: 13º nível.',
  },
  {
    name: 'Furo Largo',
    description:
      'Disparos recebem +2 de dano, mas ataques após o primeiro sofrem –1. Não pode ser usado com Furo Enorme ou Furo de Canhão.\n\nCusto: 1.100 gil.\nPré-requisito: 9º nível.',
  },
  {
    name: 'Cano de Molibdênio',
    description:
      'Metal raro capaz de suportar uso extremo. Disparos causam dano como se fossem de uma categoria de tamanho maior e recebem +5 de dano adicional. Não pode ser usado com Adamantina, Alongado, Exótico ou Pesado.\n\nCusto: 4.700 gil.\nPré-requisito: 17º nível.',
  },
  {
    name: 'Freio de Boca',
    description:
      'Reduz recuo redirecionando energia para os lados, estabilizando disparos rápidos. Concede +2 nas jogadas de ataque após o primeiro disparo do turno. Não pode ser usado com Compensador.\n\nCusto: 1.100 gil.\nPré-requisito: 9º nível.',
  },
  {
    name: 'Visão Noturna',
    description:
      'Ótica que ilumina até a escuridão total, concedendo visão no escuro 9 metros. Não pode ser usada com Mira Reflexiva.\n\nCusto: 1.500 gil.\nPré-requisito: 9º nível.',
  },
  {
    name: 'Empunhadura “Batata”',
    description:
      'Fixada sob o cano, ajuda a segurar melhor e reduz queimaduras e recuo. Concede +1 nas jogadas de ataque após o primeiro ataque do turno. Apenas para armas de duas mãos. Não pode ser usada com Empunhadura Confortável.\n\nCusto: 500 gil.',
  },
  {
    name: 'Mira Reflexiva',
    description:
      'Com lentes e retículo projetado, concede +1 nas jogadas de ataque. Não pode ser usada com Visão Noturna.\n\nCusto: 500 gil.',
  },
  {
    name: 'Cano Raiado',
    description:
      'Aumenta o alcance da arma em 3 metros. Pode ser adquirido múltiplas vezes.\n\nCusto: 1.000 gil.',
  },
  {
    name: 'Cilindro com Mola',
    description:
      'Carregar a arma se torna uma ação bônus. Apenas para armas com cilindro.\n\nCusto: 6.600 gil.',
  },
  {
    name: 'Adaptação Tática',
    description:
      'Ao adicioná-la à arma, escolha uma das seguintes qualidades: bloqueio, apoio, desarmar, distrair, não letal, desempenho, ou derrubar. Pode ser escolhida mais de uma vez.\n\nCusto: 2.000 gil.',
  },
];

const MODIFICACOES_CATALOG = {
  name: 'Modificações de Arma de Fogo',
  slug: 'modificacoes-de-arma-de-fogo',
  kind: 'habilidades' as const,
  icon: 'sword',
  description:
    'As reconfigurações que o atirador pode montar na própria arma de fogo a partir do 5º nível, uma a cada quatro níveis. A lista é só de consulta: a modificação é montada e desmontada em jogo, com 1 hora de trabalho, e não fica selada na ficha.',
  pickable: false,
  items: MODIFICACOES_ITEMS,
};

/** Nome que a concessão cita → nome canônico do catálogo. */
const GRANT_NAME_FIXES: Record<string, string> = {
  'Tiro em Movimento': 'Disparo em Movimento',
};

/**
 * As escolhas que não são talento, por característica.
 *
 * "Arma inicial" é lista fechada: o texto nomeia as três e não abre exceção.
 * "Tipo de arma de fogo" é aberta — o texto só dá exemplos ("como qualquer tipo
 * de pistola ou qualquer tipo de rifle") —, então as opções são sugestões,
 * tiradas das categorias de arma de fogo que o catálogo de itens já usa, e o
 * texto livre fica ligado para o que elas não cobrirem.
 */
const FEATURE_CHOICES: Record<
  string,
  { label: string; options?: string[]; freeText?: boolean }
> = {
  Armeiro: {
    label: 'Arma inicial',
    options: [
      'Pistola de aprendiz',
      'Rifle de aprendiz',
      'Espingarda de aprendiz',
    ],
  },
  'Treinamento com Armas de Fogo': {
    label: 'Tipo de arma de fogo',
    options: [
      'Pistolas',
      'Rifles',
      'Fuzil',
      'Espingardas',
      'Armas de fogo antigas e modernas',
    ],
    freeText: true,
  },
};

const changes: string[] = [];
const note = (s: string) => changes.push(s);

async function main() {
  await connectDB();
  const klass = await ClassModel.findOne({ slug: 'atirador' });
  if (!klass) throw new Error('Classe atirador não encontrada.');
  const k = klass as unknown as ICharacterClass;

  // 1. Armeiro: texto inteiro de volta.
  const armeiro = (k.features ?? []).find((f) => f.name === 'Armeiro');
  if (!armeiro) throw new Error('Característica "Armeiro" não encontrada.');
  if (armeiro.description !== ARMEIRO) {
    note(
      `Armeiro: descrição ${armeiro.description?.length ?? 0} → ${ARMEIRO.length} caracteres (volta Criar Armas de Fogo, Criar Munição, Restaurar e Especial).`
    );
    armeiro.description = ARMEIRO;
  }
  if (armeiro.level !== 1) {
    note(`Armeiro: level ${armeiro.level ?? '—'} → 1.`);
    armeiro.level = 1;
  }

  // 2. Talentos falsos que eram pedaços do Armeiro.
  const before = (k.talents ?? []).length;
  k.talents = (k.talents ?? []).filter((t) => !FAKE_TALENTS.includes(t.name));
  if (k.talents.length !== before) {
    note(
      `Talentos de classe: ${before} → ${k.talents.length} (removidos ${FAKE_TALENTS.join(', ')} — eram texto do Armeiro).`
    );
  }

  // 3. Estilo do Atirador sem nível.
  const estilo = (k.features ?? []).find(
    (f) => f.name === 'Estilo do Atirador'
  );
  if (estilo && estilo.level !== 1) {
    note(`Estilo do Atirador: level ${estilo.level ?? '—'} → 1.`);
    estilo.level = 1;
  }

  // 4. Característica das modificações, perdida no corte do import.
  let mods = (k.features ?? []).find((f) => f.name === MODIFICACOES_NAME);
  if (!mods) {
    mods = { name: MODIFICACOES_NAME, level: 5, description: MODIFICACOES };
    const at = (k.features ?? []).findIndex((f) => f.name === 'Armeiro');
    k.features!.splice(at + 1, 0, mods);
    note(`Nova característica "${MODIFICACOES_NAME}" (nível 5).`);
  } else if (mods.description !== MODIFICACOES) {
    mods.description = MODIFICACOES;
    mods.level = 5;
    note(`"${MODIFICACOES_NAME}": descrição atualizada.`);
  }

  // 5. Tabela: nome errado e os níveis das modificações.
  for (const row of k.levels ?? []) {
    for (const grant of row.grants ?? []) {
      for (const option of grant.options) {
        if (option.name === 'Escamurça') {
          option.name = 'Escaramuça';
          note(
            `Tabela nível ${row.level}: "Escamurça" → "Escaramuça" (não casava com a característica).`
          );
        }
      }
    }
    if (MODIFICACOES_LEVELS.includes(row.level)) {
      const has = (row.grants ?? []).some((g) =>
        g.options.some((o) => o.name === MODIFICACOES_NAME)
      );
      if (!has) {
        row.grants = [
          ...(row.grants ?? []),
          { options: [{ name: MODIFICACOES_NAME }] },
        ];
        row.features = [...(row.features ?? []), MODIFICACOES_NAME];
        note(`Tabela nível ${row.level}: + "${MODIFICACOES_NAME}".`);
      }
    }
  }

  // 6. A lista das modificações, para a característica linkar.
  const catalogs = k.catalogs ?? [];
  const at = catalogs.findIndex((c) => c.slug === MODIFICACOES_CATALOG.slug);
  // Comparação só pelo que este script escreve: o Mongoose acrescenta campos
  // próprios ao subdocumento, e compará-lo inteiro nunca daria igual.
  const shapeOf = (c: (typeof catalogs)[number]) =>
    JSON.stringify({
      name: c.name,
      slug: c.slug,
      kind: c.kind,
      icon: c.icon,
      description: c.description,
      pickable: c.pickable,
      items: (c.items ?? []).map((i) => ({
        name: i.name,
        description: i.description,
      })),
    });
  const current = at >= 0 ? shapeOf(catalogs[at]) : null;
  if (current !== shapeOf(MODIFICACOES_CATALOG)) {
    if (at >= 0) catalogs[at] = MODIFICACOES_CATALOG;
    else catalogs.push(MODIFICACOES_CATALOG);
    k.catalogs = catalogs;
    note(
      `Lista "${MODIFICACOES_CATALOG.name}": ${at >= 0 ? 'atualizada' : 'criada'} com ${MODIFICACOES_ITEMS.length} itens (só consulta, pickable: false).`
    );
  }

  // 7. As escolhas que não são talento.
  for (const [featureName, choice] of Object.entries(FEATURE_CHOICES)) {
    const feature = (k.features ?? []).find((f) => f.name === featureName);
    if (!feature) {
      throw new Error(`Característica "${featureName}" não encontrada.`);
    }
    if (JSON.stringify(feature.choice ?? null) !== JSON.stringify(choice)) {
      feature.choice = choice;
      note(
        `"${featureName}": escolha "${choice.label}" com ${choice.options?.length ?? 0} opção(ões)${choice.freeText ? ' + texto livre' : ''}.`
      );
    }
  }

  // 8. Nomes de concessão que são outra grafia de um talento já existente.
  for (const doc of await TalentGrantModel.find({ classSlug: 'atirador' })) {
    let touched = false;
    for (const grant of doc.grants) {
      if (grant.target.kind !== 'oneOf') continue;
      grant.target.names = grant.target.names.map((name: string) => {
        const fixed = GRANT_NAME_FIXES[name];
        if (!fixed) return name;
        touched = true;
        note(
          `Concessão ${doc.ref}: "${name}" → "${fixed}" (mesma coisa, nome canônico).`
        );
        return fixed;
      });
    }
    if (!touched) continue;
    doc.curated = true;
    doc.markModified('grants');
    if (APPLY) await doc.save();
  }

  console.log(
    changes.length === 0
      ? 'Nada a mudar: a classe já está curada.'
      : changes.map((c) => `• ${c}`).join('\n')
  );

  if (!APPLY) {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  } else if (changes.length > 0) {
    klass.markModified('features');
    klass.markModified('talents');
    klass.markModified('levels');
    klass.markModified('catalogs');
    await klass.save();
    console.log('\n✅ Gravado em `classes`.');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
