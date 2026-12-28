/**
 * From what the class screen shows to what the kit edit route takes. Pure:
 * used by `ClassKitEditor` in the browser and tested in node.
 */
import { repertoireOf } from '../classView/screen';
import type { IClassView } from '../classView/types';
import { parseTarget, PROFICIENCY_LABELS, type IKitEditKey } from '.';
import { tablesText } from './tables';
import { usageValues } from './usageForm';

export type TFormValues = Record<string, string>;

export interface IFieldChange {
  field: string;
  value: string;
}

/** `scope` and `index` as in `IRepItem`. */
export function powerTarget(
  view: IClassView,
  scope: string,
  index: number
): string | null {
  const item = repertoireOf(view).find(
    (i) => i.scope === scope && i.index === index
  );
  return item ? `power:${item.power.id}` : null;
}

export function archetypeTarget(
  view: IClassView,
  index: number
): string | null {
  const archetype = view.archetypes[index];
  return archetype ? `archetype:${archetype.id}` : null;
}

function classValues(view: IClassView): TFormValues {
  const { header, staff } = view;
  const proficiency = (field: string) =>
    header.proficiencies.find((p) => p.label === PROFICIENCY_LABELS[field])
      ?.value ?? '';
  return {
    image: header.image?.url ?? '',
    cardImage: staff?.cardImage ?? '',
    roles: header.roles.join(', '),
    identity: header.tagline ?? '',
    shortDescription: staff?.shortDescription ?? '',
    presentation: header.presentation.join('\n\n'),
    rules: view.sharedRules.join('\n\n'),
    armor: proficiency('armor'),
    weapons: proficiency('weapons'),
    shields: proficiency('shields'),
    hpAtFirstLevel: staff?.hpAtFirstLevel ?? '',
    hpPerLevel: staff?.hpPerLevel ?? '',
    isUnique: header.isUnique ? 'sim' : 'nao',
    aliases: (staff?.aliases ?? []).join(', '),
  };
}

/** The current values of a target, or null when the view has no such piece. */
export function targetValues(
  view: IClassView,
  target: string
): TFormValues | null {
  const parsed = parseTarget(target);
  if (!parsed) return null;
  if (parsed.type === 'class') return classValues(view);
  if (parsed.type === 'archetype') {
    const a = view.archetypes.find((x) => x.id === parsed.id);
    return a
      ? {
          name: a.name,
          image: a.image?.url ?? '',
          tagline: a.quote ?? '',
          roles: a.roles.join(', '),
          description: a.description.join('\n\n'),
        }
      : null;
  }
  const power = repertoireOf(view).find((i) => i.power.id === parsed.id)?.power;
  return power
    ? {
        name: power.name,
        summary: power.summary ?? '',
        description: power.description,
        tables: tablesText(power.tables),
        ...usageValues(power),
      }
    : null;
}

const same = (value = '') => value.replace(/\r\n?/g, '\n').trim();

/** Only what the form changed from what it opened with. */
export const changedFields = (
  opened: TFormValues,
  submitted: TFormValues
): IFieldChange[] =>
  Object.keys(submitted)
    .filter((field) => same(submitted[field]) !== same(opened[field]))
    .map((field) => ({ field, value: submitted[field] }));

/**
 * One write at a time. A refused field is tried again after the others went
 * through, since a rule may hold only for the two of them together. `send`
 * returns the server's message, or null when saved.
 */
export async function saveFields(
  changes: readonly IFieldChange[],
  send: (change: IFieldChange) => Promise<string | null>
): Promise<{ saved: IFieldChange[]; error?: string }> {
  const saved: IFieldChange[] = [];
  let pending = [...changes];
  let error: string | undefined;
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    error = undefined;
    const refused: IFieldChange[] = [];
    for (const change of pending) {
      const message = await send(change);
      if (message === null) {
        saved.push(change);
        progress = true;
      } else {
        error ??= message;
        refused.push(change);
      }
    }
    pending = refused;
  }
  return { saved, ...(error ? { error } : {}) };
}

const FIELD_LABELS: Record<string, string> = {
  image: 'Imagem',
  presentation: 'Apresentação',
  identity: 'Frase de identidade',
  roles: 'Papéis',
  rules: 'Regras da classe',
  shortDescription: 'Descrição curta',
  armor: 'Armaduras',
  weapons: 'Armas',
  shields: 'Escudos',
  name: 'Nome',
  tagline: 'Citação',
  description: 'Descrição',
  summary: 'Resumo',
  tables: 'Tabelas',
  trigger: 'Gatilho',
  duration: 'Duração',
  range: 'Alcance',
  limitNote: 'Nota de limite',
  activationMode: 'Como as ativações se juntam',
  activationVariesBy: 'Varia conforme',
  feature: 'Característica',
  activations: 'Ativações',
  limits: 'Limites',
  costs: 'Custos',
};

/** "Piece · Field" for the list of edits; an orphan has only its id. */
export function editLabel(view: IClassView, { target, field }: IKitEditKey) {
  const parsed = parseTarget(target);
  const piece =
    !parsed || parsed.type === 'class'
      ? 'Classe'
      : (targetValues(view, target)?.name ?? parsed.id);
  return `${piece} · ${FIELD_LABELS[field] ?? field}`;
}
