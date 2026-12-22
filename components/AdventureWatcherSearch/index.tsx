'use client';

import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  MIN_QUERY,
  useAdventureWatcherSearch,
} from './useAdventureWatcherSearch';
import AdventurePortrait from '../AdventurePortrait';
import ItemSearch from '../ItemSearch';
import { PlusIcon } from '../Icons';
import AdventureWatcherSearchHandles from './handles';
import '@/styles/components/adventureWatcherSearch.scss';

interface IProps {
  onSearch: (
    query: string,
    signal: AbortSignal
  ) => Promise<IPlayerSearchResult[]>;
  /** Resolves to an error message, or null on success. */
  onAdd: (forumUserId: number) => Promise<string | null>;
  /** Accounts already listed, hidden from the results. */
  addedIds: number[];
  disabled?: boolean;
}

/** Finds a forum account by name to put it in the adventure without a sheet. */
const AdventureWatcherSearch = ({
  onSearch,
  onAdd,
  addedIds,
  disabled,
}: IProps) => {
  const handles = useCssHandles(AdventureWatcherSearchHandles);
  const search = useAdventureWatcherSearch(onSearch, onAdd);
  const players = search.players.filter(
    (p) => !addedIds.includes(p.forumUserId)
  );

  return (
    <div className={handles.adventureWatcherSearch}>
      <p className={handles.adventureWatcherNotice}>
        Jogador sem ficha não recebe XP nem itens por este sistema; serve só
        para os avisos de postagem.
      </p>
      <ItemSearch
        label="Buscar jogador"
        placeholder="Buscar jogador pelo nome no fórum"
        value={search.query}
        onChange={search.setQuery}
      />
      <p className={handles.adventureWatcherStatus} role="status">
        {search.short
          ? `Digite ao menos ${MIN_QUERY} letras.`
          : search.loading
            ? 'Buscando…'
            : search.error ||
              (players.length === 0 ? 'Nenhum jogador encontrado.' : '')}
      </p>
      {search.addError && (
        <p className={handles.adventureWatcherFailure} role="alert">
          {search.addError}
        </p>
      )}
      {players.length > 0 && (
        <ul className={handles.adventureWatcherResults} role="list">
          {players.map((p) => (
            <li key={p.forumUserId} className={handles.adventureWatcherResult}>
              <AdventurePortrait name={p.name} image={p.avatarUrl} size="sm" />
              <span className={handles.adventureWatcherResultName}>
                {p.name}
              </span>
              <button
                type="button"
                className={handles.adventureWatcherAdd}
                aria-label={`Adicionar ${p.name}`}
                aria-busy={search.addingId === p.forumUserId}
                disabled={disabled || search.addingId !== null}
                onClick={() => void search.add(p.forumUserId)}
              >
                <PlusIcon />
                {search.addingId === p.forumUserId
                  ? 'Adicionando…'
                  : 'Adicionar'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AdventureWatcherSearch;
