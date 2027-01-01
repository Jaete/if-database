import type ICharacterClass from '../db/classes/class.d';
import CharacterClassModel from '../db/classes/classes';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import PlayerModel from '../db/players/players';
import RaceModel from '../db/races/races';
import { toClassSheet } from '../lib/classRules/fromPlayer';
import {
  buildKitNotes,
  NO_NOTES,
  type IKitNotes,
} from '../lib/classRules/sheetNotes';
import { raceSizeOf, type IRaceSizeSource } from '../lib/classRules/size';
import { isPublicClass } from '../lib/classView/visibility';
import { isPrincipalFaith } from '../lib/pantheon/devotionRules';
import { WEAPON_FAMILY_SET, withWeaponFamilies } from '../lib/levelUpKit';
import { orderDeityName, withDevotion } from './devotion.service';
import { unlistedKnownSpells } from './kitSpells.service';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * Pendings and staff notes of a class 2.0 sheet. Null when the sheet is not of
 * one. The caller checked that the reader is the owner or staff.
 */
export async function getKitSheetNotes(
  playerId: string,
  isStaff: boolean
): Promise<IKitNotes | null> {
  if (!OBJECT_ID.test(playerId)) return null;
  const player = await PlayerModel.findById(playerId)
    .select(
      'classId level raceId raceChoice archetype classPicks status deity playerSpellcasting'
    )
    .lean<Record<string, unknown>>();
  const classId = String(player?.classId ?? '');
  if (!player || !OBJECT_ID.test(classId)) return null;
  const klass = await CharacterClassModel.findById(classId)
    .select('edition kit')
    .lean<Pick<ICharacterClass, 'edition' | 'kit'>>();
  if (klass?.edition !== 2 || !klass.kit) return null;
  // An unfinished class is the staff's alone; during creation the assistant
  // answers, not the sheet.
  if (!isStaff && !isPublicClass(klass)) return NO_NOTES;
  if (player.status && player.status !== 'approved') return NO_NOTES;

  let kit = await withDevotion(klass.kit);
  if (kit.choiceSets.some((s) => s.id === WEAPON_FAMILY_SET)) {
    const categories = await ItemCategoryModel.find({
      kind: 'weapon',
      offShop: { $ne: true },
    })
      .select('name')
      .lean<{ name: string }[]>();
    kit = withWeaponFamilies(kit, [
      ...new Set(categories.map((c) => c.name.trim()).filter(Boolean)),
    ]);
  }
  const raceId = String(player.raceId ?? '');
  const race = OBJECT_ID.test(raceId)
    ? await RaceModel.findById(raceId)
        .select('slug size subraces')
        .lean<IRaceSizeSource & { slug?: string }>()
    : null;
  const sheet = toClassSheet(kit, player, race?.slug);
  const size = raceSizeOf(race, sheet.race.choice);
  if (size) sheet.race.size = size;
  const notes = buildKitNotes(kit, sheet, isStaff);
  if (notes.staff) {
    const [deity, unlisted] = await Promise.all([
      orderDeityName(classId, player),
      unlistedKnownSpells(klass.kit, player),
    ]);
    if (deity && !isPrincipalFaith(player.deity, deity)) {
      notes.staff.flags.push(
        `A fé principal em Adoração (${String(player.deity ?? '').trim() || 'em branco'}) não é a divindade da Ordem (${deity}).`
      );
    }
    if (unlisted.length) {
      notes.staff.flags.push(
        `Magias conhecidas fora da lista da classe e sem autorização da Ordem ou dos Domínios atuais: ${unlisted.join(', ')}.`
      );
    }
  }
  return notes;
}
