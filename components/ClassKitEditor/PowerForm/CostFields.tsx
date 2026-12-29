'use client';

import type { IKitCost } from '@/db/classes/classKit.d';
import { useCssHandles } from '@/hooks/useCssHandles';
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
import PowerFormHandles from './handles';

interface IProps {
  costs: IKitCost[];
  stances: { id: string; name: string }[];
  onChange: (next: IKitCost[]) => void;
}

/** Digits only, up to the server's limit; empty is no amount. */
const amountOf = (text: string) => {
  const digits = text.replace(/\D/g, '').slice(0, 4);
  return digits ? Number(digits) : undefined;
};

/** Energy, ammunition and other costs, as `costs` of the kit. */
const CostFields = ({ costs, stances, onChange }: IProps) => {
  const handles = useCssHandles(PowerFormHandles);
  return (
    <>
      {costs.map((cost, i) => {
        const update = (next: IKitCost) => onChange(replaced(costs, i, next));
        const { stance } = cost;
        return (
          <div key={i} className={handles.kpfBox}>
            <div className={handles.kpfRow}>
              <TextField
                label="Como aparece"
                placeholder="Ex.: 2 PC"
                value={cost.text}
                onChange={(text) => update({ ...cost, text })}
              />
              <RemoveButton
                label="Remover custo"
                onClick={() => onChange(without(costs, i))}
              />
            </div>
            <div className={handles.kpfPair}>
              <TextField
                label="Recurso"
                placeholder="Ex.: PC"
                value={cost.resource ?? ''}
                onChange={(resource) =>
                  update(withKey(cost, 'resource', resource || undefined))
                }
              />
              <TextField
                numeric
                label="Quantidade (vazio se for variável)"
                value={String(cost.amount ?? '')}
                onChange={(text) =>
                  update(withKey(cost, 'amount', amountOf(text)))
                }
              />
            </div>
            {(stances.length > 0 || stance) && (
              <div className={handles.kpfPair}>
                <Dropdown
                  showLabel
                  label="Outro valor na postura"
                  value={stance?.id ?? ''}
                  options={[
                    { value: '', label: 'Nenhuma' },
                    ...(stance && !stances.some((s) => s.id === stance.id)
                      ? [{ value: stance.id, label: stance.id }]
                      : []),
                    ...stances.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                  onChange={(id) =>
                    update(
                      withKey(
                        cost,
                        'stance',
                        id ? { id, amount: stance?.amount ?? 0 } : undefined
                      )
                    )
                  }
                />
                {stance && (
                  <TextField
                    numeric
                    label="Quantidade na postura"
                    value={String(stance.amount)}
                    onChange={(text) =>
                      update({
                        ...cost,
                        stance: { ...stance, amount: amountOf(text) ?? 0 },
                      })
                    }
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
      <AddButton
        disabled={costs.length >= MAX_ENTRIES}
        onClick={() => onChange([...costs, { text: '' }])}
      >
        Custo
      </AddButton>
    </>
  );
};

export default CostFields;
