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
  /** Adds all at once. Resolves to an error message, or null on success. */
  onAdd: (forumUserIds: number[]) => Promise<string | null>;
  /** Accounts already listed, hidden from the results. */
  addedIds: number[];
  disabled?: boolean;
}

/** Finds forum accounts by name to put them in the adventure without a sheet. */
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
  const chosen = search.selected.filter(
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
      <div className={handles.adventureWatcherBar}>
        <span className={handles.adventureWatcherBarText} aria-live="polite">
          {chosen.length === 0
            ? 'Marque os jogadores para adicionar.'
            : `Marcados: ${chosen.map((p) => p.name).join(', ')}`}
        </span>
        <button
          type="button"
          className={handles.adventureWatcherAdd}
          disabled={disabled || search.adding || chosen.length === 0}
          aria-busy={search.adding}
          onClick={() => void search.add(chosen.map((p) => p.forumUserId))}
        >
          <PlusIcon />
          {search.adding
            ? 'Adicionando…'
            : chosen.length === 0
              ? 'Adicionar jogadores'
              : `Adicionar ${chosen.length} ${chosen.length === 1 ? 'jogador' : 'jogadores'}`}
        </button>
      </div>
      {players.length > 0 && (
        <ul className={handles.adventureWatcherResults} role="list">
          {players.map((p) => (
            <li key={p.forumUserId}>
              <label className={handles.adventureWatcherResult}>
                <input
                  type="checkbox"
                  className={handles.adventureWatcherCheck}
                  checked={chosen.some((c) => c.forumUserId === p.forumUserId)}
                  disabled={disabled || search.adding}
                  onChange={() => search.toggle(p)}
                />
                <AdventurePortrait
                  name={p.name}
                  image={p.avatarUrl}
                  size="sm"
                />
                <span className={handles.adventureWatcherResultName}>
                  {p.name}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AdventureWatcherSearch;
