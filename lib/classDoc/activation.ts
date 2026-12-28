import type {
  IKitActivation,
  IKitClassification,
  TKitActionResource,
  TKitActivationKind,
} from '../../db/classes/classKit.d';
import { fold } from '../raceDoc/text';

/**
 * What an ability spends to be used, read from the label the document gives it.
 * Explicit on purpose: a label that is not here is reported, never guessed.
 */

export const ACTIVATION_NAMES: Record<TKitActivationKind, string> = {
  standard: 'Ação Padrão',
  bonus: 'Ação Bônus',
  reaction: 'Reação',
  movement: 'Movimentação',
  full: 'Ação Completa',
  combined: 'Ação Combinada',
  passive: 'Passiva',
  conditional: 'Ativação Condicional',
  free: 'Ativação Livre',
  narrative: 'Narrativa',
};

export const ACTION_RESOURCES: TKitActionResource[] = [
  'standard',
  'bonus',
  'reaction',
  'movement',
];

const one = (kind: TKitActivationKind, note?: string): IKitClassification => ({
  activations: [{ kind, ...(note ? { note } : {}) }],
});

const several = (
  activationMode: 'or' | 'and',
  ...activations: IKitActivation[]
): IKitClassification => ({ activations, activationMode });

const variesBy = (
  activationVariesBy: string,
  ...activations: IKitActivation[]
): IKitClassification => ({
  ...(activations.length ? { activations } : {}),
  activationVariesBy,
});

const FEATURE: IKitClassification = { feature: true };

const ACQUIRED_CHOICE = 'escolha na aquisição';

const INTEGRATED_REASON =
  '"Integrada" não decide: ler o texto (escolha voluntária é Condicional, efeito automático é Passiva).';

/**
 * Document label → classification. A string is why the label alone gives none:
 * the overlay answers it, ability by ability.
 */
const LABELS: Record<string, IKitClassification | string> = {
  'Ação Padrão': one('standard'),
  'Ação Padrão (aprimoramento)': one('standard'),
  'Ação Padrão, integrada ao ataque': one('standard'),
  'Ação Padrão integrada ao ataque': one('standard'),
  'Ação Bônus': one('bonus'),
  'Ação Bônus (aprimoramento)': one('bonus'),
  Reação: one('reaction'),
  'Reação (aprimoramento)': one('reaction'),
  'Reação condicional': one('reaction'),
  Movimentação: one('movement'),
  'Ação Completa': one('full'),
  Passiva: one('passive'),
  'Passiva condicional': one('passive'),
  // No note on "(escolha)" nor "/ escolhas": some of those are picked in play.
  'Passiva (escolha)': one('passive'),
  'Passiva, escolha': one('passive', ACQUIRED_CHOICE),
  'Passiva / escolhas': one('passive'),
  'Passiva (aprimoramento)': one('passive'),
  'Passiva (escolha/aprimoramento)': one('passive', ACQUIRED_CHOICE),
  'Passiva (configuração)': one('passive'),
  'Escolha / passiva': one('passive', ACQUIRED_CHOICE),
  Narrativa: one('narrative'),
  'Ativação Narrativa': one('narrative'),
  Livre: one('free'),
  'Ativação livre': one('free'),
  Condicional: one('conditional'),
  'Ativação Condicional': one('conditional'),
  'Aprimoramento de Leitura Marcial': one(
    'conditional',
    'integrada à habilidade original'
  ),
  'Condicional integrada ao acerto': one('conditional'),
  'Condicional integrada ao segundo acerto': one('conditional'),
  'Condicional, integrada ao ataque': one('conditional'),
  'Condicional, integrada à manobra Desarmar': one('conditional'),
  'Condicional, integrada à segunda transição': one('conditional'),
  'Condicional, ataque básico imediato': one('conditional'),
  'Condicional, após falha própria': one('conditional'),
  'Condicional, efeito de Entre a Cruz e a Espada': one('conditional'),
  'Condicional, aprimoramento de Juramento da Tempestade': one('conditional'),
  'Condicional, Feito Marcante': one('conditional'),

  'Movimentação + Ação Padrão de ataque': {
    activations: [{ kind: 'combined', resources: ['movement', 'standard'] }],
  },
  'Ação Bônus ou Reação': several(
    'or',
    { kind: 'bonus' },
    { kind: 'reaction' }
  ),
  'Ação Bônus / condicional': several(
    'and',
    { kind: 'bonus' },
    { kind: 'conditional' }
  ),
  'Ação Bônus; canalização por Reação': several(
    'and',
    { kind: 'bonus' },
    { kind: 'reaction', note: 'canalização' }
  ),
  'Ação Bônus; interceptação por Reação': several(
    'and',
    { kind: 'bonus' },
    { kind: 'reaction', note: 'interceptação' }
  ),
  'Passiva; Reação para combinação': several(
    'and',
    { kind: 'passive' },
    { kind: 'reaction', note: 'combinação' }
  ),
  'Condicional / Reação do Guardião': variesBy(
    'executor',
    { kind: 'reaction', note: 'Guardião' },
    { kind: 'conditional', note: 'companheiro' }
  ),

  'Variável por perfil': variesBy('perfil'),
  'Variável conforme divindade': variesBy('divindade'),
  'Ação variável (original da técnica copiada)': variesBy('técnica copiada'),

  'Recurso exclusivo': FEATURE,
  Evolução: FEATURE,

  Especial: '"Especial": classificar pela mecânica descrita.',
  'Escolha / Ação Bônus':
    'O rótulo não diz a classificação inteira (Habilidades mistas: Livre e Ação Bônus).',
  'Integrada ou Ação Bônus':
    '"Integrada" não decide: ler o texto (Habilidades mistas: Condicional ou Ação Bônus).',
};

const key = (label: string) =>
  fold(label.replace(/\s+/g, ' ').trim().replace(/\.$/, ''));

const BY_KEY = new Map(
  Object.entries(LABELS).map(([label, value]) => [key(label), value])
);

const RESOURCE_BY_NAME = new Map(
  ACTION_RESOURCES.map((kind) => [key(ACTIVATION_NAMES[kind]), kind])
);

const INTEGRATED = /^integrada(?: (?:a|ao) .+)?$/;
const CONDITIONAL_INTEGRATED = /^ativacao condicional integrada (?:a|ao) /;

/** "+2 PC ao ...", "1 PC adicional, ...": the opening of an upgrade. */
const COST_ON_USE = /^(?:\+\d+ (?:PC|MP)\b|\d+ (?:PC|MP) adicional\b)/;

export type TActivationReading = IKitClassification | { reason: string };

export function classifyActivation(
  label: string | undefined,
  description = ''
): TActivationReading {
  if (!label?.trim()) {
    return COST_ON_USE.test(description)
      ? one('conditional')
      : { reason: 'O documento não informa a ativação.' };
  }
  const found = BY_KEY.get(key(label));
  if (typeof found === 'string') return { reason: found };
  if (found) return structuredClone(found);
  if (INTEGRATED.test(key(label)) && !/ ou |[/;+]/.test(label)) {
    return { reason: INTEGRATED_REASON };
  }
  // "Ativação Condicional integrada à Movimentação" names what it modifies.
  if (
    CONDITIONAL_INTEGRATED.test(key(label)) &&
    !/ ou | e |[/;+]/.test(label)
  ) {
    return one('conditional');
  }
  // "Ação Combinada (Padrão + Movimentação)" spells the resources out.
  const spelled = key(label).match(/^acao combinada \((.+)\)$/)?.[1];
  if (spelled) {
    const named = spelled
      .split('+')
      .map((p) =>
        RESOURCE_BY_NAME.get(p.trim().replace(/^(?=padrao|bonus)/, 'acao '))
      );
    const resources = [...new Set(named)].filter((p) => p !== undefined);
    if (resources.length > 1 && resources.length === named.length) {
      return { activations: [{ kind: 'combined', resources }] };
    }
  }
  // "A + B": both resources are spent. Any other part keeps it unknown.
  const parts = label.split('+').map((p) => RESOURCE_BY_NAME.get(key(p)));
  const resources = [...new Set(parts)].filter((p) => p !== undefined);
  if (parts.length > 1 && parts.every(Boolean) && resources.length > 1) {
    return { activations: [{ kind: 'combined', resources }] };
  }
  return { reason: `Rótulo de ativação desconhecido: "${label}".` };
}

const ENTRY_KEYS = ['kind', 'resources', 'note', 'trigger'];

export const isText = (value: unknown) =>
  typeof value === 'string' && !!value.trim();

function entryProblems(entry: IKitActivation): string[] {
  if (!entry || typeof entry !== 'object') {
    return ['Cada ativação precisa ser um objeto.'];
  }
  const { kind, resources } = entry;
  if (typeof kind !== 'string' || !Object.hasOwn(ACTIVATION_NAMES, kind)) {
    return [`Ativação desconhecida: "${kind}".`];
  }
  const out = Object.keys(entry)
    .filter((k) => !ENTRY_KEYS.includes(k))
    .map((k) => `Campo de ativação desconhecido: "${k}".`);
  for (const field of ['note', 'trigger'] as const) {
    if (entry[field] !== undefined && !isText(entry[field])) {
      out.push(`"${field}" precisa ser um texto.`);
    }
  }
  if (kind !== 'combined') {
    if (resources) out.push('Só a Ação Combinada indica recursos.');
  } else if (
    !Array.isArray(resources) ||
    new Set(resources).size < 2 ||
    !resources.every((r) => ACTION_RESOURCES.includes(r))
  ) {
    out.push('A Ação Combinada exige dois ou mais recursos.');
  } else if (new Set(resources).size !== resources.length) {
    out.push('A Ação Combinada não repete recursos.');
  }
  return out;
}

/** What is wrong with a hand-written classification; empty when nothing is. */
export function classificationProblems({
  activations,
  activationMode,
  activationVariesBy,
  feature,
}: IKitClassification): string[] {
  const varies = activationVariesBy !== undefined;
  if (feature !== undefined) {
    if (feature !== true) return ['"feature" só aceita true.'];
    return activations !== undefined || activationMode !== undefined || varies
      ? ['Característica não tem ativação, modo nem dependência.']
      : [];
  }
  const out: string[] = [];
  if (varies && !isText(activationVariesBy)) {
    out.push('"activationVariesBy" precisa dizer do que depende.');
  }
  if (activations !== undefined) {
    if (!Array.isArray(activations)) {
      return [...out, 'As ativações precisam ser uma lista.'];
    }
    if (!activations.length) out.push('Lista de ativações vazia.');
    out.push(...activations.flatMap(entryProblems));
  }
  const several = Array.isArray(activations) && activations.length > 1;
  if (activationMode === undefined) {
    if (several && !varies) {
      out.push('Com mais de uma ativação, informe "activationMode": or | and.');
    }
  } else if (activationMode !== 'or' && activationMode !== 'and') {
    out.push('"activationMode" só aceita "or" ou "and".');
  } else if (!several || varies) {
    out.push('"activationMode" é para duas ou mais ativações sem dependência.');
  }
  return out;
}

/** What the counts group a power by. */
export function activationGroup({
  activations,
  activationMode,
  activationVariesBy,
  feature,
}: IKitClassification) {
  if (feature) return 'feature';
  if (activationVariesBy) return 'variable';
  if (!activations?.length) return 'none';
  if (activations.length === 1) return activations[0].kind;
  return activationMode === 'and' ? 'parts' : 'alternative';
}
