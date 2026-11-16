'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { FREE_TEXT_MAX } from '@/lib/catalogPicks';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpViewHandles from '../handles';
import type { IStepProps } from '../types';

interface IProps extends IStepProps {
  /** `IPlanFeaturePick.feature` (a `featureKey`) da característica deste passo. */
  featureKey: string;
}

/**
 * Uma característica que manda escolher algo que não é talento ("uma das
 * seguintes armas de fogo", "um tipo específico de arma de fogo"): é UMA
 * resposta. Lista fechada vira cartas; com texto livre, as opções viram
 * sugestões e o campo aceita o que o texto da característica deixou aberto.
 */
const FeatureChoiceStep = ({ plan, draft, patch, featureKey }: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const [free, setFree] = useState('');
  const item = plan.featurePicks.find((p) => p.feature === featureKey);
  if (!item) return null;

  const value = draft.featurePicks[featureKey] ?? '';
  const set = (next: string) =>
    patch({ featurePicks: { ...draft.featurePicks, [featureKey]: next } });
  // Um valor que não é opção da lista foi escrito à mão: vira o chip.
  const written = value && !item.options.includes(value) ? value : '';
  const add = () => {
    const text = free.trim();
    if (!text) return;
    set(text);
    setFree('');
    sheetSounds.play('pick');
  };

  return (
    <div className={handles.luContent}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>{item.label}</h3>
          <p>
            <b>{item.name}</b>: escolha <b>uma</b>
            {item.options.length > 0 && item.freeText
              ? ' opção da lista ou escreva a sua.'
              : item.options.length > 0
                ? ' opção da lista.'
                : '.'}
          </p>
        </div>
        <div className={handles.luFilterRow}>
          <span className={handles.luCounter}>
            Escolhido <b>{value ? 1 : 0}/1</b>
          </span>
        </div>
        {item.options.length > 0 && (
          <div
            className={handles.luChoices}
            role="radiogroup"
            aria-label={item.label}
          >
            {item.options.map((o) => (
              <LevelUpChoice
                key={o}
                name={o}
                selected={value === o}
                onHover={() => undefined}
                onSelect={() => {
                  // Escolher de novo a mesma opção desfaz, como nas outras listas.
                  set(value === o ? '' : o);
                  sheetSounds.play(value === o ? 'unpick' : 'pick');
                }}
              />
            ))}
          </div>
        )}
        {item.freeText && (
          <div className={handles.luFreeRow}>
            <label className={handles.luFreeLabel}>
              <span>{item.label}</span>
              <input
                className={handles.luFreeInput}
                value={free}
                maxLength={FREE_TEXT_MAX}
                placeholder="Escreva e tecle Enter"
                onChange={(e) => setFree(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    add();
                  }
                }}
              />
            </label>
            <button
              type="button"
              className={handles.luFreeAdd}
              disabled={!free.trim()}
              onClick={add}
            >
              Usar este
            </button>
            {written && (
              <span className={handles.luFreeChips}>
                <button
                  type="button"
                  className={handles.luFreeChip}
                  onClick={() => set('')}
                  aria-label={`Remover ${written}`}
                >
                  {written} ×
                </button>
              </span>
            )}
          </div>
        )}
      </div>
      <LevelUpDetail
        kind={item.label}
        title={item.name}
        body={item.description}
      />
    </div>
  );
};

export default FeatureChoiceStep;
