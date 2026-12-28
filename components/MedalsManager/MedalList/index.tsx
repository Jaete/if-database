'use client';

import {
  DEFAULT_MEDAL_ICON,
  accountCount,
  medalTitleKey,
  type IMedalView,
} from '@/lib/medal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronRightIcon } from '../../Icons';
import ItemSearch from '../../ItemSearch';
import MedalBadge from '../../MedalBadge';
import MedalListHandles from './handles';

interface IProps {
  medals: IMedalView[];
  query: string;
  onQuery: (query: string) => void;
  onOpen: (id: string) => void;
  onHolders: (id: string) => void;
}

const MedalList = ({ medals, query, onQuery, onOpen, onHolders }: IProps) => {
  const handles = useCssHandles(MedalListHandles);
  const q = medalTitleKey(query);
  const shown = medals.filter((m) =>
    medalTitleKey(`${m.title} ${m.description}`).includes(q)
  );

  return (
    <>
      <div className={handles.medalListTools}>
        <ItemSearch
          label="Buscar medalha"
          placeholder="Buscar por título ou descrição"
          value={query}
          onChange={onQuery}
        />
        <p className={handles.medalListCountText} role="status">
          {q ? `${shown.length} de ` : ''}
          {medals.length} {medals.length === 1 ? 'medalha' : 'medalhas'}
        </p>
      </div>
      {shown.length === 0 ? (
        <p className={handles.medalListEmpty}>Nenhuma medalha com “{query}”.</p>
      ) : (
        <ul className={handles.medalList}>
          {shown.map((m) => (
            <li key={m.id} className={handles.medalRow}>
              <button
                type="button"
                className={handles.medalRowMain}
                onClick={() => onOpen(m.id)}
              >
                <span className={handles.medalRowThumb}>
                  <MedalBadge icon={m.icon} />
                </span>
                <span>
                  <span className={handles.medalRowTitle}>{m.title}</span>
                  <span className={handles.medalRowText}>{m.description}</span>
                  {m.icon === DEFAULT_MEDAL_ICON && (
                    <span className={handles.medalRowFlag}>
                      Sem ícone próprio
                    </span>
                  )}
                </span>
              </button>
              <button
                type="button"
                className={`${handles.medalRowCount}${
                  m.holders
                    ? ''
                    : ` ${applyModifiers(handles.medalRowCount, 'none')}`
                }`}
                aria-label={`${accountCount(m.holders)}: ver quem tem ${m.title}`}
                onClick={() => onHolders(m.id)}
              >
                {accountCount(m.holders)}
                <ChevronRightIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export default MedalList;
