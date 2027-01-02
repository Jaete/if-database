import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import Modal from '../Modal';
import ConfirmModalHandles from './handles';
import '@/styles/components/confirmModal.scss';

interface IProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `primary` para ações que não destroem nada (publicar, salvar). */
  variant?: 'danger' | 'primary';
  /** Extra detail under the message. */
  children?: ReactNode;
}

const ConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Excluir',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  children,
}: IProps) => {
  const handles = useCssHandles(ConfirmModalHandles);

  const handleConfirm = () => {
    onConfirm();
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title ?? 'Confirmar'}>
      <div className={handles.body}>
        <p className={handles.message}>
          {message ?? 'Tem certeza que deseja realizar esta ação?'}
        </p>
        {children}
        <div className={handles.actions}>
          <button className={handles.cancelButton} onClick={onClose}>
            {cancelLabel}
          </button>
          <button
            className={`${handles.confirmButton}${
              variant === 'primary'
                ? ` ${applyModifiers(handles.confirmButton, 'primary')}`
                : ''
            }`}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ConfirmModal;
