// Read side of the tavern NPCs. The wallet and the respawn settings are never
// selected here.
import TavernNpcModel from '../db/tavernNpcs/tavernNpcs';
import type { ITavernNpcProfile } from '../db/tavernNpcs/tavernNpc';
import { connectDB } from '../lib/db';

const PUBLIC_FIELDS =
  '-_id slug name personality portrait city games strength styleLabel diceStyle minBet maxBet';

/** Active NPCs of a city, weakest first. */
export async function getTavernNpcsByCity(
  city: string
): Promise<ITavernNpcProfile[]> {
  await connectDB();
  return TavernNpcModel.find({ city: String(city), active: true })
    .select(PUBLIC_FIELDS)
    .sort({ strength: 1, name: 1 })
    .lean<ITavernNpcProfile[]>();
}

export async function getTavernNpcBySlug(
  slug: string
): Promise<ITavernNpcProfile | null> {
  await connectDB();
  return TavernNpcModel.findOne({ slug: String(slug), active: true })
    .select(PUBLIC_FIELDS)
    .lean<ITavernNpcProfile>();
}
