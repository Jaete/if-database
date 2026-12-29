'use client';

import type { ISummonDuration, ISummoning } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../FormulaField';
import { put, type TSummoningGroup } from '../draft';
import { useFieldError } from '../formContext';
import Activations from '../Activations';
import AreaInput from '../AreaInput';
import Costs from '../Costs';
import Limits from '../Limits';
import SelectInput from '../SelectInput';
import TextInput from '../TextInput';
import Measure from './Measure';
import SummoningFieldsHandles from './handles';

interface IProps {
  group: TSummoningGroup;
  value: Partial<ISummoning>;
  path: string;
  context: IFormulaContext;
  onChange: (next: Partial<ISummoning>) => void;
}

const UNITS: [string, string][] = [
  ['', 'Sem duração'],
  ['round', 'Rodadas'],
  ['minute', 'Minutos'],
  ['hour', 'Horas'],
  ['day', 'Dias'],
  ['custom', 'Outra (na observação)'],
];

/** One group of the summoning data, of the species or of a form. */
const SummoningFields = ({ group, value, path, context, onChange }: IProps) => {
  const handles = useCssHandles(SummoningFieldsHandles);
  // The key stays even when blank, so that the group stays the form's own.
  const set = <K extends keyof ISummoning>(
    key: K,
    next: ISummoning[K] | null
  ) => onChange({ ...value, [key]: next });
  const duration = value.duration;
  const durationError = useFieldError(`${path}.duration.formula`);
  const setDuration = (patch: Partial<ISummonDuration>) => {
    let next = { unit: 'hour', ...duration, ...patch } as ISummonDuration;
    if (!next.formula) next = put(next, 'formula', undefined);
    if (!next.note) next = put(next, 'note', undefined);
    set('duration', next);
  };
  const resummon = (key: keyof NonNullable<ISummoning['resummon']>) => ({
    path: `${path}.resummon.${key}`,
    value: value.resummon?.[key],
    onChange: (text: string) => {
      set('resummon', { ...value.resummon, [key]: text });
    },
  });
  const text = (
    key:
      | 'requirements'
      | 'description'
      | 'dismissal'
      | 'turn'
      | 'endsWhen'
      | 'trigger'
  ) => ({
    path: `${path}.${key}`,
    value: value[key],
    onChange: (next: string) => set(key, next),
  });

  return (
    <div className={handles.smfSummoning}>
      {group === 'activation' && (
        <>
          <Activations value={value} path={path} onChange={onChange} />
          <TextInput label="Gatilho" {...text('trigger')} />
          <Limits
            value={value}
            path={path}
            context={context}
            onChange={onChange}
          />
        </>
      )}
      {group === 'cost' && (
        <Costs
          value={value}
          path={path}
          context={context}
          onChange={onChange}
        />
      )}
      {group === 'duration' && (
        <>
          <div className={handles.smfSummoningPair}>
            <FormulaField
              label="Duração"
              path={`${path}.duration.formula`}
              error={durationError}
              value={duration?.formula ?? ''}
              context={context}
              optional
              onChange={(formula) => setDuration({ formula })}
            />
            <SelectInput
              label="Unidade"
              path={`${path}.duration.unit`}
              value={duration?.unit ?? ''}
              options={UNITS}
              onChange={(unit) =>
                unit
                  ? setDuration({ unit: unit as ISummonDuration['unit'] })
                  : set('duration', null as unknown as undefined)
              }
            />
          </div>
          <TextInput
            label="Observação da duração"
            path={`${path}.duration.note`}
            value={duration?.note}
            onChange={(note) => setDuration({ note })}
          />
        </>
      )}
      {group === 'distance' && (
        <>
          <Measure
            label="Distância ao surgir"
            unit="m"
            value={value.castRange}
            path={`${path}.castRange`}
            context={context}
            onChange={(next) => set('castRange', next)}
          />
          <Measure
            label="Distância máxima"
            unit="m"
            value={value.maxDistance}
            path={`${path}.maxDistance`}
            context={context}
            onChange={(next) => set('maxDistance', next)}
          />
        </>
      )}
      {group === 'active' && (
        <Measure
          label="Limite ativo"
          value={value.activeLimit}
          path={`${path}.activeLimit`}
          context={context}
          integer
          onChange={(next) => set('activeLimit', next)}
        />
      )}
      {group === 'texts' && (
        <>
          <TextInput label="Requisitos" {...text('requirements')} />
          <TextInput label="Comando: turno e iniciativa" {...text('turn')} />
          <TextInput label="Dispensar" {...text('dismissal')} />
          <AreaInput label="Termina com" {...text('endsWhen')} />
          <AreaInput
            label="Reinvocação depois de dispensar"
            {...resummon('afterDismissal')}
          />
          <AreaInput
            label="Reinvocação depois de derrotada"
            {...resummon('afterDefeat')}
          />
          <AreaInput label="Recuperação" {...resummon('recovery')} />
          <AreaInput
            label="Outras regras da invocação"
            {...text('description')}
          />
        </>
      )}
    </div>
  );
};

export default SummoningFields;
