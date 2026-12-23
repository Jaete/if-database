// No 'use server': server-only, it reads the confidential matrix.

import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import PlayerModel from '../db/players/players';
import type { ICreationState } from '../db/players/player.d';
import { builderRaces, toClientRow } from '../lib/hybrid/client';
import { heritageView, type ISheetHeritage } from '../lib/hybrid/heritage';
import type { ISpeedSpec } from '../lib/raceRules';
import { CreationError } from './creation.service';
import { getClassifiedRaces, getHybridRows } from './hybridMatrix.service';
import { loadHybrid } from './hybridSheet.service';
import type { IActor } from './levelUp.service';
import { getRaceCatalog } from './race.service';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

const asked = (
  choice: ICitizenRaceChoice | undefined,
  origins: string[],
  granted: string[]
) => [...new Set([...builderRaces(choice, origins), ...granted])];

/**
 * The heritage of one sheet, in any status. `heritage` is null unless it is
 * mixed and the point-based rules are active. `origins` (staff only) asks for
 * the rows of origins just picked and not saved yet; with it the staff gets the
 * rows even when the saved sheet is still another race. `granted` (staff only)
 * adds the races of grants not saved yet. Without `heritage`, the staff still
 * gets the speed it set, which a sheet of any race may carry.
 */
export async function getSheetHeritage(
  id: string,
  actor: IActor,
  origins?: string[],
  granted: string[] = []
): Promise<{
  heritage: ISheetHeritage | null;
  /** Staff only, when `heritage` is null. */
  staffSpeed?: ISpeedSpec | null;
}> {
  // The owner of a sheet is never its staff, even when an admin.
  if (!actor.isStaff && !actor.isOwner) {
    throw new CreationError('Sem permissão para ver esta herança.', 403);
  }
  const sheet = OBJECT_ID.test(id)
    ? await PlayerModel.findById(id)
        .select('raceId raceChoice creation.staffSpeed')
        .lean<{
          raceId?: unknown;
          raceChoice?: ICitizenRaceChoice;
          creation?: Pick<ICreationState, 'staffSpeed'>;
        } | null>()
    : null;
  if (!sheet) throw new CreationError('Ficha não encontrada.', 404);

  const raceId = String(sheet.raceId ?? '');
  const [race] = OBJECT_ID.test(raceId)
    ? await getRaceCatalog({ _id: raceId })
    : [];
  const choice = sheet.raceChoice;
  const hybrid = await loadHybrid(race, choice);
  if (!hybrid) {
    // The staff review builds the mix before the sheet is saved as mixed.
    if (!actor.isStaff) return { heritage: null };
    if (!origins) {
      return {
        heritage: null,
        staffSpeed: sheet.creation?.staffSpeed ?? null,
      };
    }
    return {
      heritage: {
        points: 0,
        spent: 0,
        issues: [],
        traits: [],
        rows: (await getHybridRows(asked(choice, origins, granted))).map(
          toClientRow
        ),
        classified: await getClassifiedRaces(),
        staffSpeed: sheet.creation?.staffSpeed ?? null,
      },
    };
  }

  const staff = actor.isStaff
    ? {
        rows: origins
          ? await getHybridRows(asked(choice, origins, granted))
          : hybrid.book.rows,
        classified: await getClassifiedRaces(),
      }
    : null;
  return {
    heritage: heritageView(
      hybrid.result,
      hybrid.book.rows,
      sheet.creation?.staffSpeed,
      staff
    ),
  };
}
