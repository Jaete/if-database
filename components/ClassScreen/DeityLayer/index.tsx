'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { useDeityLayer } from './useDeityLayer';
import { ArrowLeftIcon } from '../../Icons';
import DeityScreen from '../../DeityScreen';
import PantheonIndex from '../../PantheonIndex';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import ScreenHandles from '../handles';
import DeityLayerHandles from './handles';
import '@/styles/components/classScreen.scss';
import '@/styles/components/deityLayer.scss';

interface IProps {
  /** Empty opens the index of deities. */
  slug: string;
  onSlugChange: (slug: string) => void;
  onClose: () => void;
}

const BASE = '/pantheon';

/**
 * The Pantheon over the class page, which stays mounted underneath. Its links
 * to deities and to its own pages are followed here, without navigating.
 */
const DeityLayer = ({ slug, onSlugChange, onClose }: IProps) => {
  const handles = useCssHandles(DeityLayerHandles);
  const shared = useCssHandles(ScreenHandles);
  const ref = useRef<HTMLDialogElement>(null);
  const [hash, setHash] = useState('');
  const { data, failed, retry } = useDeityLayer(slug);
  useEscapeLayer(true, onClose);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const follow = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    const href = (event.target as Element).closest('a')?.getAttribute('href');
    if (!href) return;
    if (href.startsWith('#')) {
      event.preventDefault();
      setHash(href.slice(1));
      // The same anchor twice changes no state: scroll to it all the same.
      document.getElementById(href.slice(1))?.scrollIntoView();
    } else if (href === BASE || href.startsWith(`${BASE}/`)) {
      event.preventDefault();
      setHash('');
      onSlugChange(href.slice(BASE.length + 1));
      ref.current?.scrollTo(0, 0);
    }
  };

  const back = (
    <button type="button" className={shared.csBack} onClick={onClose} autoFocus>
      <ArrowLeftIcon />
      Voltar à classe
    </button>
  );

  const body = () => {
    if (data && 'groups' in data) {
      return <PantheonIndex groups={data.groups} bar={back} />;
    }
    if (data) {
      return (
        <DeityScreen
          key={data.slug}
          deity={data.deity}
          order={data.order}
          registered={data.registered}
          variant="layer"
          hash={hash}
          lead={
            <>
              {back}
              <a href={BASE} className={shared.csLink}>
                Panteão
              </a>
            </>
          }
        />
      );
    }
    if (failed) {
      return (
        <div className={`${shared.cs} ${handles.deityLayerState}`}>
          <p role="status">Não foi possível carregar.</p>
          <button type="button" className={shared.csBtn} onClick={retry}>
            Tentar de novo
          </button>
          {back}
        </div>
      );
    }
    // The shape of the deity page, so the wait does not leave a hole.
    return (
      <div className={`${shared.cs} ${handles.deityLayerState}`}>
        <div className={handles.deityLayerSkeleton} aria-hidden="true">
          <span className={handles.deityLayerArt}>
            <Skeleton />
          </span>
          <span
            className={`${handles.deityLayerBar} ${applyModifiers(handles.deityLayerBar, 'title')}`}
          >
            <Skeleton />
          </span>
          <span
            className={`${handles.deityLayerBar} ${applyModifiers(handles.deityLayerBar, 'line')}`}
          >
            <Skeleton />
          </span>
          <span
            className={`${handles.deityLayerBar} ${applyModifiers(handles.deityLayerBar, 'short')}`}
          >
            <Skeleton />
          </span>
        </div>
        <SkeletonStatus>Carregando...</SkeletonStatus>
        {back}
      </div>
    );
  };

  // In the body: nested, the class screen's own modifiers would reach it.
  return createPortal(
    <dialog
      ref={ref}
      className={handles.deityLayer}
      aria-label="Divindades"
      data-deity-layer=""
      // The embed bridge: the forum modal keeps Escape and hides its X.
      data-inner-open=""
      onClickCapture={follow}
      // React events cross the portal: the page underneath must not see them.
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {body()}
    </dialog>,
    document.body
  );
};

export default DeityLayer;
