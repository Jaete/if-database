'use client';

import { useId } from 'react';
import type { IApplyResult } from '@/services/raceDoc.service';
import type { useArtQueue } from '@/hooks/useArtQueue';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  AlertIcon,
  CheckIcon,
  ChevronRightIcon,
  LoadingIcon,
  RefreshIcon,
} from '../../Icons';
import RaceArt from '../../RaceArt';
import RaceButton from '../../RaceButton';
import Pill from '../Pill';
import RaceDocArtProgressHandles from './handles';

interface IProps {
  name: string;
  result: IApplyResult;
  queue: ReturnType<typeof useArtQueue>;
  cover?: string;
  onOpen: () => void;
}

/**
 * Step 3: the race is saved; its external arts are converted one at a time. The
 * reader can leave at any moment (what is left keeps the external link).
 */
const ArtProgress = ({ name, result, queue, cover, onOpen }: IProps) => {
  const handles = useCssHandles(RaceDocArtProgressHandles);
  const titleId = useId();
  const { items, running, done, failed, queued, external, convertible } = queue;
  const hasArts = items.length > 0;
  const finished = !running && queued === 0;
  const pct = convertible
    ? ((done + (running ? 0.5 : 0)) / convertible) * 100
    : 0;

  const head = running ? (
    <>
      <strong>
        Convertendo artes {queue.position} de {convertible}
      </strong>
      <span>
        {plural(done, 'pronta', 'prontas')} · {queued} na fila
        {external > 0 && ` · ${external} com link não convertível fica externa`}
      </span>
    </>
  ) : failed > 0 ? (
    <>
      <strong>
        {done} de {convertible} artes convertidas
      </strong>
      <span>
        {plural(failed, 'falhou', 'falharam')}
        {external > 0 && ` · ${external} com link não convertível fica externa`}
      </span>
    </>
  ) : convertible === 0 ? (
    <strong>Nenhuma arte para converter</strong>
  ) : (
    <>
      <strong>Todas as {convertible} artes convertidas</strong>
      {external > 0 && (
        <span>{external} com link não convertível fica externa</span>
      )}
    </>
  );

  return (
    <>
      <div className={handles.raceDocDone} role="status">
        <span className={handles.raceDocThumb}>
          <RaceArt
            image={cover ? { url: cover } : undefined}
            label={name}
            plate
          />
        </span>
        <div className={handles.raceDocDoneText}>
          <h1>
            <CheckIcon />
            {name} {result.created ? 'foi criada' : 'foi atualizada'}
          </h1>
          <p>
            A raça já está no catálogo em <b>/races/{result.slug}</b>.
            {hasArts && ' Agora as artes externas vão para o nosso servidor.'}
          </p>
        </div>
        <RaceButton
          variant={finished ? 'primary' : 'secondary'}
          icon={<ChevronRightIcon />}
          onClick={onOpen}
        >
          Ir para a raça
        </RaceButton>
      </div>

      {hasArts && (
        <section
          className={`${handles.raceDocPanel} ${handles.raceDocArts}`}
          aria-labelledby={titleId}
        >
          <div className={handles.raceDocPanelHead}>
            <h2 id={titleId}>Artes</h2>
            <div className={handles.raceDocPanelCount}>
              <Pill>Link externo → WebP, uma por vez</Pill>
            </div>
          </div>
          <div
            className={handles.raceDocArtsTop}
            role="status"
            aria-live="polite"
          >
            <div className={handles.raceDocArtsCount}>{head}</div>
            {convertible > 0 && (
              <div
                className={handles.raceDocTrack}
                role="progressbar"
                aria-label="Conversão das artes"
                aria-valuemin={0}
                aria-valuemax={convertible}
                aria-valuenow={done}
              >
                <b style={{ width: `${pct}%` }} />
              </div>
            )}
            {running && (
              <p>
                Pode sair quando quiser: o que não terminar fica com o link
                externo e dá para converter depois pela faixa da página da raça.
              </p>
            )}
          </div>
          <ul className={handles.raceDocArtList}>
            {items.map((item) => (
              <li
                key={item.where}
                className={`${handles.raceDocArtRow} ${applyModifiers(handles.raceDocArtRow, item.status)}`}
              >
                <span className={handles.raceDocThumb}>
                  <RaceArt
                    image={{ url: item.stored ?? item.url }}
                    label={item.label}
                  />
                </span>
                <span className={handles.raceDocArtWho}>{item.label}</span>
                <span className={handles.raceDocArtState}>
                  {item.status === 'ok' && (
                    <Pill tone="ok" icon={<CheckIcon />}>
                      Convertida
                    </Pill>
                  )}
                  {item.status === 'run' && (
                    <Pill tone="acc" icon={<LoadingIcon />}>
                      Convertendo…
                    </Pill>
                  )}
                  {item.status === 'queue' && <Pill tone="dash">Na fila</Pill>}
                  {item.status === 'fail' && (
                    <Pill tone="err" icon={<AlertIcon />}>
                      Falhou
                    </Pill>
                  )}
                  {item.status === 'ext' && (
                    <Pill tone="warn">Link inválido · fica externa</Pill>
                  )}
                </span>
                <span className={handles.raceDocArtUrl} title={item.url}>
                  {item.status === 'ok' ? 'arquivo próprio' : item.url}
                </span>
                {item.status === 'fail' && item.error && (
                  <p className={handles.raceDocArtWhy}>
                    {item.error} Até corrigir, a página usa o link externo.
                  </p>
                )}
              </li>
            ))}
          </ul>
          <div className={handles.raceDocArtsFoot}>
            <p>
              {running
                ? 'Cada arte leva alguns segundos.'
                : failed > 0
                  ? 'A que falhou continua com o link externo. Tente de novo agora, ou corrija o link no lápis da arte, na página da raça.'
                  : 'Pronto. Ajuste o foco de cada arte no lápis, na página da raça.'}
            </p>
            <div className={handles.raceDocArtsActs}>
              {failed > 0 && !running && (
                <RaceButton icon={<RefreshIcon />} onClick={queue.retryFailed}>
                  Tentar de novo
                </RaceButton>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
};

export default ArtProgress;
