'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from '../Icons';
import InlineNoticeHandles from './handles';
import '@/styles/components/inlineNotice.scss';

interface IProps {
  tone: 'success' | 'error' | 'info';
  children: React.ReactNode;
  /** Shows the dismiss button. */
  onDismiss?: () => void;
}

/**
 * Inline feedback strip (this project has no toasts). Errors are announced
 * assertively (`alert`), the others politely (`status`).
 */
const InlineNotice = ({ tone, children, onDismiss }: IProps) => {
  const handles = useCssHandles(InlineNoticeHandles);
  const Icon =
    tone === 'error' ? AlertIcon : tone === 'success' ? CheckIcon : InfoIcon;
  return (
    <div
      className={`${handles.inlineNotice} ${applyModifiers(handles.inlineNotice, tone)}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon />
      <p className={handles.inlineNoticeText}>{children}</p>
      {onDismiss && (
        <button
          type="button"
          className={handles.inlineNoticeClose}
          onClick={onDismiss}
          aria-label="Dispensar aviso"
        >
          <CloseIcon />
        </button>
      )}
    </div>
  );
};

export default InlineNotice;
