/**
 * The facts of a spell as the reading screens show them: the four-field frame,
 * the list of fields and the classes that know it. Pure.
 */
import type ISpell from '../db/spells/spell.d';
import { compendiumFacts } from './compendiumDoc';

export interface ISpellRow {
  label: string;
  value: string;
}

export interface ISpellSheet {
  quad: ISpellRow[];
  fields: ISpellRow[];
  /** Names of the classes and archetypes linked by id. */
  linked: string[];
  /** The forum's loose text, only when no class is linked. */
  loose: string[];
  source: string | null;
}

const PRIMARY = [
  ['castingTime', 'Tempo de conjuração'],
  ['range', 'Alcance'],
  ['components', 'Componentes'],
  ['duration', 'Duração'],
] as const;

const SECONDARY = [
  ['target', 'Alvo'],
  ['area', 'Área'],
  ['effect', 'Efeito'],
  ['save', 'Teste de resistência'],
  ['spellResistance', 'Resistência a magia'],
  ['use', 'Uso'],
] as const;

const filled = (
  spell: ISpell,
  list: typeof PRIMARY | typeof SECONDARY
): ISpellRow[] =>
  list.flatMap(([name, label]) => {
    const value = spell[name];
    return value ? [{ label, value }] : [];
  });

export function spellSheet(
  spell: ISpell,
  classNames: Record<string, string> | null
): ISpellSheet {
  // Classes vinculadas pelo id e as autorizadas por classe ou arquétipo.
  const linked = [
    ...new Set(
      [
        ...(spell.classIds ?? []).map(String),
        ...(spell.access ?? []).map((a) =>
          a.archetypeId ? `${a.classSlug}/${a.archetypeId}` : a.classSlug
        ),
      ]
        .map((key) => classNames?.[key])
        .filter((name): name is string => !!name)
    ),
  ];
  return {
    quad: filled(spell, PRIMARY),
    fields: [...compendiumFacts('spells', spell), ...filled(spell, SECONDARY)],
    linked,
    loose:
      linked.length === 0 && spell.classes
        ? spell.classes
            .split(/[,;]/)
            .map((part) => part.trim())
            .filter(Boolean)
        : [],
    source:
      spell.sourceUrl && /^https?:\/\//i.test(spell.sourceUrl)
        ? spell.sourceUrl
        : null,
  };
}

const capitalized = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

/** Already in the frame, in the title or one row per entry. */
const ELSEWHERE = ['Escolas', 'Ativação', 'Custo em PM', 'Custo', 'Valores'];

/**
 * The same sheet as the class screen lays it out: activation and cost in the
 * frame, and only the fields that say something.
 */
export function classSpellSheet(
  spell: ISpell,
  classNames: Record<string, string> | null
): ISpellSheet {
  const sheet = spellSheet(spell, classNames);
  const fact = (label: string) =>
    sheet.fields.find((f) => f.label === label)?.value;
  const fixed = (label: string) =>
    sheet.quad.find((f) => f.label === label)?.value;
  const quad: [string, string | undefined][] = [
    ['Ativação', fact('Ativação')?.replace(/\n/g, ', ')],
    ['Tempo de conjuração', fixed('Tempo de conjuração')],
    [
      'Custo',
      typeof spell.mpCost === 'number' ? `${spell.mpCost} MP` : fact('Custo'),
    ],
    ['Alcance', fixed('Alcance')],
    ['Duração', fixed('Duração')],
    ['Componentes', fixed('Componentes')],
  ];
  const fields = sheet.fields.flatMap(({ label, value }): ISpellRow[] => {
    if (ELSEWHERE.includes(label)) return [];
    if (value === 'Não' || /^nenhum$/i.test(value)) return [];
    if (label !== 'Elementos') return [{ label, value }];
    const elements = value
      .split(', ')
      .filter((e) => !/^não elemental$/i.test(e))
      .join(', ');
    return elements ? [{ label, value: elements }] : [];
  });
  const values = (spell.values ?? []).map((v) => ({
    label: v.label,
    value: String(v.formula ?? v.value ?? ''),
  }));
  return {
    ...sheet,
    quad: quad.flatMap(([label, value]) =>
      value ? [{ label, value: capitalized(value) }] : []
    ),
    fields: [...fields, ...values],
  };
}
