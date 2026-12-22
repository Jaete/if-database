'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { isMuted, type IAlertOverview } from '@/lib/alertScreen';
import AlertSwitch from '../AlertSwitch';
import InlineNotice from '../../InlineNotice';
import AlertSettingsHandles from '../handles';
import AdventureMutesHandles from './handles';
import '@/styles/components/alertAdventures.scss';

interface IProps {
  data: IAlertOverview;
  forumOrigin: string;
  error: boolean;
  onToggle: (topicId: number) => void;
  onDismissError: () => void;
}

const AdventureMutes = ({
  data,
  forumOrigin,
  error,
  onToggle,
  onDismissError,
}: IProps) => {
  const handles = useCssHandles(AdventureMutesHandles);
  const shared = useCssHandles(AlertSettingsHandles);
  // The choice is stored in the channels, so without one there is nowhere.
  const none = !data.channels.length;

  return (
    <section className={shared.avSection} aria-labelledby="av-h-adventures">
      <h2 id="av-h-adventures" className={shared.avHeading}>
        Avisos por aventura
      </h2>
      <p className={shared.avSub}>
        Ao silenciar uma aventura, o Discord deixa de marcar você, mas as
        mensagens dela continuam no canal. No Obsidian ela não chega. No sino
        nada muda.
        {none && ' Conecte o Discord ou o Obsidian para silenciar.'}
      </p>
      <div className={shared.avBox}>
        {data.adventures.length ? (
          <ul className={handles.avAdventures}>
            {data.adventures.map(({ topicId, title, narrator }) => {
              const muted = isMuted(data.channels, topicId);
              const name = title || `Aventura #${topicId}`;
              return (
                <li key={topicId}>
                  <span className={handles.avAdventureText}>
                    <a
                      href={`${forumOrigin}/t${topicId}-`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {name}
                    </a>
                    <small>
                      {narrator ? 'Você narra' : 'Você joga'}
                      {muted && (
                        <>
                          {' · '}
                          <b>Silenciada</b>
                        </>
                      )}
                    </small>
                  </span>
                  <AlertSwitch
                    checked={!muted}
                    disabled={none}
                    labelledBy={`av-adventure-${topicId}`}
                    onToggle={() => onToggle(topicId)}
                  />
                  <span className={shared.avSr} id={`av-adventure-${topicId}`}>
                    Avisar sobre {name}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={handles.avAdventureEmpty}>
            Você não está em nenhuma aventura em andamento. Quando entrar em
            uma, ela aparece aqui já ligada.
          </p>
        )}
      </div>
      {error && (
        <InlineNotice tone="error" onDismiss={onDismissError}>
          A mudança não foi salva e voltou ao que era. Tente de novo.
        </InlineNotice>
      )}
    </section>
  );
};

export default AdventureMutes;
