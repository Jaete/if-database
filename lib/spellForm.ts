/**
 * The "Escolas" field of the grimoire form. The screens read `schools` and fall
 * back to `school`, the older single text, so the form shows what they show.
 */
import { spellSchools } from '../db/l10n/spells';

interface ISchooled {
  school?: string;
  schools?: string[];
}

/** The record as the form reads it. */
export const withSchools = <T extends ISchooled>(record: T): T => {
  const schools = spellSchools(record);
  return schools.length ? { ...record, schools } : record;
};

/**
 * What emptying the field also has to clear, or the older text would come back
 * on screen. `school` is otherwise never written.
 */
export const clearedSchool = (
  changes: Record<string, unknown>,
  record?: ISchooled
): { school?: string } =>
  Array.isArray(changes.schools) && !changes.schools.length && record?.school
    ? { school: '' }
    : {};
