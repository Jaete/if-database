// Deliberately not 'use server': screens call it from server components, and
// it must never become an action a browser can post to.
import CharacterClassModel from '../db/classes/classes';
import { selectClassView, type IStoredClass } from '../lib/classView/select';
import type { IClassView } from '../lib/classView/types';
import { isClassStaff } from './classViewer';

/**
 * The class as the current reader may see it, ready for the screen (plain
 * JSON), or null. Who is staff comes from the session, never from the caller.
 * The caller connects to the database first.
 */
export async function getClassView(slug: string): Promise<IClassView | null> {
  const isStaff = await isClassStaff();
  const klass = await CharacterClassModel.findOne({ slug })
    // The edit trail is read only for staff.
    .select(
      `-candidate -unparsedSections -contentBlocks${isStaff ? ' +kitBase +kitEdits' : ''}`
    )
    .lean<IStoredClass>();
  const view = selectClassView(klass, { isStaff });
  return view ? (JSON.parse(JSON.stringify(view)) as IClassView) : null;
}
