'use client';

import { useId, useLayoutEffect } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useQuickMenu } from '../useQuickMenu';
import { useQuickTheme } from '../useQuickTheme';
import { useFloatingDrag } from './useFloatingDrag';

import { QuickActionsIcon } from '../../../Icons';
import QuickMenu from '../QuickMenu';
import ThemeGlyph from '../ThemeGlyph';
import PortalQuickMenuHandles from '../QuickMenu/handles';
import PortalFloatingActionsHandles from './handles';

interface IProps {
  forumOrigin: string;
  loggedIn: boolean;
  staff: boolean;
  simple: boolean;
  onSimpleChange: (on: boolean) => void;
}

/** Draggable button below 750px. Guests get the two switches themselves. */
const FloatingActions = ({
  forumOrigin,
  loggedIn,
  staff,
  simple,
  onSimpleChange,
}: IProps) => {
  const handles = useCssHandles(PortalFloatingActionsHandles);
  const menuHandles = useCssHandles(PortalQuickMenuHandles);
  const panelId = useId();
  const { open, triggerRef, panelRef, close, toggle, onPanelKeyDown } =
    useQuickMenu();
  const { boxRef, handlers } = useFloatingDrag(close, (byKeyboard) => {
    if (loggedIn) toggle(byKeyboard);
    else onSimpleChange(!simple);
  });
  const { isDark, animateGlyph, toggleTheme } = useQuickTheme();

  // Opens toward the side of the screen that has room.
  useLayoutEffect(() => {
    const box = boxRef.current;
    const panel = panelRef.current;
    if (!open || !box || !panel) return;
    const rect = box.getBoundingClientRect();
    const above = rect.top - 16;
    const below = window.innerHeight - rect.bottom - 16;
    panel.style.maxHeight = '';
    const down = panel.offsetHeight > above && below > above;
    if (down) panel.dataset.below = '';
    else delete panel.dataset.below;
    panel.style.maxHeight = `${down ? below : above}px`;
  }, [open, staff, boxRef, panelRef]);

  return (
    <div ref={boxRef} className={handles.portalQuickFloating}>
      {loggedIn ? (
        <button
          ref={triggerRef}
          type="button"
          className={handles.portalQuickButton}
          aria-label="Ações rápidas"
          title="Ações rápidas"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          {...handlers}
        >
          <QuickActionsIcon className={handles.portalQuickButtonIcon} />
        </button>
      ) : (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={simple}
            className={`${handles.portalQuickButton} ${handles.portalQuickButton}--light`}
            {...handlers}
          >
            <span>Modo visual leve</span>
            <span className={menuHandles.portalQuickTrack} />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label="Modo escuro"
            className={handles.portalQuickButton}
            onClick={toggleTheme}
          >
            <ThemeGlyph
              className={handles.portalQuickButtonIcon}
              animated={animateGlyph}
            />
          </button>
        </>
      )}
      {loggedIn && open && (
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
    </div>
  );
};

export default FloatingActions;
