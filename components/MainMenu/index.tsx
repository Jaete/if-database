import Link from 'next/link';

import { useCssHandles } from '@/hooks/useCssHandles';
import MainMenuHandles from './handles';
import '@/styles/components/mainMenu.scss';

const MainMenu = () => {
  const handles = useCssHandles(MainMenuHandles);

  return (
    <div className={handles.menuContainer}>
      <div className={handles.titleContainer}>
        <h1 className={handles.title}>Isekai Fantasy</h1>
        <span className={handles.subtitle}>Editor</span>
      </div>

      <nav className={handles.menuList}>
        <div className={handles.menuItem}>
          <Link href="/monsters" className={handles.menuLink} prefetch={false}>
            Bestiário
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/citizens" className={handles.menuLink} prefetch={false}>
            Cidadãos
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/classes" className={handles.menuLink} prefetch={false}>
            Classes
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/races" className={handles.menuLink} prefetch={false}>
            Raças
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/spells" className={handles.menuLink} prefetch={false}>
            Grimório
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/talents" className={handles.menuLink} prefetch={false}>
            Talentos
          </Link>
        </div>
        <div className={handles.menuItem}>
          <Link href="/items" className={handles.menuLink} prefetch={false}>
            Itens
          </Link>
        </div>
      </nav>
    </div>
  );
};

export default MainMenu;
