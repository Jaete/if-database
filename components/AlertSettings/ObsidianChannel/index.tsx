'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  DEVICE_LIMIT,
  countdown,
  lastSeenText,
  obsidianState,
  ofType,
  type IAlertOverview,
} from '@/lib/alertScreen';
import type { useAlertSettings } from '../useAlertSettings';
import { usePairing } from './usePairing';
import { buttonClass } from '../button';
import ChannelCard, { ChannelNote } from '../ChannelCard';
import { CopyIcon, DownloadIcon } from '../../Icons';
import ObsidianChannelHandles from './handles';

interface IProps {
  data: IAlertOverview;
  settings: ReturnType<typeof useAlertSettings>;
}

const ObsidianChannel = ({ data, settings }: IProps) => {
  const handles = useCssHandles(ObsidianChannelHandles);
  const pairing = usePairing(settings);
  const devices = ofType(data.channels, 'obsidian');
  const state = obsidianState(data);
  const full = devices.length >= DEVICE_LIMIT;
  const { busy } = settings;
  const generate = () => pairing.generate(devices.map((d) => d.id));

  const generateButton = (label: string) => (
    <button
      type="button"
      id="av-code-generate"
      className={buttonClass('primary')}
      disabled={pairing.generating}
      onClick={generate}
    >
      {label}
    </button>
  );

  const steps = (
    <ol className={handles.avSteps} aria-label="Como parear um aparelho">
      <li>
        <div>
          <b>Baixe o plugin</b>
          <p>
            É um arquivo .zip feito por nós. Ele não está na loja do Obsidian.
          </p>
          <a
            className={buttonClass('secondary')}
            href="/api/alerts/obsidian/plugin"
            download
          >
            <DownloadIcon />
            Baixar plugin
          </a>
        </div>
      </li>
      <li>
        <div>
          <b>Instale no seu cofre</b>
          <p>
            Extraia o .zip em <code>SeuCofre/.obsidian/plugins/</code>. A pasta{' '}
            <code>.obsidian</code> pode estar oculta.
          </p>
          <p>
            No Obsidian, abra Configurações, Plugins da comunidade, e ative
            Avisos IF.
          </p>
        </div>
      </li>
      <li>
        <div>
          <b>Cole o código</b>
          <p>
            Nas opções do plugin, cole o código abaixo. Ele vale 10 minutos.
          </p>
          {!pairing.code ? (
            generateButton('Gerar código')
          ) : (
            <div
              className={`${handles.avCode}${
                pairing.expired
                  ? ` ${applyModifiers(handles.avCode, 'expired')}`
                  : ''
              }`}
            >
              <output
                id="av-code"
                className={handles.avCodeValue}
                aria-label={
                  pairing.expired ? 'Código vencido' : 'Código de pareamento'
                }
              >
                {pairing.code}
              </output>
              {pairing.expired ? (
                <>
                  {generateButton('Gerar outro código')}
                  <span className={handles.avCodeHint}>
                    Este código venceu sem ser usado.
                  </span>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    id="av-code-copy"
                    className={buttonClass('secondary')}
                    aria-label="Copiar código"
                    onClick={pairing.copy}
                  >
                    <CopyIcon />
                    {pairing.copied === 'copied'
                      ? 'Copiado'
                      : pairing.copied === 'selected'
                        ? 'Selecionado'
                        : 'Copiar'}
                  </button>
                  <button
                    type="button"
                    className={buttonClass('ghost')}
                    aria-label="Cancelar este código"
                    onClick={pairing.cancel}
                  >
                    Cancelar
                  </button>
                  <span className={handles.avCodeHint}>
                    Vence em <b role="timer">{countdown(pairing.left)}</b>.
                    Serve uma vez, para um aparelho.
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </li>
    </ol>
  );

  return (
    <ChannelCard
      id="obsidian"
      name="Obsidian"
      state={state}
      info={
        state === 'paused'
          ? 'Os avisos que saírem durante a pausa ficam só no sino.'
          : 'Os avisos aparecem dentro do Obsidian, enquanto ele estiver aberto.'
      }
      actions={
        state === 'off' ? (
          <button
            type="button"
            id="av-obsidian-pair"
            className={buttonClass(pairing.open ? 'ghost' : 'primary', 'wide')}
            aria-expanded={pairing.open}
            aria-label={
              pairing.open ? 'Fechar os passos de instalação' : undefined
            }
            onClick={pairing.toggle}
          >
            {pairing.open ? 'Fechar' : 'Conectar Obsidian'}
          </button>
        ) : (
          <>
            <button
              type="button"
              id="av-obsidian-pause"
              className={buttonClass(state === 'paused' ? 'primary' : 'ghost')}
              disabled={!!busy}
              aria-label={
                state === 'paused'
                  ? 'Retomar os avisos no Obsidian'
                  : 'Pausar os avisos no Obsidian'
              }
              onClick={() => settings.togglePause('obsidian')}
            >
              {state === 'paused' ? 'Retomar' : 'Pausar'}
            </button>
            <button
              type="button"
              className={buttonClass('danger')}
              disabled={!!busy}
              aria-label="Desconectar o Obsidian"
              onClick={() =>
                settings.askConfirm({ action: 'disconnect', type: 'obsidian' })
              }
            >
              Desconectar
            </button>
          </>
        )
      }
      note={settings.notes.obsidian}
      onDismissNote={() => {
        settings.note('obsidian', undefined);
        settings.focusOn('av-h-obsidian');
      }}
    >
      <ChannelNote>
        <b>No celular, os avisos só chegam quando você abre o Obsidian.</b> Para
        saber na hora, use o Discord.
      </ChannelNote>
      {state !== 'off' && (
        <>
          <ul className={handles.avDevices} aria-label="Aparelhos pareados">
            {devices.map((device) => (
              <li key={device.id}>
                <span className={handles.avDeviceText}>
                  <b>{device.obsidian?.deviceName}</b>
                  <small>
                    {lastSeenText(device.obsidian?.lastSeenAt ?? null)}
                  </small>
                </span>
                <button
                  type="button"
                  className={buttonClass('ghost', 'sm')}
                  disabled={!!busy}
                  aria-label={`Remover ${device.obsidian?.deviceName}`}
                  onClick={() =>
                    settings.askConfirm({ action: 'remove', channel: device })
                  }
                >
                  Remover
                </button>
              </li>
            ))}
          </ul>
          <div className={handles.avDeviceFoot}>
            <button
              type="button"
              id="av-obsidian-pair"
              className={buttonClass('secondary', 'sm')}
              disabled={full}
              aria-describedby="av-device-count"
              aria-expanded={pairing.open && !full}
              onClick={pairing.toggle}
            >
              {pairing.open && !full ? 'Fechar' : 'Parear outro aparelho'}
            </button>
            <span id="av-device-count">
              {full
                ? '3 de 3 aparelhos. Remova um para parear outro.'
                : `${devices.length} de 3 aparelhos`}
            </span>
          </div>
        </>
      )}
      {pairing.open && !full && steps}
    </ChannelCard>
  );
};

export default ObsidianChannel;
