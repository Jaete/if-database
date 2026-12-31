// Deliberately not 'use server': only the route calls it, after checking who
// is asking; it must never become an action a browser can post to.
import CharacterClassModel from '../db/classes/classes';
import type { IKitEdit } from '../db/classes/class.d';
import type { IClassKit } from '../db/classes/classKit.d';
import ImageModel from '../db/images/images';
import { diffPaths } from '../lib/classDoc';
import {
  applyKitEdits,
  assertEngineText,
  CARD_ART_FIELD,
  CARD_FIELDS,
  cardFieldValue,
  fieldSpec,
  KitEditError,
  matchesDocument,
  parseTarget,
  revertsWith,
  validateKitEdit,
} from '../lib/classKitEdits';
import { revertRefusalOf } from '../lib/classKitEdits/guards';
import { classFields } from '../lib/classPublish';
import { uploadedImageId } from '../lib/imageUrl';

export type TKitEditRequest =
  | { action: 'set'; target: string; field: string; value: unknown }
  | { action: 'revert'; target: string; field: string };

const ATTEMPTS = 4;
/** Card fields an edit of the kit can reach, as paths of the document. */
const DERIVED = [
  'name',
  'hitDie',
  'description',
  'shortDescription',
  'roles',
  'image',
  'proficiencies.armor',
  'proficiencies.weapons',
  'proficiencies.tools',
  'proficiencies.savingThrows',
  'proficiencies.skills',
];

interface IStored {
  _id: unknown;
  edition?: number;
  kit?: IClassKit;
  kitBase?: IClassKit;
  kitEdits?: IKitEdit[];
  kitRev?: number;
  cardImage?: string;
  hpAtFirstLevel?: string;
  hpPerLevel?: string;
  isUnique?: boolean;
  aliases?: string[];
  updatedAt?: Date;
}

interface IWrite {
  set: Record<string, unknown>;
  unset: Record<string, ''>;
}

const at = (object: unknown, path: string) =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) => (value as Record<string, unknown> | undefined)?.[key],
      object
    );

async function checkImage(url: string) {
  const id = uploadedImageId(url);
  if (id && !(await ImageModel.exists({ _id: id }))) {
    throw new KitEditError('A imagem não foi encontrada. Envie de novo.');
  }
}

async function cardWrite(
  stored: IStored,
  request: TKitEditRequest
): Promise<IWrite | null> {
  const { field } = request;
  if (request.action === 'revert') {
    throw new KitEditError(
      field === CARD_ART_FIELD
        ? 'A arte do card não tem original para voltar.'
        : 'Este campo não tem original para voltar.'
    );
  }
  const value = cardFieldValue(field, request.value);
  const current = at(stored, field);
  const empty = field === 'isUnique' ? false : field === 'aliases' ? [] : '';
  if (!diffPaths(current ?? empty, value ?? empty).length) return null;
  if (field === CARD_ART_FIELD && typeof value === 'string') {
    await checkImage(value);
  }
  return value === undefined
    ? { set: {}, unset: { [field]: '' } }
    : { set: { [field]: value }, unset: {} };
}

async function kitWrite(
  stored: IStored & { kit: IClassKit },
  request: TKitEditRequest,
  username: string
): Promise<IWrite | null> {
  const { target, field } = request;
  if (!fieldSpec(request)) {
    throw new KitEditError('Este campo não pode ser editado.');
  }
  const base = stored.kitBase ?? stored.kit;
  const edits = stored.kitEdits ?? [];
  const current = edits.find((e) => e.target === target && e.field === field);
  const others = edits.filter((e) =>
    request.action === 'revert' ? !revertsWith(e, request) : e !== current
  );
  const standing = edits.length ? applyKitEdits(base, edits).kit : base;

  let next = others;
  // An emptied short description goes back to the one the identity implies.
  const clearsSummary =
    request.action === 'set' &&
    field === 'shortDescription' &&
    typeof request.value === 'string' &&
    !request.value.trim();
  if (request.action === 'set' && !clearsSummary) {
    const value = validateKitEdit(base, request, request.value, standing);
    if (current?.value === value) return null;
    const edit = { target, field, value, by: username, at: new Date() };
    if (!matchesDocument(base, edit, others)) {
      if (fieldSpec(request)?.kind === 'image') await checkImage(value);
      next = [...others, edit];
    }
  }
  if (next === others && others.length === edits.length) return null;

  const kit = next.length ? applyKitEdits(base, next).kit : base;
  if (request.action === 'revert' || clearsSummary) {
    assertEngineText(base, standing, kit, request);
  }
  if (request.action === 'revert') {
    for (const edit of edits.filter((e) => revertsWith(e, request))) {
      const parsed = parseTarget(edit.target);
      const refusal =
        parsed &&
        revertRefusalOf(base, standing, kit, { ...parsed, field: edit.field });
      if (refusal) throw new KitEditError(refusal);
    }
  }
  const before = classFields(stored.kit);
  const after = classFields(kit);
  const set: Record<string, unknown> = { kit };
  const unset: Record<string, ''> = {};
  // Only what this edit moves: the rest of the card is left as stored.
  for (const path of DERIVED) {
    const value = at(after, path);
    if (!diffPaths(at(before, path), value).length) continue;
    if (value === undefined) unset[path] = '';
    else set[path] = value;
  }
  if (next.length) Object.assign(set, { kitBase: base, kitEdits: next });
  else Object.assign(unset, { kitBase: '', kitEdits: '' });

  if (typeof set.name === 'string') {
    await assertFreeName(set.name, stored._id);
    // Spell links and requirements find the class by its former names too. A
    // revert drops the screen name instead of keeping it.
    const others = (stored.aliases ?? []).filter((a) => a !== set.name);
    set.aliases =
      request.action === 'revert'
        ? others
        : [...new Set([...others, stored.kit.name])];
  }

  return { set, unset };
}

async function assertFreeName(name: string, id: unknown) {
  if (await CharacterClassModel.exists({ name, _id: { $ne: id } })) {
    throw new KitEditError(`Já existe a classe “${name}”.`);
  }
}

/** Sheets keep a copy of the class name. */
async function renameSheets(id: unknown, name: unknown) {
  if (typeof name !== 'string') return;
  const classId = String(id);
  const { default: CitizenModel } = await import('../db/citizens/citizens');
  const { default: PlayerModel } = await import('../db/players/players');
  await CitizenModel.updateMany({ classId }, { $set: { class: name } });
  await PlayerModel.updateMany({ classId }, { $set: { class: name } });
}

/**
 * Saves or reverts one on-screen edit of a published 2.0 class. Kit, edits and
 * card fields go in a single write, guarded by the revision: when someone else
 * wrote first, everything is read and applied again. The caller checks the
 * permission and connects to the database.
 */
export async function saveClassKitEdit(
  slug: string,
  request: TKitEditRequest,
  username: string
): Promise<void> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const stored = await CharacterClassModel.findOne({ slug })
      .select('+kitBase +kitEdits')
      .lean<IStored>();
    if (!stored) throw new KitEditError('Classe não encontrada.', 404);
    const { kit } = stored;
    if (stored.edition !== 2 || kit?.status !== 'published') {
      throw new KitEditError(
        'Só classes 2.0 publicadas podem ser editadas aqui.',
        409
      );
    }

    const write =
      request.target === 'class' && CARD_FIELDS.includes(request.field)
        ? await cardWrite(stored, request)
        : await kitWrite({ ...stored, kit }, request, username);
    if (!write) return;

    const { matchedCount } = await CharacterClassModel.updateOne(
      {
        _id: stored._id,
        kitRev: stored.kitRev ?? null,
        // A republication without edits does not move `kitRev`.
        updatedAt: stored.updatedAt ?? null,
      },
      {
        $set: { ...write.set, kitRev: (stored.kitRev ?? 0) + 1 },
        ...(Object.keys(write.unset).length ? { $unset: write.unset } : {}),
      },
      { runValidators: true }
    );
    // Replaced art is kept: a backup of `importClassDoc` may still point at it.
    if (matchedCount) return renameSheets(stored._id, write.set.name);
  }
  throw new KitEditError(
    'A classe está sendo alterada por outra pessoa. Tente de novo.',
    409
  );
}
