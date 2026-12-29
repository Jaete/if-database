'use client';

import { alertLabel, type AlertOp, type IBellAlert } from '@/lib/portalAlerts';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useAlertsBell } from './useAlertsBell';
import { useAlertsFeed, type IAlertsFeed } from './useAlertsFeed';

import BellIcon from '@/components/Icons/BellIcon';
import CloseIcon from '@/components/Icons/CloseIcon';
import PortalAlertsBellHandles from './handles';

interface IProps {
  forumOrigin: string;
  userId: number;
  dismissed: string[];
  seen: string[];
  read: string[];
  onMark: (op: AlertOp, ids: string[]) => void;
}

const NO_FEED: IAlertsFeed = { live: false, alerts: [] };

/**
 * Bell of adventure alerts in the top bar: copy of the forum's
 * (.forum-frontend/aventura-avisos.js), with its button, panel and 8 s strip.
 */
const AlertsBell = ({
  forumOrigin,
  userId,
  dismissed,
  seen,
  read,
  onMark,
}: IProps) => {
  const handles = useCssHandles(PortalAlertsBellHandles);
  const feed = useAlertsFeed(userId);
  const {
    rootRef,
    buttonRef,
    stripRef,
    open,
    rows,
    shown,
    voice,
    count,
    total,
    follow,
    toggle,
    openFromStrip,
    closeStrip,
    onBlur,
    dismiss,
    restore,
  } = useAlertsBell({
    alerts: (feed ?? NO_FEED).alerts,
    dismissed,
    seen,
    read,
    onMark,
  });

  if (!feed) return null;

  const action = handles.portalAlertsAction;
  const primary = `${action} ${action}--go`;

  const topicLink = (alert: IBellAlert) => (
    <a
      className={primary}
      href={forumOrigin + alert.path}
      target="_top"
      aria-label={`Ir para o tópico: ${alert.title}`}
      onClick={() => follow(alert.id)}
      // Middle button: opened in a new tab.
      onAuxClick={(event) => event.button === 1 && follow(alert.id)}
    >
      Ir para o tópico
    </a>
  );

  const single = shown.length === 1 ? shown[0] : null;

  return (
    <>
      <div
        ref={rootRef}
        className={`${handles.portalAlerts}${open ? ` ${handles.portalAlerts}--open` : ''}`}
        onBlur={onBlur}
      >
        <button
          ref={buttonRef}
          type="button"
          className={`${handles.portalAlertsButton}${count ? ` ${handles.portalAlertsButton}--active` : ''}`}
          data-count={count ? (count > 9 ? '9+' : count) : undefined}
          aria-label={`Avisos de aventura, ${
            count
              ? `${count} ${count > 1 ? 'avisos novos' : 'aviso novo'}`
              : total
                ? `${total} ${total > 1 ? 'avisos' : 'aviso'}`
                : 'nenhum aviso'
          }`}
          aria-expanded={open}
          aria-controls="portal-alerts-panel"
          onClick={toggle}
        >
          <BellIcon className={handles.portalAlertsBell} />
          <span aria-hidden="true">Avisos</span>
        </button>
        <section
          id="portal-alerts-panel"
          className={handles.portalAlertsPanel}
          aria-label="Avisos de aventura"
          hidden={!open}
        >
          {open && (
            <>
              <h2 className={handles.portalAlertsTitle}>Avisos de aventura</h2>
              {rows.length === 0 ? (
                <p className={handles.portalAlertsEmpty}>
                  <b className={handles.portalAlertsEmptyTitle}>Nenhum aviso</b>
                  {feed.live
                    ? 'Você é avisado aqui quando só faltar a sua postagem ou, se for o narrador, quando todos os jogadores já tiverem postado.'
                    : 'Você será avisado aqui quando for a sua vez de postar numa aventura.'}
                </p>
              ) : (
                <ul className={handles.portalAlertsList}>
                  {rows.map((alert) =>
                    dismissed.includes(alert.id) ? (
                      <li
                        key={alert.id}
                        className={`${handles.portalAlertsItem} ${handles.portalAlertsItem}--quiet`}
                      >
                        <span>Dispensado até a próxima rodada.</span>
                        <button
                          type="button"
                          className={primary}
                          data-undo={alert.id}
                          aria-label={`Desfazer: ${alert.title}`}
                          onClick={() => restore(alert.id)}
                        >
                          Desfazer
                        </button>
                      </li>
                    ) : (
                      <li key={alert.id} className={handles.portalAlertsItem}>
                        <span className={handles.portalAlertsKind}>
                          {alertLabel(alert)}
                        </span>
                        <span className={handles.portalAlertsName}>
                          {alert.title}
                        </span>
                        <div className={handles.portalAlertsActions}>
                          {alert.path && topicLink(alert)}
                          <button
                            type="button"
                            className={action}
                            data-dismiss={alert.id}
                            aria-label={`Dispensar aviso: ${alertLabel(alert)}, ${alert.title}`}
                            onClick={() => dismiss(alert.id)}
                          >
                            Dispensar
                          </button>
                        </div>
                      </li>
                    )
                  )}
                </ul>
              )}
              {/* A page of the app: usePortalGo carries the login to it. */}
              <a
                className={handles.portalAlertsMore}
                href="/avisos"
                target="_top"
              >
                Receber no Discord ou no Obsidian
              </a>
            </>
          )}
        </section>
      </div>
      {shown.length > 0 && (
        <div
          ref={stripRef}
          className={handles.portalAlertsStrip}
          role="group"
          aria-label="Aviso novo"
          // No focus by mouse: a scrolled page must not pull the bar back.
          onMouseDown={(event) => event.preventDefault()}
        >
          <p className={handles.portalAlertsStripText}>
            <span className={handles.portalAlertsKind}>
              {!single ? (
                `${shown.length} avisos novos`
              ) : single.kind === 'allPosted' ? (
                <>
                  Todos{' '}
                  <span className={handles.portalAlertsExtra}>
                    os jogadores{' '}
                  </span>
                  já postaram
                </>
              ) : (
                alertLabel(single)
              )}
            </span>
            <span className={handles.portalAlertsName}>
              {single ? single.title : 'em aventuras diferentes'}
            </span>
          </p>
          {single ? (
            single.path && topicLink(single)
          ) : (
            <button type="button" className={primary} onClick={openFromStrip}>
              Ver avisos
            </button>
          )}
          <button
            type="button"
            className={`${action} ${action}--close`}
            aria-label="Fechar faixa"
            onClick={closeStrip}
          >
            <CloseIcon className={handles.portalAlertsCloseIcon} />
          </button>
        </div>
      )}
      <div className={handles.portalAlertsVoice} aria-live="polite">
        {voice}
      </div>
    </>
  );
};

export default AlertsBell;
