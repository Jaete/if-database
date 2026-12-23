// Server only: reads the trigger, and hands the race pages just the public
// sentences and the sex they need. The trigger itself never leaves.

import CrossEvolutionModel from '../db/crossEvolutions/crossEvolutions';
import { getCrossEvolutions } from '../services/crossEvolution.service';
import type { ICrossEvolution } from './crossEvolution';
import { ORIGIN_DIE, ORIGIN_TABLE, type Sex } from './originCities';

export interface IRaceCrossEvolution extends Omit<ICrossEvolution, 'trigger'> {
  /** Who can have it. */
  sex?: Sex;
  /** "Como se chega aqui", in full. */
  condition?: string;
  /** The same, in one line. */
  requirement?: string;
}

export async function getRaceCrossEvolutions(): Promise<IRaceCrossEvolution[]> {
  const [evolutions, triggers] = await Promise.all([
    getCrossEvolutions(),
    CrossEvolutionModel.find({})
      .select('slug trigger')
      .lean<ICrossEvolution[]>(),
  ]);

  return evolutions.map((evolution) => {
    const trigger = triggers.find((t) => t.slug === evolution.slug)?.trigger;
    if (!trigger) return evolution;
    const { sex } = trigger;
    const row = ORIGIN_TABLE.find((r) => r[sex]?.slug === trigger.origin);
    if (!row) return { ...evolution, sex };
    const city = row[sex].name;
    const who = sex === 'F' ? 'feminina' : 'masculino';
    return {
      ...evolution,
      sex,
      condition: `Personagem ${who} que tira ${city} (${row.face} no 1d${ORIGIN_DIE}) na rolagem de origem da criação. A evolução é oferecida na hora, e aceitar é opcional.`,
      requirement: `Exige tirar ${city} na rolagem de origem.`,
    };
  });
}
