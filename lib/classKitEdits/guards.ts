/**
 * What an edit must keep for the sheet to go on reading the class. Rules of
 * the game are not checked: staff may say anything the sheet can still read.
 */
import { SKILL_NAMES } from '../creation';
import type { IClassKit } from '../../db/classes/classKit.d';
import { hitDieSides } from '../classRules/hp';
import { ATTRIBUTE_LABELS } from '../levelUp';
import { lines, writtenRequirements } from './pieces';

const ABBREVIATIONS = Object.values(ATTRIBUTE_LABELS).map(([abbr]) => abbr);
/** A DC line the sheet can turn into a number: abbreviations in capitals. */
const DC_ATTRIBUTE = new RegExp(`\\b(?:${ABBREVIATIONS.join('|')})\\b`);
const readableDc = (dc: string) =>
  DC_ATTRIBUTE.test(dc) || /energ[ée]tic/i.test(dc);

const chi = (kit: IClassKit) =>
  /chi/i.test(`${kit.energyDie ?? ''} ${kit.resourceLabel ?? ''}`);

const CHI_REFUSAL =
  'Mantenha “Chi” no dado ou no recurso: é por ele que a ficha conta os PC.';
const CHI_FIELDS = ['energyDie', 'resourceLabel'];

const stanceClash = (kit: IClassKit, id: string, name: string) =>
  kit.stances.some((s) => s.id !== id && s.name === name)
    ? `Já existe a postura “${name}”.`
    : null;

/**
 * What going back to the document may not break, beside the edits that stay.
 * The document itself is always allowed.
 */
export function revertRefusalOf(
  base: IClassKit,
  current: IClassKit,
  next: IClassKit,
  { type, id, field }: { type: string; id: string; field: string }
): string | null {
  if (type === 'class' && CHI_FIELDS.includes(field)) {
    if (chi(base) && chi(current) && !chi(next)) return CHI_REFUSAL;
  }
  if (type === 'stance' && field === 'name') {
    const name = next.stances.find((s) => s.id === id)?.name;
    if (name && current.stances.find((s) => s.id === id)?.name !== name) {
      return stanceClash(next, id, name);
    }
  }
  return null;
}

/** The wording to show when `value` cannot replace what `current` says. */
export function refusalOf(
  current: IClassKit,
  next: IClassKit,
  { type, id, field }: { type: string; id: string; field: string },
  value: string
): string | null {
  if (type === 'class') {
    if (field === 'hitDie' && !hitDieSides(value)) {
      return 'Escreva o dado como “d8”.';
    }
    if (field === 'energyDie' && hitDieSides(current.energyDie)) {
      if (!hitDieSides(value)) return 'Escreva o dado como “d8”.';
    }
    if (CHI_FIELDS.includes(field) && chi(current) && !chi(next)) {
      return CHI_REFUSAL;
    }
    if (field === 'stanceSwitch' && !value && current.stanceSwitch) {
      return 'Este campo não pode ficar vazio.';
    }
  }
  if (type === 'stance' && field === 'name') {
    return stanceClash(next, id, value);
  }
  if (type === 'archetype' && field === 'dc') {
    const was = current.archetypes.find((a) => a.id === id)?.dc;
    if (was && readableDc(was) && !readableDc(value)) {
      return `Mantenha um atributo (${ABBREVIATIONS.join(', ')}) na CD: é por ele que a ficha calcula o número.`;
    }
  }
  if (type === 'archetype' && field === 'profile' && value) {
    if (!/^[1-5](, [1-5]){4}$/.test(value)) {
      return 'Escreva cinco notas de 1 a 5, separadas por vírgula.';
    }
  }
  if (type === 'power') {
    const power = current.powers.find((p) => p.id === id);
    if (!power) return null;
    if (field === 'level' && !value && power.level !== undefined) {
      return 'Este campo não pode ficar vazio.';
    }
    if (
      field === 'requirementText' &&
      lines(value).length !== lines(writtenRequirements(power)).length
    ) {
      return 'Mantenha uma linha para cada requisito escrito.';
    }
    if (field === 'repeatable' && !['', 'sim', 'outra'].includes(value)) {
      return 'Valor inválido.';
    }
  }
  if (type === 'choice' && field === 'options') {
    const set = current.choiceSets.find((c) => c.id === id);
    if (!set) return null;
    const names = lines(value);
    const old = set.options.map((o) => o.name);
    if (names.length !== old.length) {
      return `São ${old.length} opções: escreva uma por linha, na mesma ordem.`;
    }
    if (new Set(names).size !== names.length) {
      return 'Há opções repetidas.';
    }
    const changed = names.filter((name, i) => name !== old[i]);
    // The sheet reads the attribute, or the skill, from the name itself.
    if (old.every((name) => ABBREVIATIONS.includes(name))) {
      if (changed.some((name) => !ABBREVIATIONS.includes(name))) {
        return `As opções são atributos: ${ABBREVIATIONS.join(', ')}.`;
      }
      // It counts by the id and shows the name: the two must agree.
      const crossed = set.options.findIndex(
        ({ id: option }, i) =>
          names[i] !== old[i] && names[i].toLowerCase() !== option
      );
      if (crossed >= 0) {
        return `A opção “${old[crossed]}” não pode virar “${names[crossed]}”: a ficha continuaria calculando pela original.`;
      }
    }
    const unknown = set.grantsSkill
      ? changed.filter((name) => !SKILL_NAMES.includes(name))
      : [];
    if (unknown.length) {
      return `As opções são perícias; não existe “${unknown[0]}”.`;
    }
  }
  return null;
}
