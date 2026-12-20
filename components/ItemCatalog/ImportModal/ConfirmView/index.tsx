'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ItemButton from '../../../ItemButton';
import Modal from '../../../Modal';
import ItemImportConfirmViewHandles from './handles';

export interface IConfirmNumber {
  value: number;
  label: string;
  tone: 'ok' | 'lose' | 'zero';
}

interface IProps {
  // A frase de cima: o que a gravação cria e atualiza.
  children: ReactNode;
  numbers: IConfirmNumber[];
  // Linhas a mais depois dos números (ex.: o que acontece com as colunas).
  extra?: ReactNode;
  // O "Entendi": só quando a gravação pesa (sai da loja, muda ficha).
  ackText?: string;
  ack: boolean;
  onAck: (ack: boolean) => void;
  label: string;
  onBack: () => void;
  onApply: () => void;
}

/** A caixa "Gravar no catálogo?": a frase, os números e os botões. */
const ConfirmView = ({
  children,
  numbers,
  extra,
  ackText,
  ack,
  onAck,
  label,
  onBack,
  onApply,
}: IProps) => {
  const handles = useCssHandles(ItemImportConfirmViewHandles);
  return (
    <Modal
      isOpen
      onClose={onBack}
      eyebrow="Aplicar importação"
      title="Gravar no catálogo?"
    >
      <div className={handles.itemImpConf}>
        <p>{children}</p>
        <div className={handles.itemImpConfBig}>
          {numbers.map((n) => (
            <div key={n.label}>
              <b
                className={`${handles.itemImpConfNum} ${applyModifiers(handles.itemImpConfNum, n.tone)}`}
              >
                {n.value}
              </b>
              <span>{n.label}</span>
            </div>
          ))}
        </div>
        {extra}
        {ackText && (
          <label className={handles.itemImpConfAck}>
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => onAck(e.target.checked)}
            />
            <span>{ackText}</span>
          </label>
        )}
        <div className={handles.itemImpConfActs}>
          <ItemButton onClick={onBack}>Voltar à revisão</ItemButton>
          <ItemButton
            variant="primary"
            data-autofocus
            disabled={!!ackText && !ack}
            onClick={onApply}
          >
            {label}
          </ItemButton>
        </div>
      </div>
    </Modal>
  );
};

export default ConfirmView;
