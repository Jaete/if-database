'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import AbilityCardHandles from './handles';
import '@/styles/components/abilityCard.scss';

interface IProps {
  name?: React.ReactNode;
  children?: React.ReactNode;
  /** Blocks after the description, which is a paragraph. */
  footer?: React.ReactNode;
}

const AbilityCard = ({ name, children, footer }: IProps) => {
  const handles = useCssHandles(AbilityCardHandles);

  return (
    <div className={handles.abilityCard}>
      {name && <strong className={handles.abilityCardName}>{name}</strong>}
      {children && <p className={handles.abilityCardDescription}>{children}</p>}
      {footer}
    </div>
  );
};

export default AbilityCard;
