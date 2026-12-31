/**
 * On-screen edits of a 2.0 class. Pure and safe to import from the client: the
 * field list and validation are the same on both sides. `kit` is always
 * `applyKitEdits(kitBase, kitEdits)`.
 */
import type {
  IClassKit,
  IKitArchetype,
  IKitPower,
} from '../../db/classes/classKit.d';
import { derivedShortDescription } from '../classPublish';
import { asksKnownGeneral, KNOWN_BEGINNER } from '../classRules/options';
import { saveDcWordings, usesArchetypeDc } from '../classRules/saveDc';
import { normalize } from '../gameText/normalize';
import { plainOf } from '../gameText/plain';
import { isImageUrl, uploadedImageId } from '../imageUrl';
import {
  ACTIVATION_FIELDS,
  checkUsage,
  isUsageJsonField,
  parseUsage,
  serializeUsage,
  type TUsageJsonField,
} from './usage';
import { parseTables, tablesError, tablesText } from './tables';
import { bindValue, isBoundField, plainValue, valueFor } from './bound';
import { refusalOf } from './guards';
import {
  applyArchetypeRule,
  applyClassValue,
  applyPowerRule,
  applyToChoice,
  applyToInfo,
  applyToLevel,
  applyToStance,
  archetypeRuleValue,
  assign,
  choiceValue,
  classValue,
  findInfo,
  isSummaryPending,
  levelValue,
  lines,
  powerRuleValue,
  renameStanceTags,
  stanceValue,
} from './pieces';

/**
 * `line`: one line of text. `text`: free text. `paragraphs`: a list, one
 * paragraph per blank-line block. `list`: comma separated. `image`: a URL.
 * `json`: a structure of the "Uso" part (see `./usage`). `tables`: see
 * `./tables`. `lines`: a list, one item per line. `int`: a whole number.
 */
export type TKitFieldKind =
  | 'line'
  | 'text'
  | 'paragraphs'
  | 'list'
  | 'image'
  | 'json'
  | 'tables'
  | 'lines'
  | 'int';

export interface IKitFieldSpec {
  kind: TKitFieldKind;
  required?: boolean;
  /** Longest canonical value. */
  max: number;
  /** `int` only. */
  range?: [number, number];
}

export type TKitTargetType =
  | 'class'
  | 'archetype'
  | 'power'
  | 'info'
  | 'stance'
  | 'level'
  | 'choice';

const image: IKitFieldSpec = { kind: 'image', required: true, max: 2000 };
const name: IKitFieldSpec = { kind: 'line', required: true, max: 120 };
const line: IKitFieldSpec = { kind: 'line', max: 500 };
const text: IKitFieldSpec = { kind: 'text', max: 20000 };
const list: IKitFieldSpec = { kind: 'list', max: 300 };
const json: IKitFieldSpec = { kind: 'json', max: 20000 };
const many: IKitFieldSpec = { kind: 'lines', max: 5000 };
const int = (min: number, max: number): IKitFieldSpec => ({
  kind: 'int',
  max: 3,
  range: [min, max],
});

export const KIT_EDIT_FIELDS: Record<
  TKitTargetType,
  Record<string, IKitFieldSpec>
> = {
  class: {
    name,
    hitDie: { kind: 'line', max: 200 },
    energyDie: { kind: 'line', max: 200 },
    resourceLabel: { kind: 'line', max: 80 },
    archetypeLevel: int(1, 20),
    stanceSwitch: text,
    image,
    presentation: { kind: 'paragraphs', required: true, max: 20000 },
    identity: line,
    roles: list,
    rules: { kind: 'paragraphs', max: 20000 },
    shortDescription: line,
    armor: line,
    weapons: line,
    shields: line,
    attributes: line,
  },
  archetype: {
    name,
    image,
    tagline: line,
    roles: list,
    description: { kind: 'paragraphs', required: true, max: 20000 },
    profile: { kind: 'list', max: 20 },
    profileNote: line,
    dc: { kind: 'line', max: 500 },
    requirement: line,
  },
  info: { value: { kind: 'line', required: true, max: 5000 } },
  stance: { name, summary: { kind: 'text', required: true, max: 5000 } },
  level: {
    proficiencyBonus: int(0, 20),
    techniquePicks: int(0, 10),
    abilityScorePoints: int(0, 20),
    generalTalents: int(0, 10),
    archetypeMilestone: { kind: 'line', max: 3 },
    summary: { kind: 'line', max: 2000 },
  },
  choice: { name, options: many },
  power: {
    level: int(1, 20),
    tags: many,
    requirementText: many,
    repeatable: { kind: 'line', max: 5 },
    name,
    summary: line,
    description: text,
    tables: { kind: 'tables', max: 20000 },
    trigger: line,
    duration: line,
    range: line,
    limitNote: line,
    activationMode: { kind: 'line', max: 3 },
    activationVariesBy: json,
    feature: json,
    activations: json,
    limits: json,
    costs: json,
  },
};

/** Power fields that are one line of text kept under their own name. */
const POWER_LINES = [
  'summary',
  'trigger',
  'duration',
  'range',
  'limitNote',
] as const;

/** Saved straight on the class document, never as an edit of the kit. */
export const CARD_ART_FIELD = 'cardImage';

/**
 * The only class fields written straight on the document: the kit does not
 * carry them and a republication keeps what is stored. No trail, no revert.
 */
export const CARD_FIELDS: readonly string[] = [
  CARD_ART_FIELD,
  'hpAtFirstLevel',
  'hpPerLevel',
  'isUnique',
  'aliases',
];

export const PROFICIENCY_LABELS: Record<string, string> = {
  armor: 'Proficiências em armaduras',
  weapons: 'Proficiências em armas',
  shields: 'Proficiências em escudos',
};

/** Fact rows edited as fields of the class: one may have to be created. */
export const ROW_FIELDS: Record<string, string> = {
  ...PROFICIENCY_LABELS,
  attributes: 'Atributos',
};

export interface IKitEditKey {
  target: string;
  field: string;
}

export interface IKitEditValue extends IKitEditKey {
  value: string;
}

export class KitEditError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
    this.name = 'KitEditError';
  }
}

export function parseTarget(
  target: string
): { type: TKitTargetType; id: string } | null {
  if (target === 'class') return { type: 'class', id: '' };
  const match = /^(archetype|power|info|stance|level|choice):(.+)$/.exec(
    target
  );
  return match ? { type: match[1] as TKitTargetType, id: match[2] } : null;
}

export function fieldSpec({ target, field }: IKitEditKey) {
  const parsed = parseTarget(target);
  if (!parsed || !Object.hasOwn(KIT_EDIT_FIELDS[parsed.type], field)) {
    return null;
  }
  return KIT_EDIT_FIELDS[parsed.type][field];
}

export const isActivationField = ({ target, field }: IKitEditKey) =>
  target.startsWith('power:') &&
  (ACTIVATION_FIELDS as readonly string[]).includes(field);

/**
 * Whether going back to the document on `key` also drops `edit`: the activation
 * goes back whole, or the screen would show a mix nobody chose.
 */
export const revertsWith = (edit: IKitEditKey, key: IKitEditKey) =>
  edit.target === key.target &&
  (edit.field === key.field ||
    (isActivationField(key) && isActivationField(edit)));

const paragraphs = (value: string) =>
  value
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

const items = (value: string) =>
  value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

/** The one stored form of a value, so that equal edits compare equal. */
function canonical(kind: TKitFieldKind, raw: string): string {
  const value = raw.replace(/\r\n?/g, '\n');
  if (kind === 'paragraphs') return paragraphs(value).join('\n\n');
  if (kind === 'list') return items(value).join(', ');
  if (kind === 'line') return value.replace(/\s*\n\s*/g, ' ').trim();
  if (kind === 'tables') return tablesText(parseTables(value));
  if (kind === 'lines') return lines(value).join('\n');
  // Not a number stays as typed, for validation to refuse.
  if (kind === 'int') {
    const digits = value.trim();
    return /^\d+$/.test(digits) ? String(Number(digits)) : digits;
  }
  return value.trim();
}

const findArchetype = (kit: IClassKit, id: string) =>
  kit.archetypes.find((a) => a.id === id);
const findPower = (kit: IClassKit, id: string) =>
  kit.powers.find((p) => p.id === id);
const findStance = (kit: IClassKit, id: string) =>
  kit.stances.find((s) => s.id === id);
const findLevel = (kit: IClassKit, id: string) =>
  kit.progression.find((l) => String(l.level) === id);
const findChoice = (kit: IClassKit, id: string) =>
  kit.choiceSets.find((c) => c.id === id);

const PIECES = {
  archetype: findArchetype,
  power: findPower,
  // Proficiency and attribute rows are edited as fields of the class.
  info: (kit: IClassKit, id: string) =>
    Object.values(ROW_FIELDS).includes(id) ? undefined : findInfo(kit, id),
  stance: findStance,
  level: findLevel,
  choice: findChoice,
};

/** The piece is there and, for a list, still has the entries that were edited. */
export const appliesTo = (kit: IClassKit, edit: IKitEditValue) =>
  targetExists(kit, edit.target) && valueFor(kit, edit, edit.value) !== null;

export function targetExists(kit: IClassKit, target: string): boolean {
  const parsed = parseTarget(target);
  if (!parsed) return false;
  if (parsed.type === 'class') return true;
  return !!PIECES[parsed.type](kit, parsed.id);
}

/** Markers of the text that point at no table of the piece. */
export function missingTables(
  kit: IClassKit,
  target: string,
  value: string
): string[] {
  const parsed = parseTarget(target);
  const count =
    parsed?.type === 'power'
      ? (findPower(kit, parsed.id)?.tables?.length ?? 0)
      : 0;
  return [...value.matchAll(/\[\[tabela:(\d+)\]\]/g)]
    .filter((m) => Number(m[1]) >= count)
    .map((m) => m[0]);
}

const ANATOMY_TAGS = ['anatomia', 'armas naturais'];

const KNOWN_PHRASE = 'escolha uma técnica ativa iniciante conhecida';

const KNOWN_GENERAL_PHRASE = 'escolha uma técnica geral conhecida';

const quoted = (list: string[]) =>
  [...new Set(list)].map((t) => `“${t}”`).join(', ');

/** The sheet matches race warnings to a piece by the start `name:`. */
function assertName(next: IClassKit, piece: IKitPower | IKitArchetype) {
  const racial = (p: IKitPower | IKitArchetype) =>
    !!p.requires?.some((r) => r.kind === 'race');
  const clash = [...next.powers, ...next.archetypes].find(
    (other) =>
      other !== piece &&
      (racial(other) || racial(piece)) &&
      (other.name === piece.name ||
        other.name.startsWith(`${piece.name}:`) ||
        piece.name.startsWith(`${other.name}:`))
  );
  if (clash) {
    throw new KitEditError(
      `Este nome se confunde com “${clash.name}” nas exigências de raça. Escolha outro.`
    );
  }
}

/**
 * The sheet reads some rules from the wording itself; an edit may not change
 * what it concludes. `current` is the kit as it stands and `next` the kit the
 * write would leave. Going back to what the published `base` concludes is
 * always allowed.
 */
export function assertEngineText(
  base: IClassKit,
  current: IClassKit,
  next: IClassKit,
  { target, field }: IKitEditKey
): void {
  const parsed = parseTarget(target);
  if (!parsed || (parsed.type !== 'power' && parsed.type !== 'archetype')) {
    return;
  }
  const find = parsed.type === 'power' ? findPower : findArchetype;
  const [original, before, after] = [base, current, next].map((kit) =>
    find(kit, parsed.id)
  );
  if (!original || !before || !after) return;
  if (field === 'name') {
    if (after.name !== before.name) assertName(next, after);
    return;
  }
  if (parsed.type !== 'power') return;
  const [from, was, to] = [original, before, after] as IKitPower[];
  const changes = (read: (power: IKitPower) => boolean) =>
    read(to) !== read(was) && read(to) !== read(from);

  const anatomy = (power: IKitPower) =>
    power.tags.some((t) => ANATOMY_TAGS.includes(t.toLowerCase()));
  if (field === 'tags' && changes(anatomy)) {
    throw new KitEditError(
      anatomy(was)
        ? 'Mantenha a palavra-chave de anatomia: é por ela que a ficha confere a raça.'
        : 'Não acrescente “Anatomia” nem “Armas Naturais”: a ficha passaria a conferir a raça.'
    );
  }

  const asks = (power: IKitPower) =>
    KNOWN_BEGINNER.test(plainOf(power.description));
  if (field === 'description' && changes(asks)) {
    throw new KitEditError(
      asks(was)
        ? `Mantenha na descrição o trecho “${KNOWN_PHRASE}”: é por ele que a ficha oferece essa escolha.`
        : `Não acrescente o trecho “${KNOWN_PHRASE}”: a ficha passaria a exigir essa escolha.`
    );
  }

  const readsKnownGeneral = next.choiceSets.some(
    (c) => c.freeText && c.powerId === to.id
  );
  if (
    readsKnownGeneral &&
    ['summary', 'description'].includes(field) &&
    changes(asksKnownGeneral)
  ) {
    throw new KitEditError(
      asksKnownGeneral(was)
        ? `Mantenha no texto o trecho “${KNOWN_GENERAL_PHRASE}”: é por ele que a ficha oferece essa escolha.`
        : `Não acrescente o trecho “${KNOWN_GENERAL_PHRASE}”: a ficha passaria a exigir essa escolha.`
    );
  }

  const dc = next.archetypes.find((a) => a.id === to.archetypeId)?.dc;
  if (to.origin === 'general' || !dc) return;
  const uses = (power: IKitPower) => usesArchetypeDc(power, dc);
  if (['summary', 'description', 'tables'].includes(field) && changes(uses)) {
    const old = saveDcWordings(was);
    const now = saveDcWordings(to);
    const removed = old.filter((w) => !now.includes(w));
    const added = now.filter((w) => !old.includes(w));
    throw new KitEditError(
      [
        `Com este texto a ficha ${uses(was) ? 'deixaria de' : 'passaria a'} mostrar a CD do arquétipo.`,
        removed.length ? `Mantenha o trecho ${quoted(removed)}.` : '',
        added.length ? `Não acrescente o trecho ${quoted(added)}.` : '',
      ]
        .filter(Boolean)
        .join(' ')
    );
  }
}

/**
 * Checks a value about to be saved against the published kit and returns its
 * canonical form. `current` is the kit with the edits already saved. Card art
 * is checked by the service.
 */
export function validateKitEdit(
  base: IClassKit,
  key: IKitEditKey,
  raw: unknown,
  current: IClassKit = base
): string {
  const spec = fieldSpec(key);
  if (!spec) throw new KitEditError('Este campo não pode ser editado.');
  if (!targetExists(base, key.target)) {
    throw new KitEditError('Esta peça não existe mais na classe.', 404);
  }
  if (typeof raw !== 'string') throw new KitEditError('Valor inválido.');
  // Pasted text is cleaned here and not in `canonical`, which also compares
  // stored edits with a republished document.
  const formatted = spec.kind === 'text' || spec.kind === 'paragraphs';
  let value = canonical(spec.kind, formatted ? normalize(raw) : raw);
  if (spec.kind === 'json' && isUsageJsonField(key.field)) {
    if (raw.length > spec.max) {
      throw new KitEditError(`Texto longo demais (máximo ${spec.max}).`);
    }
    const checked = checkUsage(key.field, raw);
    if ('error' in checked) throw new KitEditError(checked.error);
    value = checked.value;
  }
  if (spec.required && !value) {
    throw new KitEditError('Este campo não pode ficar vazio.');
  }
  if (value.length > spec.max) {
    throw new KitEditError(`Texto longo demais (máximo ${spec.max}).`);
  }
  if (spec.kind === 'int' && value) {
    const [min, max] = spec.range!;
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
      throw new KitEditError(`Escreva um número de ${min} a ${max}.`);
    }
  }
  if (key.field === 'archetypeMilestone' && !['sim', 'nao'].includes(value)) {
    throw new KitEditError('Valor inválido.');
  }
  if (spec.kind === 'image' && !isImageUrl(value)) {
    throw new KitEditError('Imagem inválida.');
  }
  if (key.field === 'activationMode' && !['', 'or', 'and'].includes(value)) {
    throw new KitEditError('Valor inválido.');
  }
  if (spec.kind === 'tables') {
    const wrong = tablesError(parseTables(raw));
    if (wrong) throw new KitEditError(wrong);
  }
  const missing =
    spec.kind === 'json' || spec.kind === 'tables'
      ? []
      : missingTables(current, key.target, value);
  if (missing.length) {
    throw new KitEditError(`Não existe tabela para ${missing.join(', ')}.`);
  }
  // `;` separates the names in `progression.baseAbilities`.
  if (
    key.field === 'name' &&
    key.target.startsWith('power:') &&
    value.includes(';')
  ) {
    throw new KitEditError('O nome não pode ter ponto e vírgula (;).');
  }
  const applied = isBoundField(key) ? bindValue(current, key, value) : value;
  const next = applyKitEdits(current, [{ ...key, value: applied }]).kit;
  if (spec.kind === 'tables') {
    const text = documentValue(next, { ...key, field: 'description' });
    const left = missingTables(next, key.target, text);
    if (left.length) {
      throw new KitEditError(
        `A descrição ainda mostra ${left.join(', ')}. Tire esse trecho dela antes de remover a tabela.`
      );
    }
  }
  const refusal = refusalOf(
    current,
    next,
    { ...parseTarget(key.target)!, field: key.field },
    value
  );
  if (refusal) throw new KitEditError(refusal);
  assertEngineText(base, current, next, key);
  return isBoundField(key) ? bindValue(base, key, value) : value;
}

/**
 * The stored form of a card-only field; `undefined` removes it from the
 * document.
 */
export function cardFieldValue(
  field: string,
  raw: unknown
): string | string[] | boolean | undefined {
  if (!CARD_FIELDS.includes(field)) {
    throw new KitEditError('Este campo não pode ser editado.');
  }
  if (typeof raw !== 'string') throw new KitEditError('Valor inválido.');
  if (field === CARD_ART_FIELD) {
    if (raw && !isImageUrl(raw)) throw new KitEditError('Imagem inválida.');
    return raw || undefined;
  }
  if (field === 'isUnique') {
    if (raw !== 'sim' && raw !== 'nao') {
      throw new KitEditError('Valor inválido.');
    }
    return raw === 'sim';
  }
  const kind = field === 'aliases' ? 'list' : 'line';
  const value = canonical(kind, raw);
  const max = field === 'aliases' ? list.max : line.max;
  if (value.length > max) {
    throw new KitEditError(`Texto longo demais (máximo ${max}).`);
  }
  if (field === 'aliases') return [...new Set(items(value))];
  return value || undefined;
}

/** What the kit says in this field, in the canonical form of a value. */
export function documentValue(kit: IClassKit, key: IKitEditKey): string {
  const parsed = parseTarget(key.target);
  if (!parsed) return '';
  if (parsed.type === 'info') {
    return findInfo(kit, parsed.id)?.value ?? '';
  }
  if (parsed.type === 'stance') {
    const stance = findStance(kit, parsed.id);
    return stance ? stanceValue(stance, key.field) : '';
  }
  if (parsed.type === 'level') {
    const row = findLevel(kit, parsed.id);
    return row ? levelValue(row, key.field) : '';
  }
  if (parsed.type === 'choice') {
    const set = findChoice(kit, parsed.id);
    return set ? choiceValue(set, key.field) : '';
  }
  if (parsed.type === 'class') {
    const own = classValue(kit, key.field);
    if (own !== null) return own;
    switch (key.field) {
      case 'image':
        return kit.image?.url ?? '';
      case 'presentation':
        return kit.description.join('\n\n');
      case 'identity':
        return kit.identity ?? '';
      case 'roles':
        return kit.roles.join(', ');
      case 'rules':
        return kit.sharedRules.join('\n\n');
      case 'shortDescription':
        return kit.shortDescription ?? derivedShortDescription(kit) ?? '';
      default:
        return (
          kit.info.find((i) => i.label === ROW_FIELDS[key.field])?.value ?? ''
        );
    }
  }
  if (parsed.type === 'archetype') {
    const piece = findArchetype(kit, parsed.id);
    if (!piece) return '';
    const rule = archetypeRuleValue(kit, piece, key.field);
    if (rule !== null) return rule;
    switch (key.field) {
      case 'name':
        return piece.name;
      case 'image':
        return piece.image?.url ?? '';
      case 'tagline':
        return piece.quote ?? '';
      case 'roles':
        return piece.roles.join(', ');
      default:
        return piece.description.join('\n\n');
    }
  }
  const power = findPower(kit, parsed.id);
  if (!power) return '';
  if (isUsageJsonField(key.field)) return documentUsage(power, key.field);
  const rule = powerRuleValue(power, key.field);
  if (rule !== null) return rule;
  if (key.field === 'name') return power.name;
  if (key.field === 'activationMode') return power.activationMode ?? '';
  if (key.field === 'tables') return tablesText(power.tables);
  const line = POWER_LINES.find((f) => f === key.field);
  return (line ? power[line] : power.description) ?? '';
}

function documentUsage(power: IKitPower, field: TUsageJsonField): string {
  try {
    return serializeUsage(field, power[field]);
  } catch {
    // A document value out of shape still reads, and differs from any edit.
    return JSON.stringify(power[field]);
  }
}

/**
 * The edit says nothing the document does not already say. `edits` are the
 * other ones standing with it: the card text derives from the edited identity.
 */
export function matchesDocument(
  base: IClassKit,
  edit: IKitEditValue,
  edits: readonly IKitEditValue[] = []
): boolean {
  const others = edits.filter(
    (e) => e.target !== edit.target || e.field !== edit.field
  );
  const kit = others.length ? applyKitEdits(base, others).kit : base;
  const spec = fieldSpec(edit);
  if (!spec || !targetExists(kit, edit.target)) return false;
  // A value still to be checked is settled by the edit, even if unchanged.
  const parsed = parseTarget(edit.target)!;
  const label =
    parsed.type === 'class'
      ? ROW_FIELDS[edit.field]
      : parsed.type === 'info'
        ? parsed.id
        : undefined;
  if (label && findInfo(kit, label)?.pending.length) return false;
  if (
    parsed.type === 'level' &&
    edit.field === 'summary' &&
    findLevel(kit, parsed.id)?.pending.some(isSummaryPending)
  ) {
    return false;
  }
  // A list the document caught up with reads the same, whatever its entries.
  const value = isBoundField(edit)
    ? (valueFor(kit, edit, edit.value) ?? plainValue(edit, edit.value))
    : edit.value;
  return canonical(spec.kind, documentValue(kit, edit)) === value;
}

const newImage = (
  url: string,
  previous: IKitArchetype['image'],
  alt: string
): NonNullable<IKitArchetype['image']> => {
  const imageId = uploadedImageId(url);
  return {
    sourceUrl: url,
    url,
    ...(imageId ? { imageId } : {}),
    alt: previous?.alt ?? alt,
  };
};

function applyToClass(kit: IClassKit, field: string, value: string) {
  switch (field) {
    case 'image':
      kit.image = newImage(value, kit.image, kit.name);
      break;
    case 'presentation':
      kit.description = paragraphs(value);
      break;
    case 'identity':
      assign(kit, 'identity', value);
      break;
    case 'roles':
      kit.roles = items(value);
      break;
    case 'rules':
      kit.sharedRules = paragraphs(value);
      break;
    case 'shortDescription':
      assign(kit, 'shortDescription', value);
      break;
    default: {
      const label = ROW_FIELDS[field];
      if (!label) return applyClassValue(kit, field, value);
      const at = kit.info.findIndex((i) => i.label === label);
      const entry = { label, value, pending: [] };
      if (!value) {
        if (at >= 0) kit.info.splice(at, 1);
      } else if (at >= 0) kit.info[at] = entry;
      else kit.info.push(entry);
    }
  }
}

function applyToArchetype(
  kit: IClassKit,
  piece: IKitArchetype,
  field: string,
  value: string
) {
  switch (field) {
    case 'name':
      piece.name = value;
      break;
    case 'image':
      piece.image = newImage(value, piece.image, piece.name);
      break;
    case 'tagline':
      assign(piece, 'quote', value);
      break;
    case 'roles':
      piece.roles = items(value);
      break;
    case 'description':
      piece.description = paragraphs(value);
      break;
    default:
      applyArchetypeRule(kit, piece, field, value);
  }
}

function applyToPower(piece: IKitPower, field: string, value: string) {
  const line = POWER_LINES.find((f) => f === field);
  if (applyPowerRule(piece, field, value)) return;
  if (field === 'name') piece.name = value;
  else if (field === 'description') piece.description = value;
  else if (field === 'tables') {
    const tables = parseTables(value);
    if (tables.length) piece.tables = tables;
    else delete piece.tables;
  } else if (line) assign(piece, line, value);
  else if (field === 'activationMode') {
    assign(piece, 'activationMode', value);
  } else if (field === 'costs') {
    piece.costs = parseUsage<IKitPower['costs']>(value) ?? [];
  } else if (isUsageJsonField(field)) {
    const data = parseUsage<unknown>(value);
    if (data === undefined) delete piece[field];
    else Object.assign(piece, { [field]: data });
  }
}

/**
 * A level's text lists its base abilities by name, so a rename goes there too,
 * and an ability moved to another level leaves it. All changes are read from
 * the base at once: swapping two names works.
 */
function relist(base: IClassKit, kit: IClassKit) {
  for (const level of kit.progression) {
    if (!level.baseAbilities) continue;
    /** By old name; null when it is no longer of this level. */
    const changed = new Map<string, string | null>();
    for (const before of base.powers) {
      if (before.origin !== 'base' || before.level !== level.level) continue;
      const after = findPower(kit, before.id);
      if (!after) continue;
      if (after.level !== before.level) changed.set(before.name, null);
      else if (after.name !== before.name) {
        changed.set(before.name, after.name);
      }
    }
    if (!changed.size) continue;
    const text = level.baseAbilities
      .split(';')
      .flatMap((part) => {
        const next = changed.get(part.trim());
        if (next === null) return [];
        return [next ? part.replace(part.trim(), () => next) : part];
      })
      .join(';')
      .trim();
    assign(level, 'baseAbilities', text);
  }
}

/**
 * The published kit with the edits on top. Edits whose piece or field is gone
 * come back as `orphans`, untouched. Neither argument is changed.
 */
export function applyKitEdits<E extends IKitEditValue>(
  base: IClassKit,
  edits: readonly E[]
): { kit: IClassKit; orphans: E[] } {
  const kit = JSON.parse(JSON.stringify(base)) as IClassKit;
  const orphans: E[] = [];
  for (const edit of edits) {
    const parsed = parseTarget(edit.target);
    const value =
      parsed && fieldSpec(edit) && targetExists(kit, edit.target)
        ? valueFor(kit, edit, edit.value)
        : null;
    if (!parsed || value === null) {
      orphans.push(edit);
    } else if (parsed.type === 'class') {
      applyToClass(kit, edit.field, value);
    } else if (parsed.type === 'archetype') {
      const piece = findArchetype(kit, parsed.id)!;
      applyToArchetype(kit, piece, edit.field, value);
    } else if (parsed.type === 'power') {
      applyToPower(findPower(kit, parsed.id)!, edit.field, value);
    } else if (parsed.type === 'info') {
      applyToInfo(kit, parsed.id, value);
    } else if (parsed.type === 'stance') {
      applyToStance(findStance(kit, parsed.id)!, edit.field, value);
    } else if (parsed.type === 'level') {
      applyToLevel(findLevel(kit, parsed.id)!, edit.field, value);
    } else {
      applyToChoice(findChoice(kit, parsed.id)!, edit.field, value);
    }
  }
  relist(base, kit);
  renameStanceTags(base, kit);
  return { kit, orphans };
}

export type TKitEditFate = 'kept' | 'changed' | 'same' | 'orphan';

export interface IKitEditReport<E> {
  edit: E;
  fate: TKitEditFate;
  /** What the previous and the new document say in this field. */
  before: string;
  after: string;
}

/**
 * What a republication does to each edit: `changed` means the document changed
 * the field (the edit still wins), `same` that the document now says it too
 * (the edit is dropped), `orphan` that the piece is gone (kept, not applied).
 */
export function classifyKitEdits<E extends IKitEditValue>(
  oldBase: IClassKit,
  newBase: IClassKit,
  edits: readonly E[]
): IKitEditReport<E>[] {
  return edits.map((edit) => {
    const before = documentValue(oldBase, edit);
    const after = documentValue(newBase, edit);
    const fate: TKitEditFate = !targetExists(newBase, edit.target)
      ? 'orphan'
      : matchesDocument(newBase, edit, edits)
        ? 'same'
        : !appliesTo(newBase, edit)
          ? 'orphan'
          : before !== after
            ? 'changed'
            : 'kept';
    return { edit, fate, before, after };
  });
}
