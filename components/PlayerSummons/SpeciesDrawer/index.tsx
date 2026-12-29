'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type { IInvokerContext } from '@/lib/summon/formula';
import Drawer from '@/components/Drawer';
import DrawerContent from '@/components/DrawerContent';
import DrawerHeader from '@/components/DrawerHeader';
import SummonData from '@/components/SummonData';
import { useTopEscape } from '../useTopEscape';

interface IProps {
  link: IPlayerSummonView;
  /** Grows on each request, so the same link can be opened again. */
  turn: number;
  invoker: IInvokerContext;
}

const EVENT_KEY = 'player-summon';
const ID = 'player-summon-drawer';

/** The species over the player's drawer, read with this link's numbers. */
const SpeciesDrawer = ({ link, turn, invoker }: IProps) => {
  const opener = useRef<HTMLElement | null>(null);

  // While open, everything under it is inert: focus cannot reach the covered
  // player drawer, so no other layer can be opened on top from there.
  useEffect(() => {
    const drawer = document.getElementById(ID);
    if (!drawer) return;
    // The panel and its overlay.
    const own = [drawer, drawer.nextElementSibling];
    let covered: Element[] = [];
    const release = () => {
      covered.forEach((el) => {
        // A drawer that closed meanwhile keeps its own `inert`.
        if (el.getAttribute('aria-hidden') !== 'true') {
          el.removeAttribute('inert');
        }
      });
      covered = [];
    };
    const observer = new MutationObserver(() => {
      if (drawer.getAttribute('aria-hidden') === 'false') {
        if (covered.length) return;
        covered = [...document.body.children].filter(
          (el) => !own.includes(el) && !el.hasAttribute('inert')
        );
        covered.forEach((el) => el.setAttribute('inert', ''));
        return;
      }
      release();
      // The drawer could not give focus back while the opener was inert.
      const active = document.activeElement;
      if (!active || active === document.body || drawer.contains(active)) {
        opener.current?.focus({ preventScroll: true });
      }
    });
    observer.observe(drawer, { attributeFilter: ['aria-hidden'] });
    return () => {
      observer.disconnect();
      release();
    };
  }, []);

  useEffect(() => {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement ? active : null;
    // A frame later, so the panel exists closed and can slide in.
    const frame = requestAnimationFrame(() =>
      window.dispatchEvent(new CustomEvent(`${EVENT_KEY}:open`))
    );
    return () => cancelAnimationFrame(frame);
  }, [turn]);

  useTopEscape(() => {
    const drawer = document.getElementById(ID);
    if (drawer?.getAttribute('aria-hidden') !== 'false') return false;
    window.dispatchEvent(new CustomEvent(`${EVENT_KEY}:close`));
  });

  // In `body`: inside the transformed drawer, `fixed` would be relative to it.
  return createPortal(
    <Drawer eventKey={EVENT_KEY} id={ID}>
      <DrawerHeader eventKey={EVENT_KEY} />
      {/* Remounted on each request: it starts at the top. */}
      <DrawerContent key={`${link._id}-${turn}`}>
        <SummonData
          summon={link.summon}
          use={link.category ?? 'summon'}
          invoker={invoker}
          initialFormId={link.formId}
        />
      </DrawerContent>
    </Drawer>,
    document.body
  );
};

export default SpeciesDrawer;
