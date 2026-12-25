import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import TavernNpcModel from '../db/tavernNpcs/tavernNpcs';
import type { ITavernNpcProfile } from '../db/tavernNpcs/tavernNpc';

/**
 * Cria ou atualiza os NPCs da taverna, pelo slug. A carteira (gil, reserved,
 * brokeUntil) e `active` só são gravados na criação. Nomes provisórios.
 * Dry-run por padrão.
 *
 *   npx tsx scripts/seedTavernNpcs.ts
 *   npx tsx scripts/seedTavernNpcs.ts --apply
 */
type TSeed = ITavernNpcProfile & {
  baseGil: number;
  cooldownHours: number;
};

const NPCS: readonly TSeed[] = [
  {
    slug: 'brunna-punho-de-ferro',
    name: 'Brunna Punho-de-Ferro',
    portrait: '/taverna/rivais/brunna.webp',
    personality: 'Bate na mesa antes de rolar os dados.',
    city: 'sykar',
    games: ['cartas', 'dados'],
    strength: 2,
    styleLabel: 'Agressiva',
    diceStyle: 'arrojado',
    minBet: 10,
    maxBet: 30,
    baseGil: 200,
    cooldownHours: 24,
  },
  {
    slug: 'velho-osric',
    name: 'Velho Osric',
    portrait: '/taverna/rivais/osric.webp',
    personality: 'Fala pouco, espera muito e raramente erra.',
    city: 'sykar',
    games: ['cartas', 'dados'],
    strength: 4,
    styleLabel: 'Controle',
    diceStyle: 'equilibrado',
    minBet: 20,
    maxBet: 50,
    baseGil: 500,
    cooldownHours: 24,
  },
  {
    slug: 'mirela-dois-vinteins',
    name: 'Mirela Dois-Vinténs',
    portrait: '/taverna/rivais/mirela.webp',
    personality: 'Conta cada moeda, até a sorte mandar apostar.',
    city: 'sykar',
    games: ['dados'],
    strength: 3,
    styleLabel: 'Cautelosa',
    diceStyle: 'conservador',
    minBet: 5,
    maxBet: 20,
    baseGil: 120,
    cooldownHours: 24,
  },
];

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();
  console.log(apply ? 'Modo: GRAVANDO\n' : 'Modo: simulação (use --apply)\n');

  for (const npc of NPCS) {
    const doc = new TavernNpcModel({ ...npc, gil: npc.baseGil });
    await doc.validate();

    const before = await TavernNpcModel.findOne({ slug: npc.slug }).lean();
    const changes = Object.entries(npc).filter(
      ([key, value]) =>
        JSON.stringify(before?.[key as keyof TSeed]) !== JSON.stringify(value)
    );

    console.log(`${npc.slug}:`);
    if (!before) {
      console.log('  antes:  não existe');
      console.log(
        `  depois: ${JSON.stringify({ ...npc, active: true, gil: npc.baseGil, reserved: 0, brokeUntil: null })}`
      );
    } else if (changes.length === 0) {
      console.log('  igual, nada a gravar.');
    } else {
      for (const [key, value] of changes) {
        console.log(
          `  ${key}: ${JSON.stringify(before[key as keyof TSeed])} -> ${JSON.stringify(value)}`
        );
      }
    }

    if (!apply || (before && changes.length === 0)) continue;

    await TavernNpcModel.updateOne(
      { slug: npc.slug },
      {
        $set: npc,
        $setOnInsert: {
          active: true,
          gil: npc.baseGil,
          reserved: 0,
          brokeUntil: null,
        },
      },
      { upsert: true }
    );
    console.log('  gravado.');
  }

  if (apply) await TavernNpcModel.createIndexes();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
