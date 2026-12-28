'use client';

import { useId } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useQuickMenu } from '../useQuickMenu';
import { useQuickTheme } from '../useQuickTheme';
import { useAnchoredPanel } from './useAnchoredPanel';

import { ChevronDownIcon, QuickActionsIcon } from '../../../Icons';
import QuickMenu from '../QuickMenu';
import ThemeGlyph from '../ThemeGlyph';
import PortalHeaderHandles from '../handles';
import PortalQuickMenuHandles from '../QuickMenu/handles';
import PortalQuickActionsHandles from './handles';

interface IProps {
  forumOrigin: string;
  loggedIn: boolean;
  staff: boolean;
  simple: boolean;
  onSimpleChange: (on: boolean) => void;
}

/** Top bar item (750px and up). Guests get the two switches themselves. */
const QuickActions = ({
  forumOrigin,
  loggedIn,
  staff,
  simple,
  onSimpleChange,
}: IProps) => {
  const handles = useCssHandles(PortalQuickActionsHandles);
  const header = useCssHandles(PortalHeaderHandles);
  const menuHandles = useCssHandles(PortalQuickMenuHandles);
  const panelId = useId();
  const { open, triggerRef, panelRef, close, toggle, onPanelKeyDown } =
    useQuickMenu();
  useAnchoredPanel(open, triggerRef, panelRef, close);
  const { isDark, animateGlyph, toggleTheme } = useQuickTheme();

  // The bar link classes keep icon and text level with the sibling items.
  const trigger = `${header.portalHeaderLink} ${handles.portalQuickTrigger}`;

  return (
    <li className={`${header.portalHeaderItem} ${handles.portalQuickBar}`}>
      {loggedIn ? (
        <>
          <button
            ref={triggerRef}
            type="button"
            className={trigger}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={(event) => toggle(event.detail === 0)}
          >
            <QuickActionsIcon className={header.portalHeaderIcon} />
            <span className={handles.portalQuickLabel}>
              Ações rápidas
              <ChevronDownIcon className={handles.portalQuickCaret} />
            </span>
          </button>
          {open && (
            <QuickMenu
              ref={panelRef}
              id={panelId}
              forumOrigin={forumOrigin}
              staff={staff}
              simple={simple}
              onSimpleChange={onSimpleChange}
              onKeyDown={onPanelKeyDown}
            />
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={simple}
            aria-label="Modo visual leve"
            className={trigger}
            onClick={() => onSimpleChange(!simple)}
          >
            <span className={menuHandles.portalQuickTrack} />
            <span className={handles.portalQuickLabel}>Modo leve</span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label="Modo escuro"
            className={trigger}
            onClick={toggleTheme}
          >
            <ThemeGlyph
              className={header.portalHeaderIcon}
              animated={animateGlyph}
            />
            <span className={handles.portalQuickLabel}>Tema</span>
          </button>
        </>
      )}
    </li>
  );
};

export default QuickActions;
