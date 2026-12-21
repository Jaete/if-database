'use client';

import { useState } from 'react';
import type {
  IRaceTrait,
  IRaceTraitMeta,
  IRaceTraitTable,
} from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TrashIcon } from '../../Icons';
import RaceField from '../../RaceField';
import TextEditorHandles from '../TextEditor/handles';
import RaceFieldHandles from '../../RaceField/handles';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceIconButton from '../../RaceIconButton';
import RaceModal from '../../RaceModal';
import PairListEditor from '../PairListEditor';
import TableEditor, { tableError } from '../TableEditor';
import { NUMERALS } from '../fields';
import TraitEditorHandles from './handles';

const META_TEXT = [
  ['type', 'Tipo', 'ex.: Passiva, Ativa racial, Reação'],
  ['usage', 'Utilização', 'ex.: 1× por Descanso Longo'],
  ['action', 'Ação', 'ex.: Ação Bônus'],
  ['range', 'Alcance', ''],
  ['duration', 'Duração', ''],
  ['choice', 'Escolha', 'ex.: Criação do personagem'],
  ['condition', 'Condição', ''],
  ['replaces', 'Substitui', 'Nome da habilidade herdada da raça'],
] as const satisfies readonly (readonly [
  keyof IRaceTraitMeta,
  string,
  string,
])[];

type MetaText = (typeof META_TEXT)[number][0];

const TYPES = [
  'Passiva',
  'Condicional',
  'Ativa',
  'Ativa racial',
  'Mágica racial',
  'Reação',
];

interface IMetaForm {
  text: Record<MetaText, string>;
  pending: boolean;
  note: string;
  extra: { label: string; value: string }[];
}

const toMetaForm = (meta?: IRaceTraitMeta): IMetaForm => ({
  text: Object.fromEntries(
    META_TEXT.map(([key]) => [key, meta?.[key] ?? ''])
  ) as Record<MetaText, string>,
  pending: meta?.status === 'pending',
  note: meta?.note ?? '',
  extra: (meta?.extra ?? []).map((e) => ({ ...e })),
});

/**
 * Aplica o formulário sobre o meta existente: chaves que o formulário não
 * conhece ficam como estão, e campo esvaziado some do documento.
 */
function toMeta(
  base: IRaceTraitMeta | undefined,
  form: IMetaForm
): IRaceTraitMeta | undefined {
  const next: Record<string, unknown> = { ...base };
  for (const [key] of META_TEXT) {
    const value = form.text[key].trim();
    if (value) next[key] = value;
    else delete next[key];
  }
  if (form.pending) next.status = 'pending';
  else delete next.status;
  if (form.note.trim()) next.note = form.note.trim();
  else delete next.note;
  const extra = form.extra
    .map((e) => ({ label: e.label.trim(), value: e.value.trim() }))
    .filter((e) => e.label && e.value);
  if (extra.length) next.extra = extra;
  else delete next.extra;
  return Object.keys(next).length ? (next as IRaceTraitMeta) : undefined;
}

interface IProps {
  /** `null`: habilidade nova. */
  trait: IRaceTrait | null;
  /** Onde ela vale: "comum a todas as sub-raças", "só da raça base"… */
  where: string;
  error: string | null;
  onSave: (trait: IRaceTrait) => Promise<boolean>;
  onDelete?: () => void;
  onClose: () => void;
}

/** Cria ou edita uma habilidade racial, com as opções "Escolha uma". */
const TraitEditor = ({
  trait,
  where,
  error,
  onSave,
  onDelete,
  onClose,
}: IProps) => {
  const handles = useCssHandles(TraitEditorHandles);
  const fld = useCssHandles(RaceFieldHandles);
  const [name, setName] = useState(trait?.name ?? '');
  const [description, setDescription] = useState(trait?.description ?? '');
  const [options, setOptions] = useState<IRaceTrait[]>(trait?.options ?? []);
  const [meta, setMeta] = useState(() => toMetaForm(trait?.meta));
  const [table, setTable] = useState<IRaceTraitTable | undefined>(trait?.table);
  const [missing, setMissing] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const grid = useCssHandles(TextEditorHandles);

  const patchOption = (index: number, patch: Partial<IRaceTrait>) =>
    setOptions((prev) =>
      prev.map((o, i) => (i === index ? { ...o, ...patch } : o))
    );

  const save = async () => {
    if (!name.trim()) {
      setMissing(true);
      return false;
    }
    const kept = options
      .map((o) => ({
        ...o,
        name: o.name.trim(),
        description: o.description.trim(),
      }))
      .filter((o) => o.name);
    const problem =
      tableError(table, 'Habilidade') ??
      kept.map((o) => tableError(o.table, `Opção “${o.name}”`)).find(Boolean) ??
      null;
    setInvalid(problem);
    if (problem) return false;
    const next: IRaceTrait = {
      ...trait,
      name: name.trim(),
      description: description.trim(),
      options: kept.length ? kept : undefined,
      table,
      meta: toMeta(trait?.meta, meta),
    };
    return onSave(next);
  };

  return (
    <RaceModal
      title={trait ? 'Editar habilidade' : 'Nova habilidade'}
      wide
      onClose={onClose}
      error={error ?? invalid ?? (missing ? 'Dê um nome à habilidade.' : null)}
      onSave={save}
      onDelete={onDelete}
      deleteLabel="Excluir habilidade"
    >
      <p className={handles.raceTraitLead}>Habilidade {where}.</p>
      <RaceField
        label="Nome"
        value={name}
        onChange={setName}
        placeholder="Ex.: Visão no Escuro"
        autoFocus
      />
      <RaceField
        label="Descrição"
        multiline
        rows={5}
        value={description}
        onChange={setDescription}
      />
      <fieldset className={fld.raceFieldset}>
        <legend>Ficha da habilidade</legend>
        <div className={grid.raceTextGrid}>
          {META_TEXT.map(([key, label, placeholder]) => (
            <RaceField
              key={key}
              label={label}
              value={meta.text[key]}
              list={key === 'type' ? 'race-trait-types' : undefined}
              placeholder={placeholder || undefined}
              onChange={(next) =>
                setMeta((prev) => ({
                  ...prev,
                  text: { ...prev.text, [key]: next },
                }))
              }
            />
          ))}
        </div>
        <datalist id="race-trait-types">
          {TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <label className={fld.raceChk}>
          <input
            type="checkbox"
            checked={meta.pending}
            onChange={(e) =>
              setMeta((prev) => ({ ...prev, pending: e.target.checked }))
            }
          />
          <span>
            <b>Regulamentação pendente</b>
            <small>A regra ainda não foi fechada nos documentos 2.0.</small>
          </span>
        </label>
        <RaceField
          label="O que falta definir / observação"
          value={meta.note}
          onChange={(next) => setMeta((prev) => ({ ...prev, note: next }))}
        />
        <span className={fld.raceFldLabel}>
          Outros dados · rótulo e valor (CD, Resistência…)
        </span>
        <PairListEditor
          noun="dado"
          addLabel="Dado"
          items={meta.extra}
          onChange={(extra) => setMeta((prev) => ({ ...prev, extra }))}
          sortable
        />
      </fieldset>
      <fieldset className={fld.raceFieldset}>
        <legend>Tabela</legend>
        <small className={fld.raceFldHint}>
          Uma tabela por habilidade, ao fim do texto. Toda linha tem uma célula
          por coluna.
        </small>
        <TableEditor table={table} onChange={setTable} label="Tabela" />
      </fieldset>
      <fieldset className={fld.raceFieldset}>
        <legend>Opções · “Escolha uma”</legend>
        <small className={fld.raceFldHint}>
          Para habilidades que mandam escolher entre variantes. Sem opções, é
          uma habilidade simples.
        </small>
        <div className={handles.raceOptList}>
          {options.map((option, k) => (
            <div key={k} className={handles.raceOptEd}>
              <div className={handles.raceOptEdHead}>
                <span>Opção {NUMERALS[k] ?? k + 1}</span>
                <RaceIconButton
                  small
                  danger
                  label={`Remover opção ${k + 1}`}
                  icon={<TrashIcon />}
                  onClick={() =>
                    setOptions((prev) => prev.filter((_, i) => i !== k))
                  }
                />
              </div>
              <RaceField
                label="Nome"
                value={option.name}
                onChange={(next) => patchOption(k, { name: next })}
              />
              <RaceField
                label="Descrição"
                multiline
                value={option.description}
                onChange={(next) => patchOption(k, { description: next })}
              />
              <TableEditor
                table={option.table}
                onChange={(next) => patchOption(k, { table: next })}
                label={`Tabela da opção ${k + 1}`}
              />
            </div>
          ))}
          <RaceGhostAdd
            label="Opção"
            onClick={() =>
              setOptions((prev) => [...prev, { name: '', description: '' }])
            }
          />
        </div>
      </fieldset>
    </RaceModal>
  );
};

export default TraitEditor;
