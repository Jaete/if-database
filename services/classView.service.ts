// Deliberately not 'use server': screens call it from server components, and
// it must never become an action a browser can post to.
import CharacterClassModel from '../db/classes/classes';
import { LISTED } from '../db/compendium/fields';
import SpellModel from '../db/spells/spells';
import { selectClassView, type IStoredClass } from '../lib/classView/select';
import { spellListOf, type IClassSpellRow } from '../lib/classView/spells';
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
    .lean<IStoredClass & { _id: unknown }>();
  const view = selectClassView(klass, { isStaff });
  if (klass && view?.edition === 2) {
    const spells = await SpellModel.find({
      // Spells open to one archetype alone are not linked to the class.
      $or: [
        { classIds: klass._id },
        {
          access: {
            $elemMatch: { classSlug: slug, archetypeId: { $nin: [null, ''] } },
          },
        },
      ],
      ...(isStaff ? { status: { $ne: 'archived' } } : LISTED),
    })
      // No description: the list only names them, the spell screen reads it.
      .select(
        'name slug circle summary schools school functions mpCost activations activationMode activationVariesBy feature classIds access'
      )
      .lean<IClassSpellRow[]>();
    const list = spellListOf(spells, klass.kit?.casting, {
      classSlug: slug,
      classId: String(klass._id),
      archetypes: klass.kit?.archetypes ?? [],
    });
    if (list) view.lists.push(list);
  }
  return view ? (JSON.parse(JSON.stringify(view)) as IClassView) : null;
}
