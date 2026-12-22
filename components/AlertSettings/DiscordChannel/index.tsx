'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { discordState, ofType, type IAlertOverview } from '@/lib/alertScreen';
import type { useAlertSettings } from '../useAlertSettings';
import { buttonClass } from '../button';
import ChannelCard, { ChannelNote } from '../ChannelCard';
import { ExternalLinkIcon } from '../../Icons';
import DiscordChannelHandles from './handles';

interface IProps {
  data: IAlertOverview;
  settings: ReturnType<typeof useAlertSettings>;
}

const DiscordChannel = ({ data, settings }: IProps) => {
  const handles = useCssHandles(DiscordChannelHandles);
  const state = discordState(data);
  const username = ofType(data.channels, 'discord')[0]?.discord?.username;
  const { channelUrl, inviteUrl } = data.discord;
  const { busy } = settings;
  const channelName = channelUrl ? (
    <a
      className={handles.avLink}
      href={channelUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      canal de avisos
    </a>
  ) : (
    'canal de avisos'
  );
  const disconnect = () =>
    settings.askConfirm({ action: 'disconnect', type: 'discord' });

  const info = {
    soon: (
      <span id="av-discord-soon">
        O bot do fórum ainda está sendo preparado. Quando ficar pronto, é por
        aqui que você conecta.
      </span>
    ),
    off: (
      <>
        O bot posta os avisos no {channelName}. Conecte sua conta para ele
        marcar você. É preciso estar no{' '}
        {inviteUrl ? (
          <a
            className={handles.avLink}
            href={inviteUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            servidor da mesa
          </a>
        ) : (
          'servidor da mesa'
        )}
        .
      </>
    ),
    away: (
      <>
        A conta <b>{username}</b> está conectada, mas não está no servidor da
        mesa. O bot não consegue marcar você até isto ser resolvido.
      </>
    ),
    paused: (
      <>
        Conta <b>{username}</b>. Durante a pausa o bot não marca você, mas as
        mensagens continuam saindo no {channelName}.
      </>
    ),
    on: (
      <>
        O bot marca <b>{username}</b> no {channelName}, no servidor da mesa.
      </>
    ),
  }[state];

  let actions = null;
  if (state === 'soon' || state === 'off') {
    actions = (
      <button
        type="button"
        id="av-discord-connect"
        className={buttonClass('primary', 'wide')}
        disabled={state === 'soon' || busy === 'discord-connect'}
        aria-describedby={state === 'soon' ? 'av-discord-soon' : undefined}
        onClick={settings.connectDiscord}
      >
        {busy === 'discord-connect' ? 'Abrindo o Discord…' : 'Conectar Discord'}
      </button>
    );
  } else if (state !== 'away') {
    actions = (
      <>
        <button
          type="button"
          id="av-discord-test"
          className={buttonClass('secondary', 'wide')}
          disabled={!!busy || state === 'paused'}
          aria-label={
            busy === 'discord-test'
              ? 'Enviando teste para o Discord'
              : 'Enviar teste para o Discord'
          }
          onClick={settings.testDiscord}
        >
          {busy === 'discord-test' ? 'Enviando…' : 'Enviar teste'}
        </button>
        <button
          type="button"
          id="av-discord-pause"
          className={buttonClass(state === 'paused' ? 'primary' : 'ghost')}
          disabled={!!busy}
          aria-label={
            state === 'paused'
              ? 'Retomar as marcações no Discord'
              : 'Pausar as marcações no Discord'
          }
          onClick={() => settings.togglePause('discord')}
        >
          {state === 'paused' ? 'Retomar' : 'Pausar'}
        </button>
        <button
          type="button"
          className={buttonClass('danger')}
          disabled={!!busy}
          aria-label="Desconectar o Discord"
          onClick={disconnect}
        >
          Desconectar
        </button>
      </>
    );
  }

  return (
    <ChannelCard
      id="discord"
      name="Discord"
      state={state}
      info={info}
      actions={actions}
      note={settings.notes.discord}
      onDismissNote={() => {
        settings.note('discord', undefined);
        settings.focusOn('av-h-discord');
      }}
    >
      <ChannelNote>
        <b>O canal é da mesa toda.</b> Quem tem acesso a ele vê os avisos, os
        nomes das aventuras e os nomes de quem participa.
        {(state === 'off' || state === 'soon') &&
          ' Sem conectar, seu nome aparece lá sem marcação.'}
      </ChannelNote>
      {state === 'away' && (
        <ol className={handles.avSteps}>
          <li>
            <div>
              <b>Entre no servidor da mesa</b>
              <p>Use a conta {username}, a mesma que você conectou aqui.</p>
              {inviteUrl ? (
                <a
                  className={buttonClass('secondary')}
                  href={inviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLinkIcon />
                  Abrir convite do servidor
                </a>
              ) : (
                <p>Peça o convite à staff.</p>
              )}
            </div>
          </li>
          <li>
            <div>
              <b>Confira se você vê o canal</b>
              <p>
                O {channelName} precisa aparecer na sua lista de canais. Se não
                aparecer, peça acesso à staff.
              </p>
            </div>
          </li>
          <li>
            <div>
              <b>Teste a marcação</b>
              <p>O bot posta no canal um teste marcando você.</p>
              <button
                type="button"
                id="av-discord-test"
                className={buttonClass('primary')}
                disabled={!!busy}
                onClick={settings.testDiscord}
              >
                {busy === 'discord-test' ? 'Enviando…' : 'Enviar teste'}
              </button>
              <button
                type="button"
                className={buttonClass('ghost')}
                disabled={!!busy}
                aria-label="Desconectar o Discord"
                onClick={disconnect}
              >
                Desconectar
              </button>
            </div>
          </li>
        </ol>
      )}
    </ChannelCard>
  );
};

export default DiscordChannel;
