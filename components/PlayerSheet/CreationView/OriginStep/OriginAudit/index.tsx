'use client';

import type { IOriginView } from '@/lib/crossEvolution';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LockIcon } from '../../../../Icons';
import LevelUpViewHandles from '../../../LevelUpView/handles';

interface IProps {
  roll: NonNullable<IOriginView['roll']>;
}

const OriginAudit = ({ roll }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  return (
    <span className={lu.luAudit}>
      <LockIcon width={11} height={11} />
      Rolado em{' '}
      {new Date(roll.at).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      })}{' '}
      · auditável <small>{roll.rollId}</small>
    </span>
  );
};

export default OriginAudit;
