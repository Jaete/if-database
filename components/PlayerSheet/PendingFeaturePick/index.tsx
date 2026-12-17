'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { FREE_TEXT_MAX } from '@/lib/catalogPicks';
import type { IPendingFeaturePick } from '@/lib/pendingPicks';
import Modal from '@/components/Modal';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpChoice from '../LevelUpChoice';
import PendingFeaturePickHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/pendingPick.scss';

interface IProps {
  item: IPendingFeaturePick;
  /** Staff em edição: a escolha entra no rascunho em vez de gravar na hora. */
  staff: boolean;
  /** Devolve o erro do servidor, ou `null` se deu certo. */
  onChoose: (value: string) => Promise<string | null>;
  onClose: () => void;
}

/**
 * Responde uma característica que manda escolher algo que não é talento (a arma
 * inicial do Armeiro): é UMA resposta. Lista fechada vira cartas; com texto
 * livre, as opções viram sugestões e o campo aceita o que o texto deixou aberto.
 * O servidor confere a opção e o limite do texto de novo.
 */
const PendingFeaturePick = ({ item, staff, onChoose, onClose }: IProps) => {
  const handles = useCssHandles(PendingFeaturePickHandles);
  const [value, setValue] = useState('');
  const [free, setFree] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Um valor que não é opção da lista foi escrito à mão: vira o chip.
  const written = value && !item.options.includes(value) ? value : '';
  const applyFree = () => {
    const text = free.trim();
    if (!text) return;
    setValue(text);
    setFree('');
  };

  const confirm = async () => {
    setSaving(true);
    setError('');
    const failure = await onChoose(value);
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Modal isOpen onClose={onClose} title={item.name} eyebrow={item.label}>
      <div className={handles.pendingPickBody}>
        <p className={handles.pendingPickHint}>
          Escolha <b>uma</b>
          {item.options.length > 0 && item.freeText
            ? ' opção da lista ou escreva a sua.'
            : item.options.length > 0
              ? ' opção da lista.'
              : '.'}
        </p>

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
                // Escolher de novo a mesma opção desfaz, como na subida.
                onSelect={() => setValue(value === o ? '' : o)}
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
                    applyFree();
                  }
                }}
              />
            </label>
            <button
              type="button"
              className={handles.luFreeAdd}
              disabled={!free.trim()}
              onClick={applyFree}
            >
              Usar este
            </button>
            {written && (
              <span className={handles.luFreeChips}>
                <button
                  type="button"
                  className={handles.luFreeChip}
                  onClick={() => setValue('')}
                  aria-label={`Remover ${written}`}
                >
                  {written} ×
                </button>
              </span>
            )}
          </div>
        )}

        {error && (
          <p className={handles.pendingPickError} role="alert">
            {error}
          </p>
        )}

        <div className={handles.pendingPickActions}>
          <LevelUpButton variant="ghost" onClick={onClose}>
            Cancelar
          </LevelUpButton>
          <LevelUpButton
            variant="primary"
            disabled={!value || saving}
            onClick={confirm}
          >
            {staff ? 'Escolher (entra no rascunho)' : 'Confirmar escolha'}
          </LevelUpButton>
        </div>
      </div>
    </Modal>
  );
};

export default PendingFeaturePick;
