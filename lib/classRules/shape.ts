/** The sheet and the picks arrive from outside: check types before reading. */

import { MAX_LEVEL } from '../xp';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isLevel = (value: unknown) =>
  Number.isInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= MAX_LEVEL;

export const isTechniquePick = (value: unknown) =>
  isObject(value) &&
  isLevel(value.slotLevel) &&
  typeof value.powerId === 'string' &&
  (value.option === undefined || typeof value.option === 'string');

export function shapeErrors(sheet: unknown): string[] {
  if (!isObject(sheet)) return ['Ficha inválida.'];
  const { level, race, archetype, techniques, choices } = sheet;
  const errors: string[] = [];
  if (!isLevel(level)) errors.push('Nível da ficha inválido.');
  if (!isObject(race)) errors.push('Raça da ficha inválida.');
  if (
    archetype !== undefined &&
    !(
      isObject(archetype) &&
      typeof archetype.id === 'string' &&
      isLevel(archetype.chosenAtLevel)
    )
  ) {
    errors.push('Arquétipo da ficha inválido.');
  }
  if (
    !Array.isArray(techniques) ||
    !Array.from(techniques).every(
      (t) => isTechniquePick(t) && isLevel(t.acquiredAtLevel)
    )
  ) {
    errors.push('Lista de técnicas inválida.');
  }
  if (
    !Array.isArray(choices) ||
    !Array.from(choices).every(
      (c) =>
        isObject(c) &&
        typeof c.setId === 'string' &&
        typeof c.optionId === 'string'
    )
  ) {
    errors.push('Lista de escolhas inválida.');
  }
  return errors;
}
