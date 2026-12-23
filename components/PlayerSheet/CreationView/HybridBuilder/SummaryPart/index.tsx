'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { BUILDER_PARTS, type TBuilderPart } from '@/lib/hybrid/builder';
import { matrixKey } from '@/lib/hybrid/matrix';
import type { IHybridResult, THybridVia } from '@/lib/hybrid/rules';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import RaceCrest from '@/components/RaceCrest';
import Facts from '../Facts';
import { originLine, originName, pointsText } from '../format';
import { LEVEL_LABEL, Tag } from '../Note';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
  onPart: (part: TBuilderPart) => void;
}

const PRICE = { C: 1, S: 2 } as const;

/** The whole character before moving on. */
const SummaryPart = ({ builder, result, onPart }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const { notes, slots, book, choice, staff } = builder;
  // Bought and then released by the staff: still a purchase too.
  const bought = new Set((choice.hybridTraits ?? []).map(matrixKey));

  const held = (via: THybridVia) => {
    const list = result.traits.filter(
      (t) =>
        t.via === via ||
        (via === 'heritage' &&
          t.via === 'staff' &&
          bought.has(matrixKey(t.ref)))
    );
    return (
      <ul className={handles.crMixHeld}>
        {list.map((t) => {
          const race = book!.races.get(t.ref.race);
          const sub = race?.subraces.find((s) => s.slug === t.ref.subrace);
          const price =
            via === 'heritage' && (t.row?.cls === 'C' || t.row?.cls === 'S')
              ? PRICE[t.row.cls]
              : null;
          return (
            <li key={matrixKey(t.ref)}>
              <b>{t.ref.name}</b>
              {t.option && <Tag>{t.option}</Tag>}
              {t.row?.strong === 'limitation' && (
                <Tag tone="warning">Limitação</Tag>
              )}
              {!t.effective && <Tag tone="warning">Sem efeito</Tag>}
              {t.pendingAnatomy && <Tag tone="review">Aguarda o narrador</Tag>}
              <small>
                {[race?.name, sub?.name, price ? pointsText(price) : '']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </li>
          );
        })}
        {list.length === 0 && (
          <li>
            <small>Nada ainda.</small>
          </li>
        )}
      </ul>
    );
  };

  const title = (text: string) => (
    <h5 className={handles.crMixRecordTitle}>{text}</h5>
  );

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Seu Mestiço</h3>
        <p>
          {builder.inSheet
            ? 'Como a ficha fica depois de aplicar.'
            : 'Confira antes de seguir. Dá para voltar e mudar até enviar a ficha.'}
        </p>
      </div>
      <div className={handles.crMixRecord}>
        <div className={handles.crMixRecordHead}>
          <RaceCrest
            marks={slots.map((slug) => {
              const o = result.origins.find((x) => x.race.slug === slug);
              return o && { ...o.race, dominant: o.dominant };
            })}
          />
          <div>
            <h4>
              {result.origins.length > 0
                ? result.origins.map(originName).join(' e ')
                : 'Mestiço'}
            </h4>
            {result.origins.map((o) => (
              <p key={o.race.slug}>{originLine(o)}</p>
            ))}
          </div>
        </div>
        <div className={handles.crMixRecordCols}>
          <div>
            {title('Pelo Sangue Forte')}
            {held('strongBlood')}
          </div>
          <div>
            {title(
              `Pela Herança Híbrida (${result.spent} de ${result.points})`
            )}
            {held('heritage')}
          </div>
        </div>
        {result.traits.some((t) => t.via === 'staff') && (
          <div>
            {title('Concedidas pela staff')}
            {held('staff')}
          </div>
        )}
        <div>
          {title('Na ficha')}
          <Facts builder={builder} result={result} />
        </div>
        {notes.length > 0 && (
          <div>
            {title('Para resolver ou saber')}
            <ul className={handles.crMixIssues}>
              {notes.map((note) => (
                <li key={note.text} className={handles.crMixIssue}>
                  <Tag tone={note.level}>{LEVEL_LABEL[note.level]}</Tag>
                  <p>{note.text}</p>
                  {note.level === 'review' && !staff ? (
                    <span />
                  ) : (
                    <button
                      type="button"
                      className={handles.crMixLink}
                      onClick={() => onPart(note.part)}
                    >
                      Ir para{' '}
                      {BUILDER_PARTS.find((p) => p.id === note.part)?.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {!builder.inSheet &&
              !staff &&
              notes.some((n) => n.level === 'review') && (
                <p className={handles.crMixText}>
                  Os itens de revisão não impedem o envio. O narrador decide ao
                  aprovar a ficha.
                </p>
              )}
          </div>
        )}
      </div>
    </>
  );
};

export default SummaryPart;
