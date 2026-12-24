'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../../../InlineNotice';
import LevelUpViewHandles from '../../LevelUpView/handles';

interface IProps {
  className: string;
}

/** A class 2.0 the staff has not published yet: nothing of it is offered. */
const KitLocked = ({ className }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  return (
    <div className={`${lu.luContent} ${lu.luContent}--single`}>
      <div className={lu.luPane}>
        <InlineNotice tone="info">
          {className} está em reformulação: escolha outra classe.
        </InlineNotice>
      </div>
    </div>
  );
};

export default KitLocked;
