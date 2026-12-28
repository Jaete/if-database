'use client';

import type { IMedalAccount } from '@/lib/medal';
import { useCssHandles } from '@/hooks/useCssHandles';
import AdventurePortrait from '../../AdventurePortrait';
import AccountLineHandles from './handles';

interface IProps {
  account: IMedalAccount;
}

const AccountLine = ({ account }: IProps) => {
  const handles = useCssHandles(AccountLineHandles);
  return (
    <>
      <AdventurePortrait name={account.name} image={account.image} size="sm" />
      <span className={handles.medalAccountNames}>
        <b className={handles.medalAccountName}>{account.name}</b>
        <span className={handles.medalAccountSub}>
          conta {account.account ?? `nº ${account.forumUserId}`}
        </span>
      </span>
    </>
  );
};

export default AccountLine;
