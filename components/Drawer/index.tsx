'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useDrawer } from './useDrawer';
import DrawerHandles from './handles';
import '@/styles/components/drawer.scss';

interface IProps {
  children: ReactNode;
  side?: 'right' | 'left';
  eventKey?: string;
  id?: string;
}

const Drawer = ({
  children,
  side = 'right',
  eventKey = 'drawer',
  id = 'creature-drawer',
}: IProps) => {
  const handles = useCssHandles(DrawerHandles);
  const { isOpen, handleClose, drawerRef } = useDrawer(eventKey);

  const drawerClassName = [
    handles.drawer,
    side === 'left' ? applyModifiers(handles.drawer, 'left') : '',
    isOpen ? applyModifiers(handles.drawer, 'open') : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div
        ref={drawerRef}
        className={drawerClassName}
        id={id}
        tabIndex={-1}
        aria-hidden={!isOpen}
        // Off-screen but still in the DOM: keep it out of the tab order.
        inert={!isOpen}
      >
        {children}
      </div>

      <div
        className={`${handles.drawerOverlay}${isOpen ? ` ${applyModifiers(handles.drawerOverlay, 'visible')}` : ''}`}
        onClick={handleClose}
        aria-hidden="true"
      />
    </>
  );
};

export default Drawer;
