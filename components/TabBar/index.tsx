'use client';

import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import TabBarHandles from './handles';
import { useTabs, type ITab } from '@/app/context/TabContext';
import '@/styles/components/tabBar.scss';

interface IProps {
  /** Takes over closing a tab, to ask first; `close` then does it. */
  beforeClose?: (tab: ITab, close: () => void) => void;
  /** No switching nor closing for now. */
  locked?: boolean;
}

const TabBar = ({ beforeClose, locked }: IProps) => {
  const handles = useCssHandles(TabBarHandles);
  const { tabs, activeTabId, setActiveTabId, closeTab } = useTabs();

  if (tabs.length === 0) return null;

  return (
    <div className={handles.tabBar}>
      <div className={handles.tabBarList}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const itemClass = isActive
            ? `${handles.tabBarItem} ${applyModifiers(handles.tabBarItem, 'active')}`
            : handles.tabBarItem;

          return (
            <button
              key={tab.id}
              type="button"
              className={itemClass}
              aria-disabled={locked || undefined}
              onClick={() => {
                if (!locked) setActiveTabId(tab.id);
              }}
            >
              <span className={handles.tabBarLabel}>{tab.label}</span>
              <span
                className={handles.tabBarCloseBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  if (locked) return;
                  if (beforeClose) beforeClose(tab, () => closeTab(tab.id));
                  else closeTab(tab.id);
                }}
                role="button"
                aria-label={`Fechar ${tab.label}`}
              >
                &times;
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default TabBar;
