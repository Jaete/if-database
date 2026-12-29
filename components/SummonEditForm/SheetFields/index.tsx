'use client';

import { Fragment, type ReactNode } from 'react';
import type { ISummonSheet, TSpeedMode } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { splitList } from '@/lib/listValues';
import type { AttributeKey } from '@/lib/stats';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../FormulaField';
import { put, type TSheetGroup } from '../draft';
import { useFormErrors } from '../formContext';
import CheckboxInput from '../CheckboxInput';
import EntriesFields from '../EntriesFields';
import ListInput from '../ListInput';
import NumberInput from '../NumberInput';
import SelectInput from '../SelectInput';
import TextInput from '../TextInput';
import SheetFieldsHandles from './handles';

interface IProps {
  group: TSheetGroup;
  sheet: Partial<ISummonSheet>;
  /** What the earlier forms give, shown where this one says nothing. */
  inherited: Partial<ISummonSheet>;
  path: string;
  context: IFormulaContext;
  onChange: (next: Partial<ISummonSheet>) => void;
  /** Wraps each field of the sheet, named as in `layers.ts`. */
  decorate?: (leaf: string, label: string, field: ReactNode) => ReactNode;
}

const ATTRIBUTES: [AttributeKey, string, string][] = [
  ['str', 'FOR', 'for'],
  ['dex', 'DES', 'des'],
  ['con', 'CON', 'con'],
  ['int', 'INT', 'int'],
  ['wis', 'SAB', 'sab'],
  ['cha', 'CAR', 'car'],
];

const SPEEDS: [TSpeedMode, string][] = [
  ['walk', 'Terrestre'],
  ['fly', 'Voo'],
  ['swim', 'Nado'],
  ['climb', 'Escalada'],
  ['burrow', 'Escavação'],
];

const SIZES = ['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Imenso'];

const SENSES = [
  ['passivePerception', 'Percepção passiva'],
  ['darkvision', 'Visão no escuro (m)'],
  ['blindsight', 'Visão às cegas (m)'],
  ['tremorsense', 'Percepção sísmica (m)'],
  ['truesight', 'Visão verdadeira (m)'],
] as const;

const DEFENSES = [
  ['vulnerabilities', 'Vulnerabilidades'],
  ['resistances', 'Resistências'],
  ['damageImmunities', 'Imunidades a dano'],
  ['conditionImmunities', 'Imunidades a condições'],
] as const;

const ENTRIES = [
  ['traits', 'Traços'],
  ['actions', 'Ações'],
  ['bonusActions', 'Ações bônus'],
  ['reactions', 'Reações'],
] as const;

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const WHOLE = { integer: true } as const;
const CREATURE_STAT = { integer: true, variables: 'invoker' } as const;

const hint = (value: string | undefined) =>
  value ? `Herda: ${value}` : undefined;

/** One group of a form's sheet. */
const SheetFields = ({
  group,
  sheet,
  inherited,
  path,
  context,
  onChange,
  decorate = (_leaf, _label, field) => field,
}: IProps) => {
  const handles = useCssHandles(SheetFieldsHandles);
  const errors = useFormErrors();
  // The key stays even when blank, so that the group stays the form's own.
  const set = <K extends keyof ISummonSheet>(
    key: K,
    next: ISummonSheet[K] | null
  ) => onChange({ ...sheet, [key]: next });
  const saves = sheet.savingThrows ?? [];
  const skills = sheet.skills ?? [];

  if (group === 'attributes') {
    return (
      <div className={handles.smfSheetStats}>
        {ATTRIBUTES.map(([key, label]) => (
          <Fragment key={key}>
            {decorate(
              `stats.${key}`,
              label,
              <FormulaField
                label={label}
                path={`${path}.stats.${key}`}
                error={errors.get(`${path}.stats.${key}`)}
                value={sheet.stats?.[key] ?? ''}
                placeholder={hint(inherited.stats?.[key])}
                context={context}
                rules={CREATURE_STAT}
                optional
                onChange={(text) =>
                  set('stats', put(sheet.stats ?? {}, key, text))
                }
              />
            )}
          </Fragment>
        ))}
      </div>
    );
  }

  if (group === 'combat') {
    const stat = (key: 'hp' | 'ac', label: string) => {
      const change = (part: 'formula' | 'note', text: string) => {
        const next: NonNullable<ISummonSheet['hp']> = {
          formula: '',
          ...sheet[key],
          [part]: text,
        };
        if (!next.note) delete next.note;
        set(key, next.formula || next.note ? next : null);
      };
      return (
        <div className={handles.smfSheet}>
          <FormulaField
            label={label}
            path={`${path}.${key}.formula`}
            error={errors.get(`${path}.${key}.formula`)}
            value={sheet[key]?.formula ?? ''}
            placeholder={hint(inherited[key]?.formula)}
            context={context}
            rules={WHOLE}
            onChange={(text) => change('formula', text)}
          />
          <TextInput
            label={`Observação: ${label}`}
            path={`${path}.${key}.note`}
            value={sheet[key]?.note}
            onChange={(text) => change('note', text)}
          />
        </div>
      );
    };
    const speed = (key: TSpeedMode | 'note', text: string) => {
      set('speed', put(sheet.speed ?? {}, key, text));
    };
    const size = sheet.size ?? '';
    return (
      <div className={handles.smfSheet}>
        {decorate('hp', 'PV máximos', stat('hp', 'PV máximos'))}
        {decorate('ac', 'CA', stat('ac', 'CA'))}
        <div className={handles.smfSheetTrio}>
          {SPEEDS.map(([key, label]) => (
            <Fragment key={key}>
              {decorate(
                `speed.${key}`,
                label,
                <FormulaField
                  label={label}
                  unit="m"
                  path={`${path}.speed.${key}`}
                  error={errors.get(`${path}.speed.${key}`)}
                  value={sheet.speed?.[key] ?? ''}
                  placeholder={hint(inherited.speed?.[key])}
                  context={context}
                  optional
                  onChange={(text) => speed(key, text)}
                />
              )}
            </Fragment>
          ))}
          {decorate(
            'speed.note',
            'Observação do deslocamento',
            <TextInput
              label="Observação do deslocamento"
              path={`${path}.speed.note`}
              value={sheet.speed?.note}
              onChange={(text) => speed('note', text)}
            />
          )}
        </div>
        <div className={handles.smfSheetPair}>
          {decorate(
            'size',
            'Tamanho',
            <SelectInput
              label="Tamanho"
              path={`${path}.size`}
              value={size}
              options={[
                [
                  '',
                  inherited.size ? `Herda: ${inherited.size}` : 'Não definido',
                ],
                ...(size && !SIZES.includes(size)
                  ? [[size, size] as const]
                  : []),
                ...SIZES.map((s) => [s, s] as const),
              ]}
              onChange={(next) => set('size', next)}
            />
          )}
          {decorate(
            'area',
            'Área ocupada',
            <TextInput
              label="Área ocupada"
              path={`${path}.area`}
              value={sheet.area}
              placeholder={hint(inherited.area)}
              onChange={(next) => set('area', next)}
            />
          )}
        </div>
      </div>
    );
  }

  if (group === 'saves') {
    return decorate(
      'savingThrows',
      'Salvaguardas',
      <div className={handles.smfSheet} data-path={`${path}.savingThrows`}>
        <div role="group" aria-label="Salvaguardas com proficiência">
          {ATTRIBUTES.map(([key, label, short]) => (
            <CheckboxInput
              key={key}
              label={label}
              checked={saves.some((s) => s.attribute === key)}
              onChange={(on) =>
                set(
                  'savingThrows',
                  on
                    ? [
                        ...saves,
                        {
                          attribute: key,
                          formula: `mod_${short}_criatura + proficiencia`,
                        },
                      ]
                    : saves.filter((s) => s.attribute !== key)
                )
              }
            />
          ))}
        </div>
        <div className={handles.smfSheetStats}>
          {saves.map((save, i) => (
            <FormulaField
              key={save.attribute}
              label={`Salvaguarda de ${ATTRIBUTES.find(([k]) => k === save.attribute)?.[1] ?? save.attribute}`}
              path={`${path}.savingThrows[${i}].formula`}
              error={errors.get(`${path}.savingThrows[${i}].formula`)}
              value={save.formula}
              context={context}
              rules={WHOLE}
              onChange={(formula) =>
                set(
                  'savingThrows',
                  saves.map((s, j) => (j === i ? { ...s, formula } : s))
                )
              }
            />
          ))}
        </div>
      </div>
    );
  }

  if (group === 'skills') {
    return decorate(
      'skills',
      'Perícias',
      <div className={handles.smfSheet} data-path={`${path}.skills`}>
        {skills.map((skill, i) => {
          const change = (next: typeof skill) =>
            set(
              'skills',
              skills.map((s, j) => (j === i ? next : s))
            );
          return (
            <div key={i} className={handles.smfSheetItem}>
              <div className={handles.smfSheetPair}>
                <TextInput
                  label="Perícia"
                  path={`${path}.skills[${i}].name`}
                  value={skill.name}
                  onChange={(name) => change({ ...skill, name })}
                />
                <FormulaField
                  label="Bônus da perícia"
                  path={`${path}.skills[${i}].formula`}
                  error={errors.get(`${path}.skills[${i}].formula`)}
                  value={skill.formula}
                  context={context}
                  rules={WHOLE}
                  onChange={(formula) => change({ ...skill, formula })}
                />
              </div>
              <button
                type="button"
                className={handles.smfSheetRemove}
                onClick={() =>
                  set(
                    'skills',
                    skills.filter((_, j) => j !== i)
                  )
                }
              >
                Remover perícia
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className={handles.smfSheetAdd}
          onClick={() => set('skills', [...skills, { name: '', formula: '' }])}
        >
          Adicionar perícia
        </button>
      </div>
    );
  }

  if (group === 'entries') {
    return (
      <div className={handles.smfSheet}>
        {ENTRIES.map(([key, label]) => (
          <Fragment key={key}>
            {decorate(
              key,
              label,
              <EntriesFields
                title={label}
                path={`${path}.${key}`}
                value={sheet[key] ?? []}
                onChange={(list) => set(key, list)}
              />
            )}
          </Fragment>
        ))}
      </div>
    );
  }

  return (
    <div className={handles.smfSheet}>
      <div className={handles.smfSheetPair}>
        {DEFENSES.map(([key, label]) => (
          <Fragment key={key}>
            {decorate(
              `defenses.${key}`,
              label,
              <ListInput
                label={label}
                path={`${path}.defenses.${key}`}
                placeholder="Separe por vírgula"
                value={sheet.defenses?.[key]}
                split={splitList}
                join=", "
                onChange={(list) =>
                  set('defenses', {
                    ...sheet.defenses,
                    [key]: list.length ? list : undefined,
                  })
                }
              />
            )}
          </Fragment>
        ))}
      </div>
      <div className={handles.smfSheetTrio}>
        {SENSES.map(([key, label]) => (
          <Fragment key={key}>
            {decorate(
              `senses.${key}`,
              label,
              <NumberInput
                label={label}
                path={`${path}.senses.${key}`}
                value={sheet.senses?.[key]}
                onChange={(next) =>
                  set('senses', put(sheet.senses ?? {}, key, next))
                }
              />
            )}
          </Fragment>
        ))}
      </div>
      {decorate(
        'languages',
        'Idiomas',
        <ListInput
          label="Idiomas (um por linha)"
          path={`${path}.languages`}
          value={sheet.languages}
          split={lines}
          join={'\n'}
          onChange={(list) => set('languages', list)}
        />
      )}
    </div>
  );
};

export default SheetFields;
