'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { TFormValues } from '@/lib/classKitEdits/screen';
import {
  draftUsage,
  draftValues,
  toDraft,
  type IPowerDraft,
} from '@/lib/classKitEdits/usageForm';
import { parseTables } from '@/lib/classKitEdits/tables';
import { NO_ACTIVATION } from '@/lib/classView/usage';
import ActivationLabel, { ActivationWatch } from '../../ActivationLabel';
import PowerUsage from '../../PowerUsage';
import Segmented from '../../Segmented';
import ActivationFields from '../../ActivationFields';
import { TextField } from '../../PowerFields';
import GameTextField from '../../GameTextField';
import CostFields from './CostFields';
import LimitFields, { type IPowerOption } from './LimitFields';
import PowerFormHandles from './handles';
import '@/styles/components/powerForm.scss';

interface IProps {
  /** The values the form opened with. */
  values: TFormValues;
  /** The old label, for an ability without the structured fields. */
  type?: string;
  powers: IPowerOption[];
  allNames: Map<string, string>;
  stances: { id: string; name: string }[];
  busy: boolean;
  error: string;
  onSubmit: (values: TFormValues) => void;
  onCancel: () => void;
}

/** The staff form of one ability: "Uso" and "Textos". */
const PowerForm = ({
  values,
  type,
  powers,
  allNames,
  stances,
  busy,
  error,
  onSubmit,
  onCancel,
}: IProps) => {
  const handles = useCssHandles(PowerFormHandles);
  const [tab, setTab] = useState('use');
  const [draft, setDraft] = useState(() => toDraft(values, type));
  // Not part of the use of the ability: kept as typed.
  const [rules, setRules] = useState(() => ({
    level: values.level ?? '',
    tags: values.tags ?? '',
    requirementText: values.requirementText ?? '',
    repeatable: values.repeatable ?? '',
  }));
  const changeRule = (next: Partial<typeof rules>) =>
    setRules((previous) => ({ ...previous, ...next }));
  const change = (next: Partial<IPowerDraft>) =>
    setDraft((previous) => ({ ...previous, ...next }));

  const nameOf = (id: string) => allNames.get(id);
  const usage = draftUsage(draft, nameOf);
  // A name is required only where there is one to lose.
  const missing = !!values.name && !draft.name.trim();

  return (
    <div className={handles.kpfRoot}>
      <div className={handles.kpfTabs}>
        <Segmented
          label="Parte do formulário"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'use', label: 'Uso' },
            { value: 'text', label: 'Textos' },
          ]}
        />
      </div>

      <div className={handles.kpfBody}>
        {tab === 'use' ? (
          <div className={handles.kpfFields}>
            <ActivationFields draft={draft} onChange={change} />
            <fieldset className={handles.kpfGroup}>
              <legend className={handles.kpfLegend}>Custos</legend>
              <CostFields
                costs={draft.costs}
                stances={stances}
                onChange={(costs) => change({ costs })}
              />
            </fieldset>
            <fieldset className={handles.kpfGroup}>
              <legend className={handles.kpfLegend}>Quando e onde</legend>
              <TextField
                label="Gatilho"
                value={draft.trigger}
                onChange={(trigger) => change({ trigger })}
              />
              <div className={handles.kpfPair}>
                <TextField
                  label="Duração"
                  value={draft.duration}
                  onChange={(duration) => change({ duration })}
                />
                <TextField
                  label="Alcance"
                  placeholder="Ex.: até 6 m"
                  value={draft.range}
                  onChange={(range) => change({ range })}
                />
              </div>
            </fieldset>
            <fieldset className={handles.kpfGroup}>
              <legend className={handles.kpfLegend}>Limites</legend>
              <TextField
                label="Nota de limite"
                value={draft.limitNote}
                onChange={(limitNote) => change({ limitNote })}
              />
              <LimitFields
                limits={draft.limits}
                powers={powers}
                nameOf={nameOf}
                onChange={(limits) => change({ limits })}
              />
            </fieldset>
          </div>
        ) : (
          <div className={handles.kpfFields}>
            <TextField
              label="Nome"
              max={120}
              value={draft.name}
              onChange={(name) => change({ name })}
            />
            <TextField
              label="Resumo mecânico"
              value={draft.summary}
              onChange={(summary) => change({ summary })}
            />
            <div className={handles.kpfField}>
              <span>Descrição (linha em branco separa parágrafos)</span>
              <GameTextField
                label="Descrição"
                value={draft.description}
                tables={parseTables(draft.tables)}
                onChange={(description) => change({ description })}
              />
            </div>
            <TextField
              long
              label="Tabelas (títulos na primeira linha, colunas separadas por |, linha em branco entre tabelas)"
              placeholder={'1d20 | Ação proibida\n1 | Realizar Investida'}
              max={20000}
              value={draft.tables}
              onChange={(tables) => change({ tables })}
            />
            <TextField
              numeric
              label="Nível"
              max={2}
              value={rules.level}
              onChange={(level) => changeRule({ level })}
            />
            <TextField
              long
              label="Palavras-chave (uma por linha)"
              max={5000}
              value={rules.tags}
              onChange={(tags) => changeRule({ tags })}
            />
            {!!values.requirementText && (
              <TextField
                long
                label="Requisitos escritos (um por linha)"
                max={5000}
                value={rules.requirementText}
                onChange={(requirementText) => changeRule({ requirementText })}
              />
            )}
            <div className={handles.kpfField}>
              <Segmented
                label="Repetição"
                value={rules.repeatable}
                onChange={(repeatable) => changeRule({ repeatable })}
                options={[
                  { value: '', label: 'Uma vez' },
                  { value: 'sim', label: 'Pode repetir' },
                  { value: 'outra', label: 'Com outra escolha' },
                ]}
              />
            </div>
          </div>
        )}

        <aside className={handles.kpfPreview} aria-label="Como fica">
          <h3>Como fica</h3>
          <div className={handles.kpfPreviewRow}>
            <b className={handles.kpfPreviewName}>{draft.name}</b>
            <ActivationWatch usage={usage} />
            <span className={handles.kpfPreviewUse}>
              <ActivationLabel usage={usage} emptyText={NO_ACTIVATION} />
              {usage.cost && (
                <b className={handles.kpfPreviewCost}>{usage.cost}</b>
              )}
            </span>
          </div>
          <PowerUsage usage={usage} showNone />
        </aside>
      </div>

      <div className={handles.kpfFoot}>
        {error && (
          <p className={handles.kpfError} role="alert">
            {error}
          </p>
        )}
        <button type="button" className={handles.kpfCancel} onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className={handles.kpfSave}
          disabled={busy || missing}
          onClick={() =>
            onSubmit({ ...draftValues(values, draft, type), ...rules })
          }
        >
          {busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
};

export default PowerForm;
