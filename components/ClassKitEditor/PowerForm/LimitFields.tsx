'use client';

import type { IKitLimit, IKitLimitVariation } from '@/db/classes/classKit.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LIMIT_PERIODS } from '@/lib/classDoc/limits';
import { capitalize } from '@/lib/classView/usage';
import Dropdown from '../../Dropdown';
import {
  AddButton,
  MAX_ENTRIES,
  RemoveButton,
  replaced,
  TextField,
  withKey,
  without,
} from '../../PowerFields';
import { Times } from './fields';
import PowerFormHandles from './handles';

export interface IPowerOption {
  id: string;
  name: string;
  level: number;
}

interface IProps {
  limits: IKitLimit[];
  powers: IPowerOption[];
  /** Names a variation whose ability is not in `powers`. */
  nameOf: (powerId: string) => string | undefined;
  onChange: (next: IKitLimit[]) => void;
}

const PERIODS = [
  ...Object.entries(LIMIT_PERIODS).map(([value, label]) => ({
    value,
    label: capitalize(label),
  })),
  { value: 'custom', label: 'Outro, escrito à mão' },
];

const LEVELS = [
  { value: '', label: 'Qualquer nível' },
  ...Array.from({ length: 20 }, (_, i) => ({
    value: String(i + 1),
    label: `Nível ${i + 1}`,
  })),
];

/** The list of limits, each with its variations. */
const LimitFields = ({ limits, powers, nameOf, onChange }: IProps) => {
  const handles = useCssHandles(PowerFormHandles);

  const abilities = (current?: string) => [
    { value: '', label: 'Nenhuma' },
    ...(current && !powers.some((p) => p.id === current)
      ? [{ value: current, label: nameOf(current) ?? current }]
      : []),
    ...powers.map((p) => ({
      value: p.id,
      label: p.name,
      hint: p.level ? `Nível ${p.level}` : undefined,
    })),
  ];

  const limit = (entry: IKitLimit, i: number) => {
    const update = (next: IKitLimit) => onChange(replaced(limits, i, next));
    const variations = entry.variations ?? [];
    const setVariations = (next: IKitLimitVariation[]) =>
      update(withKey(entry, 'variations', next.length ? next : undefined));

    return (
      <div key={i} className={handles.kpfBox}>
        <div className={handles.kpfRow}>
          <Times
            value={entry.max}
            onChange={(max) => update({ ...entry, max })}
          />
          <Dropdown
            showLabel
            label="Período"
            value={entry.per}
            options={PERIODS}
            onChange={(per) => {
              const next = { ...entry, per: per as IKitLimit['per'] };
              if (per !== 'custom') {
                delete next.label;
                delete next.reset;
              }
              update(next);
            }}
          />
          <RemoveButton
            label="Remover limite"
            onClick={() => onChange(without(limits, i))}
          />
        </div>
        {entry.per === 'custom' && (
          <div className={handles.kpfPair}>
            <TextField
              label="Como se lê"
              placeholder="Ex.: por assalto"
              value={entry.label ?? ''}
              onChange={(label) => update({ ...entry, label })}
            />
            <TextField
              label="Quando reinicia"
              value={entry.reset ?? ''}
              onChange={(reset) => update({ ...entry, reset })}
            />
          </div>
        )}
        <TextField
          label="Só de uma parte (vazio vale para a habilidade toda)"
          value={entry.appliesTo ?? ''}
          onChange={(appliesTo) => update({ ...entry, appliesTo })}
        />
        {variations.map((v, j) => {
          const set = (next: IKitLimitVariation) =>
            setVariations(replaced(variations, j, next));
          return (
            <div key={j} className={handles.kpfVariation}>
              <div className={handles.kpfRow}>
                <Times value={v.max} onChange={(max) => set({ ...v, max })} />
                <Dropdown
                  showLabel
                  label="Com a habilidade"
                  value={v.powerId ?? ''}
                  options={abilities(v.powerId)}
                  searchLabel="Procurar habilidade"
                  onChange={(id) => set(withKey(v, 'powerId', id || undefined))}
                />
                <RemoveButton
                  label="Remover variação"
                  onClick={() => setVariations(without(variations, j))}
                />
              </div>
              <div className={handles.kpfPair}>
                <Dropdown
                  showLabel
                  label="A partir do nível"
                  value={String(v.level ?? '')}
                  options={LEVELS}
                  onChange={(level) =>
                    set(withKey(v, 'level', level ? Number(level) : undefined))
                  }
                />
                <TextField
                  label="Condição"
                  placeholder="Ex.: durante a suprema"
                  value={v.when ?? ''}
                  onChange={(when) => set({ ...v, when })}
                />
              </div>
            </div>
          );
        })}
        <AddButton
          disabled={variations.length >= MAX_ENTRIES}
          onClick={() => setVariations([...variations, { max: 2 }])}
        >
          Variação
        </AddButton>
      </div>
    );
  };

  return (
    <>
      {limits.map(limit)}
      <AddButton
        disabled={limits.length >= MAX_ENTRIES}
        onClick={() => onChange([...limits, { max: 1, per: 'own-turn' }])}
      >
        Limite
      </AddButton>
    </>
  );
};

export default LimitFields;
