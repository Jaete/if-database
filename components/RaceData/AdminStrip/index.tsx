'use client';

import { useRouter } from 'next/navigation';
import { plural } from '@/lib/plural';
import { isConvertibleUrl } from '@/lib/raceDoc/art';
import { externalArt } from '@/lib/raceExternalArt';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useArtQueue } from '@/hooks/useArtQueue';
import { LoadingIcon, SyncIcon, TrashIcon } from '../../Icons';
import RaceButton from '../../RaceButton';
import type { IRaceView } from '../types';
import AdminStripHandles from './handles';

interface IProps {
  race: IRaceView;
  sourceUrl?: string;
  /** Cadastro 2.0: reimportar do fórum é proibido. */
  managed?: boolean;
  onReimport: () => void;
  onDelete: () => void;
  /** Relê a raça depois de converter artes. */
  onArtsConverted: () => void;
}

/**
 * A faixa do modo admin: de onde veio a raça, reimportar, excluir e, quando
 * há artes fora do app, converter.
 */
const AdminStrip = ({
  race,
  sourceUrl,
  managed,
  onReimport,
  onDelete,
  onArtsConverted,
}: IProps) => {
  const handles = useCssHandles(AdminStripHandles);
  const router = useRouter();
  const queue = useArtQueue();
  const jobs = externalArt(race);
  const total = jobs.length;
  const failures = queue.items.filter((item) => item.status === 'fail');

  const convert = async () => {
    const converted = await queue.start(
      race.slug,
      jobs.filter((job) => isConvertibleUrl(job.url))
    );
    if (converted > 0) {
      onArtsConverted();
      router.refresh();
    }
  };

  const running = queue.items.find((item) => item.status === 'run');

  return (
    <div className={handles.raceAdminStrip}>
      <div className={handles.raceAdminStripIn}>
        <p>
          <strong>Modo admin</strong> Cada seção salva sozinha no seu lápis.{' '}
          {sourceUrl ? (
            <>
              Importada de{' '}
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                {sourceUrl.replace(/^https?:\/\//, '')}
              </a>
              .
            </>
          ) : (
            'Criada à mão, sem tópico de origem.'
          )}
        </p>
        <div className={handles.raceAdminActs}>
          {queue.running ? (
            <span
              className={`${handles.raceAdminArt} ${applyModifiers(handles.raceAdminArt, 'run')}`}
              role="status"
            >
              <LoadingIcon />
              <b>
                Convertendo {queue.position} de {queue.convertible}…
              </b>
              {running?.label}
            </span>
          ) : (
            total > 0 && (
              <span className={handles.raceAdminArt}>
                <b>{plural(total, 'arte externa', 'artes externas')}</b>
                <RaceButton small onClick={convert}>
                  Converter
                </RaceButton>
              </span>
            )
          )}
          {sourceUrl && !managed && (
            <RaceButton small icon={<SyncIcon />} onClick={onReimport}>
              Reimportar do fórum
            </RaceButton>
          )}
          <RaceButton
            small
            variant="danger"
            icon={<TrashIcon />}
            onClick={onDelete}
          >
            Excluir raça
          </RaceButton>
        </div>
      </div>
      {!queue.running && failures.length > 0 && (
        <ul className={handles.raceAdminArtErr} role="alert">
          {failures.map((item) => (
            <li key={item.where}>
              <b>{item.label}:</b> {item.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AdminStrip;
