'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  ALERT_ROWS,
  discordState,
  hasKind,
  obsidianState,
  ofType,
  type AlertKindKey,
  type ChannelType,
  type IAlertOverview,
} from '@/lib/alertScreen';
import AlertSwitch from '../AlertSwitch';
import { SEALS } from '../ChannelCard';
import InlineNotice from '../../InlineNotice';
import { CheckIcon } from '../../Icons';
import AlertSettingsHandles from '../handles';
import AlertMatrixHandles from './handles';
import '@/styles/components/alertMatrix.scss';

interface IProps {
  data: IAlertOverview;
  error: boolean;
  onToggle: (type: ChannelType, kind: AlertKindKey) => void;
  onDismissError: () => void;
}

const CHANNELS: ChannelType[] = ['discord', 'obsidian'];

/** Which alert arrives in which channel. */
const AlertMatrix = ({ data, error, onToggle, onDismissError }: IProps) => {
  const handles = useCssHandles(AlertMatrixHandles);
  const shared = useCssHandles(AlertSettingsHandles);
  const status = {
    discord: SEALS[discordState(data)].text,
    obsidian: SEALS[obsidianState(data)].text,
  };
  const usable = (type: ChannelType) => ofType(data.channels, type).length > 0;
  const none = !data.channels.length;

  return (
    <section className={shared.avSection} aria-labelledby="av-h-matrix">
      <h2 id="av-h-matrix" className={shared.avHeading}>
        Quais avisos você recebe
      </h2>
      <p className={shared.avSub}>
        São os mesmos avisos do sino.{' '}
        {none
          ? 'Conecte o Discord ou o Obsidian para escolher.'
          : 'Cada mudança vale na hora.'}
      </p>
      <div className={shared.avBox}>
        <table className={handles.avMatrix}>
          <thead>
            <tr>
              <th scope="col">
                <b>Aviso</b>
              </th>
              <th scope="col" className={handles.avMatrixChannel}>
                <b>Sino</b>
                <small>Fórum</small>
              </th>
              <th scope="col" className={handles.avMatrixChannel}>
                <b id="av-col-discord">Discord</b>
                <small>{status.discord}</small>
              </th>
              <th scope="col" className={handles.avMatrixChannel}>
                <b id="av-col-obsidian">Obsidian</b>
                <small>{status.obsidian}</small>
              </th>
            </tr>
          </thead>
          <tbody>
            {ALERT_ROWS.map(({ kind, title, hint }) => (
              <tr key={kind}>
                <th scope="row">
                  <b id={`av-row-${kind}`}>{title}</b>
                  <small>{hint}</small>
                </th>
                <td className={handles.avMatrixChannel}>
                  <CheckIcon className={handles.avMatrixAlways} />
                  <span className={shared.avSr}>Sempre ligado</span>
                </td>
                {CHANNELS.map((type) => (
                  <td key={type} className={handles.avMatrixChannel}>
                    <AlertSwitch
                      checked={hasKind(data.channels, type, kind)}
                      disabled={!usable(type)}
                      labelledBy={`av-row-${kind} av-col-${type}`}
                      onToggle={() => onToggle(type, kind)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {usable('discord') && (
          <p className={handles.avMatrixFoot}>
            No Discord, desligar quer dizer “não me marque”. A mensagem continua
            aparecendo no canal para todos.
          </p>
        )}
        {error && (
          <div className={handles.avMatrixError}>
            <InlineNotice tone="error" onDismiss={onDismissError}>
              A mudança não foi salva e voltou ao que era. Tente de novo.
            </InlineNotice>
          </div>
        )}
      </div>
    </section>
  );
};

export default AlertMatrix;
