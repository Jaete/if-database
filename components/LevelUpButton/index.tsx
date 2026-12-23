import type { ComponentProps } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import Spinner from '../Spinner';
import LevelUpButtonHandles from './handles';
import '@/styles/components/levelUpButton.scss';

interface IProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
  /** Waiting for the server: spinner beside the label, no second click. */
  busy?: boolean;
}

/** O botão das telas de XP e de subida: primário, secundário, fantasma e perigo. */
const LevelUpButton = ({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  busy,
  disabled,
  children,
  ...rest
}: IProps) => {
  const handles = useCssHandles(LevelUpButtonHandles);
  return (
    <button
      type={type}
      className={`${handles.luBtn} ${handles.luBtn}--${variant}${
        size === 'lg' ? ` ${handles.luBtn}--lg` : ''
      }${className ? ` ${className}` : ''}`}
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
};

export default LevelUpButton;
