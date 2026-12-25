// Who sits at the dice table, and who sits across it. Server only.
import PlayerModel from '../db/players/players';
import { connectDB } from '../lib/db';
import { toOpponent } from '../lib/diceGame/opponents';
import type { IOpponent } from '../lib/diceGame/opponents';
import { isImageUrl } from '../lib/imageUrl';
import { tavernCityFor } from '../lib/tavern/cities';
import { getTavernNpcsByCity } from './tavernNpc.service';

/** Where the dice are played when the account's sheets name no city. */
const HOME_CITY = 'sykar';

/** The signed-in account, however it was identified (app or forum embed). */
export interface ITavernAccount {
  username: string;
  avatarUrl?: string;
  forumUserId?: number;
}

export interface ITavernPlayer {
  player: { name: string; image?: string };
  city: string;
}

interface ISheet {
  name?: string;
  image?: string;
  location?: string;
  status?: string;
}

const usableImage = (url?: string) =>
  url && isImageUrl(url) ? url : undefined;

/**
 * The player is the account's character: name and photo of its latest approved
 * (or statusless) sheet, with the forum name and avatar filling in when there
 * is no sheet or no photo. The city comes from the latest of those sheets
 * whose location has a tavern. Sheets are only read.
 */
export async function loadTavernPlayer(
  getAccount: () => Promise<ITavernAccount | null>
): Promise<ITavernPlayer> {
  const fallback = { player: { name: 'Você' }, city: HOME_CITY };
  try {
    await connectDB();
    const session = await getAccount();
    if (!session) return fallback;
    const account = {
      name: session.username,
      image: usableImage(session.avatarUrl),
    };
    // Never query with an undefined owner: it would match ownerless sheets.
    if (typeof session.forumUserId !== 'number') {
      return { player: account, city: HOME_CITY };
    }
    const sheets = await PlayerModel.find({
      ownerForumUserId: session.forumUserId,
    })
      .select('name image location status')
      .sort({ updatedAt: -1 })
      .lean<ISheet[]>();
    const approved = sheets.filter(
      (sheet) => !sheet.status || sheet.status === 'approved'
    );

    const city =
      approved.map((sheet) => tavernCityFor(sheet.location)).find(Boolean)
        ?.slug ?? HOME_CITY;

    const character = approved[0];
    const player = {
      name: character?.name || account.name,
      image: usableImage(character?.image) ?? account.image,
    };
    return { player, city };
  } catch (error) {
    console.error('Failed to load the dice player:', error);
    return fallback;
  }
}

/** The city's NPCs that play dice; none when they can't be read. */
export async function loadDiceRivals(city: string): Promise<IOpponent[]> {
  try {
    const npcs = await getTavernNpcsByCity(city);
    return npcs.filter((npc) => npc.games.includes('dados')).map(toOpponent);
  } catch (error) {
    console.error('Failed to load the dice rivals:', error);
    return [];
  }
}
