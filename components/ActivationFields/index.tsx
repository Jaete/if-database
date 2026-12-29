'use client';

import type { IKitActivation } from '@/db/classes/classKit.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ACTION_RESOURCES } from '@/lib/classDoc/activation';
import type { IPowerDraft } from '@/lib/classKitEdits/usageForm';
import {
  capitalize,
  KIND_INFO,
  KIND_ORDER,
  type TUsageKind,
} from '@/lib/classView/usage';
import Dropdown from '../Dropdown';
import { ActivationIcon, CheckIcon } from '../Icons';
import Segmented from '../Segmented';
import {
  AddButton,
  MAX_ENTRIES,
  RemoveButton,
  replaced,
  TextField,
  withKey,
  without,
} from '../PowerFields';
import ActivationFieldsHandles from './handles';
import '@/styles/components/powerForm.scss';

interface IProps {
  draft: Pick<IPowerDraft, 'activations' | 'variesBy' | 'feature' | 'mode'>;
  onChange: (next: Partial<IPowerDraft>) => void;
  /** Only activations and how they join: no feature, nothing that varies. */
  basic?: boolean;
}

const KINDS = KIND_ORDER.filter((kind) => kind !== 'varies').map((kind) => ({
  value: kind as string,
  label: KIND_INFO[kind].name,
  hint: capitalize(KIND_INFO[kind].note),
  mark:
    kind === 'feature' ? undefined : (
      <ActivationIcon kind={kind} resources={['standard', 'movement']} />
    ),
}));

/** Activations, how they relate and what they vary by. */
const ActivationFields = ({ draft, onChange, basic }: IProps) => {
  const handles = useCssHandles(ActivationFieldsHandles);
  const { activations, variesBy, feature, mode } = draft;
  const several = activations.length > 1;
  const kinds = basic ? KINDS.filter((k) => k.value !== 'feature') : KINDS;

  const setKind = (index: number, kind: TUsageKind) => {
    if (kind === 'feature') {
      onChange({ feature: true, activations: [], variesBy: null, mode: '' });
      return;
    }
    if (kind === 'varies') return;
    const entry: IKitActivation = { ...activations[index], kind };
    if (kind !== 'combined') delete entry.resources;
    else entry.resources ??= ['standard', 'movement'];
    onChange({
      feature: false,
      activations: feature ? [entry] : replaced(activations, index, entry),
    });
  };

  const add = () => {
    const next: IKitActivation[] = [...activations, { kind: 'passive' }];
    onChange({
      activations: next,
      // Two parts that are not alternatives is the common case.
      ...(next.length === 2 && variesBy === null && !mode
        ? { mode: 'and' }
        : {}),
    });
  };

  const relation = variesBy !== null ? 'var' : several ? mode || 'or' : 'one';

  return (
    <fieldset className={handles.kpfGroup}>
      <legend className={handles.kpfLegend}>Ativação</legend>
      {feature && (
        <div className={handles.kpfBox}>
          <div className={handles.kpfRow}>
            <Dropdown
              showLabel
              label="Ativação"
              value="feature"
              options={kinds}
              onChange={(kind) => {
                if (kind === 'feature') return;
                onChange({
                  feature: false,
                  activations: [{ kind: kind as IKitActivation['kind'] }],
                });
              }}
            />
            <RemoveButton
              label="Remover característica"
              onClick={() => onChange({ feature: false })}
            />
          </div>
        </div>
      )}
      {!feature &&
        activations.map((entry, i) => {
          const update = (next: IKitActivation) =>
            onChange({ activations: replaced(activations, i, next) });
          const resources = entry.resources ?? [];
          return (
            <div key={i} className={handles.kpfBox}>
              <div className={handles.kpfRow}>
                <Dropdown
                  showLabel
                  label="Ativação"
                  value={entry.kind}
                  options={kinds}
                  onChange={(kind) => setKind(i, kind as TUsageKind)}
                />
                <RemoveButton
                  label="Remover ativação"
                  onClick={() =>
                    onChange({ activations: without(activations, i) })
                  }
                />
              </div>
              {entry.kind === 'combined' && (
                <div
                  className={handles.kpfChecks}
                  role="group"
                  aria-label="Ações gastas juntas"
                >
                  {ACTION_RESOURCES.map((resource) => {
                    const on = resources.includes(resource);
                    return (
                      <button
                        key={resource}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        className={handles.kpfCheck}
                        onClick={() =>
                          update({
                            ...entry,
                            resources: on
                              ? resources.filter((r) => r !== resource)
                              : [...resources, resource],
                          })
                        }
                      >
                        <i>{on && <CheckIcon />}</i>
                        {KIND_INFO[resource].name}
                      </button>
                    );
                  })}
                </div>
              )}
              {(several || 'note' in entry || 'trigger' in entry) && (
                <div className={handles.kpfPair}>
                  <TextField
                    label="Qual parte"
                    placeholder="Ex.: troca de arma"
                    value={entry.note ?? ''}
                    onChange={(note) => update(withKey(entry, 'note', note))}
                  />
                  <TextField
                    label="Gatilho desta parte"
                    value={entry.trigger ?? ''}
                    onChange={(trigger) =>
                      update(withKey(entry, 'trigger', trigger))
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      {!feature && (
        <>
          <AddButton disabled={activations.length >= MAX_ENTRIES} onClick={add}>
            Ativação
          </AddButton>
          {(!basic || several) && (
            <div className={handles.kpfField}>
              <span>
                {several ? 'Como se juntam' : 'Depende de outra escolha?'}
              </span>
              <Segmented
                label={several ? 'Como se juntam' : 'Depende de outra escolha?'}
                value={relation}
                options={[
                  ...(several
                    ? [
                        { value: 'or', label: 'Uma das opções' },
                        { value: 'and', label: 'Partes separadas' },
                      ]
                    : [{ value: 'one', label: 'Não varia' }]),
                  ...(basic ? [] : [{ value: 'var', label: 'Varia por…' }]),
                ]}
                onChange={(next) => {
                  if (next === 'var') onChange({ variesBy: variesBy ?? '' });
                  else {
                    onChange({
                      variesBy: null,
                      mode: next === 'one' ? '' : (next as 'or' | 'and'),
                    });
                  }
                }}
              />
            </div>
          )}
          {variesBy !== null && (
            <TextField
              label="Varia conforme"
              placeholder="Ex.: divindade"
              value={variesBy}
              onChange={(next) => onChange({ variesBy: next })}
            />
          )}
        </>
      )}
    </fieldset>
  );
};

export default ActivationFields;
