'use client';

import { useId, type ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, LoadingIcon, RefreshIcon } from '../../Icons';
import RaceButton from '../../RaceButton';
import RaceDocFooterHandles from './handles';

interface IProps {
  tone: 'ok' | 'warn' | 'err';
  title: ReactNode;
  detail?: ReactNode;
  /** Primary action label ("Criar raça", "Substituir raça"). */
  label: string;
  replace: boolean;
  /** The action cannot run yet; the message says why. */
  blocked: boolean;
  saving: boolean;
  onApply: () => void;
  onSwap: () => void;
  /** Extra action when the preview went stale ("Gerar prévia de novo"). */
  onRedo?: () => void;
}

/** Sticky bar of the preview step: what is missing and the final action. */
const Footer = ({
  tone,
  title,
  detail,
  label,
  replace,
  blocked,
  saving,
  onApply,
  onSwap,
  onRedo,
}: IProps) => {
  const handles = useCssHandles(RaceDocFooterHandles);
  const messageId = useId();
  const Icon = saving ? LoadingIcon : tone === 'ok' ? CheckIcon : AlertIcon;

  return (
    <div className={handles.raceDocFoot}>
      <p
        id={messageId}
        className={`${handles.raceDocFootMsg} ${applyModifiers(handles.raceDocFootMsg, tone)}`}
        role="status"
        aria-live="polite"
      >
        <Icon />
        <span>
          <b>{title}</b>
          {detail && <small>{detail}</small>}
        </span>
      </p>
      <div className={handles.raceDocFootActs}>
        <RaceButton variant="ghost" disabled={saving} onClick={onSwap}>
          Trocar documento
        </RaceButton>
        {onRedo && (
          <RaceButton icon={<RefreshIcon />} disabled={saving} onClick={onRedo}>
            Gerar prévia de novo
          </RaceButton>
        )}
        <RaceButton
          variant="primary"
          icon={
            saving ? <LoadingIcon /> : replace ? <RefreshIcon /> : undefined
          }
          disabled={saving}
          aria-disabled={blocked || undefined}
          aria-describedby={blocked ? messageId : undefined}
          onClick={blocked ? undefined : onApply}
        >
          {saving ? 'Gravando…' : label}
        </RaceButton>
      </div>
    </div>
  );
};

export default Footer;
