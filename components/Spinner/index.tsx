import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LoadingIcon } from '../Icons';
import SpinnerHandles from './handles';
import '@/styles/components/spinner.scss';

interface IProps {
  /**
   * What is loading. With it, the spinner is a status line announced to screen
   * readers; without it, it is a decorative icon (inside a busy button).
   */
  children?: ReactNode;
}

/** Turning arc for something the server has not answered yet. */
const Spinner = ({ children }: IProps) => {
  const handles = useCssHandles(SpinnerHandles);
  const icon = <LoadingIcon className={handles.ifSpinnerIcon} />;
  if (children === undefined) return icon;
  return (
    <span className={handles.ifSpinner} role="status">
      {icon}
      <span>{children}</span>
    </span>
  );
};

export default Spinner;
