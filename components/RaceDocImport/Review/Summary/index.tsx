'use client';

import type { IRaceReview } from '@/lib/raceDoc/review';
import { plural } from '@/lib/plural';
import { useCssHandles } from '@/hooks/useCssHandles';
import Modal from '../../../Modal';
import RaceButton from '../../../RaceButton';
import RaceDocReviewSummaryHandles from './handles';

interface IProps {
  isOpen: boolean;
  review: IRaceReview;
  name: string;
  /** The current race comes from the forum and turns into a 2.0 race. */
  forum: boolean;
  /** Nothing differs: confirming only rewrites the race. */
  untouched: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** Last look before writing: the numbers and one row per group. */
const Summary = ({
  isOpen,
  review,
  name,
  forum,
  untouched,
  onClose,
  onConfirm,
}: IProps) => {
  const handles = useCssHandles(RaceDocReviewSummaryHandles);
  const { totals } = review;
  const cells = [
    ['Novos', totals.new],
    ['Alterados', totals.changed],
    ['Removidos', totals.removed],
    ['Iguais', totals.same],
  ] as const;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={untouched ? 'Regravar a raça?' : 'Substituir a raça?'}
    >
      <div className={handles.raceDocRvSum}>
        <p className={handles.raceDocRvSumText}>
          {untouched ? (
            <>
              O documento é igual a <b>{name}</b>: nada muda no conteúdo.
            </>
          ) : (
            <>
              O conteúdo de <b>{name}</b> passa a ser exatamente o do documento.
              O que não estiver nele sai da raça.
            </>
          )}
          {forum && ' Ela vira uma raça 2.0 e o fórum deixa de reimportá-la.'}
        </p>
        <dl className={handles.raceDocRvTally}>
          {cells.map(([label, n]) => (
            <div key={label} data-zero={n === 0 ? '' : undefined}>
              <dt>{label}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
        <div className={handles.raceDocRvBy}>
          <table>
            <caption>Por grupo</caption>
            <thead>
              <tr>
                <th scope="col">Grupo</th>
                <th scope="col">Novos</th>
                <th scope="col">Alterados</th>
                <th scope="col">Removidos</th>
                <th scope="col">Iguais</th>
              </tr>
            </thead>
            <tbody>
              {review.groups.map((group) => {
                const n = (s: string) =>
                  group.items.filter((i) => i.state === s).length;
                return (
                  <tr key={group.id}>
                    <th scope="row">{group.label}</th>
                    {['new', 'changed', 'removed', 'same'].map((s) => (
                      <td key={s} data-zero={n(s) === 0 ? '' : undefined}>
                        {n(s)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={handles.raceDocRvSumText}>
          {plural(
            totals.new + totals.changed + totals.removed,
            'diferença será gravada',
            'diferenças serão gravadas'
          )}
          . Nada é gravado antes de você confirmar.
        </p>
        <div className={handles.raceDocRvSumActs}>
          <RaceButton variant="ghost" onClick={onClose}>
            Voltar à revisão
          </RaceButton>
          <RaceButton variant="primary" onClick={onConfirm}>
            {untouched ? 'Regravar raça' : 'Substituir raça'}
          </RaceButton>
        </div>
      </div>
    </Modal>
  );
};

export default Summary;
