'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { DiscordState, IScreenNote } from '@/lib/alertScreen';
import InlineNotice from '../../InlineNotice';
import { AlertIcon, CheckIcon, ClockIcon, InfoIcon } from '../../Icons';
import ChannelCardHandles from './handles';
import '@/styles/components/alertChannels.scss';

interface IProps {
  id: 'discord' | 'obsidian';
  name: string;
  state: DiscordState;
  info: ReactNode;
  actions?: ReactNode;
  note?: IScreenNote;
  onDismissNote: () => void;
  children?: ReactNode;
}

export const SEALS = {
  on: { tone: 'ok', Icon: CheckIcon, text: 'Conectado' },
  paused: { tone: 'warn', Icon: ClockIcon, text: 'Pausado' },
  away: { tone: 'err', Icon: AlertIcon, text: 'Fora do servidor' },
  off: { tone: null, Icon: null, text: 'Não conectado' },
  soon: { tone: null, Icon: ClockIcon, text: 'Em breve' },
} as const;

/** Fixed explanation inside a channel: not a live announcement. */
export const ChannelNote = ({ children }: { children: ReactNode }) => {
  const handles = useCssHandles(ChannelCardHandles);
  return (
    <div className={handles.avNote}>
      <InfoIcon />
      <p>{children}</p>
    </div>
  );
};

/** One destination of the alerts: name, status seal, actions and details. */
const ChannelCard = ({
  id,
  name,
  state,
  info,
  actions,
  note,
  onDismissNote,
  children,
}: IProps) => {
  const handles = useCssHandles(ChannelCardHandles);
  const { tone, Icon, text } = SEALS[state];
  return (
    <section className={handles.avChannel} aria-labelledby={`av-h-${id}`}>
      <div className={handles.avChannelTop}>
        <div>
          <div className={handles.avChannelName}>
            <h3
              id={`av-h-${id}`}
              className={handles.avChannelTitle}
              tabIndex={-1}
            >
              {name}
            </h3>
            <span
              className={`${handles.avSeal}${
                tone ? ` ${applyModifiers(handles.avSeal, tone)}` : ''
              }`}
            >
              {Icon && <Icon />}
              {text}
            </span>
          </div>
          <p className={handles.avChannelInfo}>{info}</p>
        </div>
        {actions && <div className={handles.avChannelActions}>{actions}</div>}
      </div>
      {note && (
        <InlineNotice tone={note.tone} onDismiss={onDismissNote}>
          {note.text}
        </InlineNotice>
      )}
      {children}
    </section>
  );
};

export default ChannelCard;
