'use client';

import type { KeyboardEventHandler, Ref } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';

import { GaugeIcon, QuillIcon, SwapIcon, UnansweredIcon } from '../../../Icons';
import { QUICK_LINKS } from '../navItems';
import PortalQuickMenuHandles from './handles';

interface IProps {
  ref: Ref<HTMLDivElement>;
  id: string;
  forumOrigin: string;
  // Forum admin, moderator or narrator.
  staff: boolean;
  simple: boolean;
  onSimpleChange: (on: boolean) => void;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
}

/** The "Ações rápidas" popover, shared by the bar item and the floating button. */
const QuickMenu = ({
  ref,
  id,
  forumOrigin,
  staff,
  simple,
  onSimpleChange,
  onKeyDown,
}: IProps) => {
  const handles = useCssHandles(PortalQuickMenuHandles);
  const links = [
    { ...QUICK_LINKS.mine, icon: QuillIcon },
    ...(staff ? [{ ...QUICK_LINKS.unanswered, icon: UnansweredIcon }] : []),
    { ...QUICK_LINKS.accounts, icon: SwapIcon },
  ];

  return (
    <div
      ref={ref}
      id={id}
      className={handles.portalQuickPanel}
      role="group"
      aria-label="Ações rápidas"
      onKeyDown={onKeyDown}
    >
      <p className={handles.portalQuickTitle} aria-hidden="true">
        Ações rápidas
      </p>
      {links.map((link) => (
        <a
          key={link.href}
          className={handles.portalQuickItem}
          href={forumOrigin + link.href}
          target="_top"
        >
          <link.icon className={handles.portalQuickItemIcon} />
          <span>{link.label}</span>
        </a>
      ))}
      <button
        type="button"
        role="switch"
        aria-checked={simple}
        className={`${handles.portalQuickItem} ${handles.portalQuickItem}--switch`}
        onClick={() => onSimpleChange(!simple)}
      >
        <GaugeIcon className={handles.portalQuickItemIcon} />
        <span>Modo visual leve</span>
        <span className={handles.portalQuickTrack} />
      </button>
    </div>
  );
};

export default QuickMenu;
