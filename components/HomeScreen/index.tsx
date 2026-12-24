'use client';

import type { IHomeContent } from '@/db/home/home';
import type { IHomeSummary } from '@/lib/homeSummary';
import { useCssHandles } from '@/hooks/useCssHandles';
import { roleLabel } from '@/lib/roles';
import { useHomeScreen } from './useHomeScreen';
import HomeScene from '../HomeScene';
import Summary from './Summary';
import ThemeSwitch from '../ThemeSwitch';
import { LogOutIcon } from '../Icons';
import HomeScreenHandles from './handles';
import '@/styles/components/homeScreen.scss';

interface IProps {
  content: IHomeContent;
  /** Null without a session. */
  summary: IHomeSummary | null;
}

const HomeScreen = ({ content, summary }: IProps) => {
  const handles = useCssHandles(HomeScreenHandles);
  const { user, groups, personal, handleLogout, isLoggingOut } =
    useHomeScreen(summary);

  return (
    <div className={handles.homeScreen}>
      <h1 className={handles.homeScreenHeading}>Isekai Fantasy</h1>
      <HomeScene content={content} groups={groups} counts={personal?.counts} />

      <div className={handles.homeScreenBody}>
        {personal && <Summary summary={personal} />}
      </div>

      <footer className={handles.homeScreenAccount}>
        <p className={handles.homeScreenUser}>
          <span className={handles.homeScreenUserName}>{user?.username}</span>
          {user?.role ? ` · ${roleLabel(user.role)}` : null}
        </p>
        <div className={handles.homeScreenTheme}>
          <ThemeSwitch />
        </div>
        <button
          type="button"
          className={handles.homeScreenLogout}
          onClick={handleLogout}
          disabled={isLoggingOut}
        >
          <LogOutIcon className={handles.homeScreenLogoutIcon} />
          {isLoggingOut ? 'Saindo...' : 'Sair'}
        </button>
      </footer>
    </div>
  );
};

export default HomeScreen;
