// Deliberately not 'use server': screens call it from server components, and
// it must never become an action a browser can post to.
import ClassDraftModel from '../db/classDrafts/classDrafts';
import type { IClassDraftData } from '../db/classDrafts/classDraft.d';
import CharacterClassModel from '../db/classes/classes';
import { selectClassView, type IStoredClass } from '../lib/classView/select';
import type { IClassView } from '../lib/classView/types';
import { isClassStaff } from './classViewer';

/**
 * The class as the current reader may see it, ready for the screen (plain
 * JSON), or null. Who is staff comes from the session, never from the caller.
 * `preview` only matters to staff: the draft instead of the published class.
 * The caller connects to the database first.
 */
export async function getClassView(
  slug: string,
  options: { preview?: boolean } = {}
): Promise<IClassView | null> {
  const isStaff = await isClassStaff();
  const [klass, draft] = await Promise.all([
    CharacterClassModel.findOne({ slug })
      // The edit trail is read only for staff.
      .select(
        `-candidate -unparsedSections -contentBlocks${isStaff ? ' +kitBase +kitEdits' : ''}`
      )
      .lean<IStoredClass>(),
    isStaff ? ClassDraftModel.findOne({ slug }).lean<IClassDraftData>() : null,
  ]);
  const view = selectClassView(klass, draft, { isStaff, ...options });
  return view ? (JSON.parse(JSON.stringify(view)) as IClassView) : null;
}

/** The drafts, for the staff's way in from the class list; nobody else. */
export async function getClassDraftLinks(): Promise<
  { name: string; href: string }[]
> {
  if (!(await isClassStaff())) return [];
  const [drafts, classes] = await Promise.all([
    ClassDraftModel.find()
      .select('slug kit.name')
      .sort({ slug: 1 })
      .lean<{ slug: string; kit?: { name?: string } }[]>(),
    CharacterClassModel.find().select('slug').lean<{ slug: string }[]>(),
  ]);
  const published = new Set(classes.map((c) => c.slug));
  return drafts.map((d) => ({
    name: d.kit?.name ?? d.slug,
    href: `/classes/${d.slug}${published.has(d.slug) ? '?rascunho=1' : ''}`,
  }));
}
