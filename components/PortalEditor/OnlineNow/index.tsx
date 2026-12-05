'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ageLabel, onlineLines } from '../feedSource';
import { AlertIcon, RefreshIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import { useOnlinePreview } from '../ForumPreview/useFeedPreview';
import OnlineNowHandles from './handles';
import '@/styles/components/onlineNow.scss';

interface IProps {
  /** Reloads the live preview, which only reads the forum when it loads. */
  onRenewed: () => void;
}

/**
 * "Agora no fórum" of the online block: the last reading of the forum home
 * page (counts, how old it is) and "Atualizar". Nothing here is stored.
 */
const OnlineNow = ({ onRenewed }: IProps) => {
  const handles = useCssHandles(OnlineNowHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const preview = useOnlinePreview(onRenewed);
  const titleId = useId();
  const { status, snapshot, now } = preview;

  const button = `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`;
  const refreshText = preview.refreshing
    ? 'Atualizando'
    : preview.cooldown > 0
      ? `Aguarde ${preview.cooldown} s`
      : 'Atualizar';
  const lines = snapshot ? onlineLines(snapshot) : null;

  return (
    <section className={handles.onlineNow} aria-labelledby={titleId}>
      <div className={handles.onlineNowTop}>
        <div className={handles.onlineNowHead}>
          <h4 className={handles.onlineNowTitle} id={titleId}>
            Agora no fórum
          </h4>
          <button
            type="button"
            className={button}
            disabled={preview.refreshing || preview.cooldown > 0}
            onClick={preview.refresh}
          >
            {preview.refreshing ? (
              <span className={handles.onlineNowSpin} aria-hidden="true" />
            ) : (
              <RefreshIcon />
            )}
            {refreshText}
          </button>
        </div>

        {/* Polite region: only state changes, never the ticking age. */}
        <div aria-live="polite">
          {status === 'loading' && (
            <p className={handles.onlineNowStatus}>
              <span className={handles.onlineNowSpin} aria-hidden="true" />
              Buscando no fórum…
            </p>
          )}
          {preview.notice && status !== 'error' && (
            <p className={handles.onlineNowMeta}>{preview.notice}</p>
          )}
        </div>
      </div>

      {status === 'error' && (
        <div
          className={`${handles.onlineNowMessage} ${applyModifiers(
            handles.onlineNowMessage,
            'error'
          )}`}
          role="alert"
        >
          <AlertIcon />
          <p>
            <b>O fórum não respondeu:</b>{' '}
            {snapshot
              ? 'a home mostra a última leitura que deu certo.'
              : 'a home mostra o aviso “Não foi possível consultar o fórum agora”.'}
          </p>
        </div>
      )}

      {lines && snapshot && (
        <div className={handles.onlineNowBox}>
          {status === 'error' && (
            <p className={handles.onlineNowMeta}>Última leitura boa</p>
          )}
          <p className={handles.onlineNowLine}>{lines.now}</p>
          <p className={handles.onlineNowMeta}>{lines.more}</p>
          <p className={handles.onlineNowMeta}>
            Atualizado {ageLabel(snapshot.fetchedAt, now)}. Lido da página
            inicial do fórum; se a leitura falhar, a home mostra a última que
            deu certo.
          </p>
        </div>
      )}
    </section>
  );
};

export default OnlineNow;
