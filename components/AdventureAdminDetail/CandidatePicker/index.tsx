'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import {
  adventureHref,
  type ICandidate,
  type IAdventureAdminView,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MAX_BULK_ADD, type IBulkItem } from '@/lib/adventureFormat';
import { useCandidatePicker } from './useCandidatePicker';
import { CheckIcon, PlusIcon, SearchIcon } from '../../Icons';
import AdventurePortrait from '../../AdventurePortrait';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import CandidatePickerHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  version: number;
  busy: string | null;
  onAddMany: (items: IBulkItem[]) => void;
  onClose: () => void;
}

const isAvailable = (c: ICandidate) => c.state === 'available';

/** Search, tick approved sheets and add them together, with each sheet's state. */
const CandidatePicker = ({
  view,
  version,
  busy,
  onAddMany,
  onClose,
}: IProps) => {
  const handles = useCssHandles(CandidatePickerHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const picker = useCandidatePicker({ topicId: view.forumTopicId, version });
  const baseId = useId();
  const items = picker.items ?? [];
  const available = items.filter(isAvailable);
  const unavailable = items.filter((c) => !isAvailable(c));
  const [selected, setSelected] = useState<Record<string, string>>({});
  // The marks live by id, whatever the search shows. Sheets that joined the
  // group, or that the current search shows as unavailable, drop out.
  const joined = new Set(view.participants.map((p) => p.playerId));
  const blocked = new Set(unavailable.map((c) => c.player._id));
  const chosen: IBulkItem[] = Object.entries(selected)
    .filter(([id]) => !joined.has(id) && !blocked.has(id))
    .map(([id, name]) => ({ id, name }));
  const visibleChosen = chosen.filter((c) =>
    available.some((a) => a.player._id === c.id)
  ).length;
  const hidden = chosen.length - visibleChosen;
  const full = chosen.length >= MAX_BULK_ADD;
  const adding = busy === 'add:many';

  const toggle = (c: ICandidate) =>
    setSelected((current) => {
      const next = { ...current };
      if (next[c.player._id] !== undefined) delete next[c.player._id];
      else next[c.player._id] = c.player.name;
      return next;
    });

  const unavailableNote = (c: ICandidate) => {
    if (c.state === 'inThis') {
      return (
        <span className={handles.detailPickerTag}>
          <CheckIcon />
          Já participa
        </span>
      );
    }
    if (c.state === 'inOtherAdventure' && c.otherAdventure) {
      const other = c.otherAdventure;
      return (
        <>
          <span
            className={`${handles.detailPickerTag} ${applyModifiers(handles.detailPickerTag, 'off')}`}
          >
            Em outra aventura
          </span>
          <Link
            href={adventureHref(other.forumTopicId)}
            prefetch={false}
            className={handles.detailPickerNote}
            title={other.title || `Tópico #${other.forumTopicId}`}
          >
            {other.title || `Tópico #${other.forumTopicId}`}
          </Link>
        </>
      );
    }
    const ofNarrator = c.ownedBy === 'narrator';
    return (
      <>
        <span
          className={`${handles.detailPickerTag} ${applyModifiers(handles.detailPickerTag, 'off')}`}
        >
          {ofNarrator ? 'Ficha do narrador' : 'Sua ficha'}
        </span>
        <span className={handles.detailPickerNote}>
          {ofNarrator
            ? 'narrador não joga'
            : 'quem administra não entra no grupo'}
        </span>
      </>
    );
  };

  const row = (c: ICandidate) => {
    const id = c.player._id;
    const checked = selected[id] !== undefined;
    return (
      <div
        key={id}
        className={handles.detailPickerRow}
        aria-disabled={!isAvailable(c) || undefined}
      >
        {isAvailable(c) ? (
          <label className={handles.detailPickerCheck}>
            <input
              type="checkbox"
              checked={checked}
              disabled={busy !== null || (full && !checked)}
              aria-label={`Selecionar ${c.player.name}`}
              onChange={() => toggle(c)}
            />
          </label>
        ) : (
          <span className={handles.detailPickerCheck} />
        )}
        <AdventurePortrait
          name={c.player.name}
          image={c.player.image}
          size="sm"
        />
        <div className={handles.detailPickerInfo}>
          <span className={handles.detailPickerName}>{c.player.name}</span>
          <span className={handles.detailPickerSub}>
            {c.player.class ? `${c.player.class} · ` : ''}Nv {c.player.level}
            {c.player.ownerUsername && (
              <>
                {' '}
                · jogador <b>{c.player.ownerUsername}</b>
              </>
            )}
          </span>
        </div>
        {!isAvailable(c) && (
          <div className={handles.detailPickerState}>{unavailableNote(c)}</div>
        )}
      </div>
    );
  };

  return (
    <section
      className={page.adventureDetailPanel}
      aria-labelledby={`${baseId}-title`}
    >
      <h2 id={`${baseId}-title`} className={page.adventureDetailPanelTitle}>
        Adicionar fichas
        <span className={page.adventureDetailSpacer} />
        <button
          type="button"
          className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'ghost')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`}
          onClick={onClose}
        >
          Fechar
        </button>
      </h2>
      <label className={handles.detailPickerSearch}>
        <span className={page.adventureDetailSrOnly}>Buscar ficha</span>
        <SearchIcon />
        <input
          type="search"
          className={handles.detailPickerInput}
          placeholder="Buscar por personagem ou jogador"
          autoComplete="off"
          value={picker.query}
          onChange={(event) => picker.setQuery(event.target.value)}
        />
      </label>
      <p className={handles.detailPickerCount} aria-live="polite">
        {picker.failed ? (
          <>
            Não foi possível carregar as fichas.{' '}
            <button
              type="button"
              className={page.adventureDetailLink}
              onClick={picker.retry}
            >
              Tentar de novo
            </button>
          </>
        ) : picker.items === undefined ? (
          'Carregando fichas…'
        ) : (
          <>
            <b>{items.length}</b> {items.length === 1 ? 'ficha' : 'fichas'} ·{' '}
            <b>{available.length}</b>{' '}
            {available.length === 1 ? 'disponível' : 'disponíveis'}
          </>
        )}
      </p>
      <div className={handles.detailPickerBar}>
        <span className={handles.detailPickerBarText} aria-live="polite">
          {chosen.length === 0
            ? 'Marque as fichas para adicionar.'
            : full
              ? `${chosen.length} selecionadas (máximo por vez).`
              : `${chosen.length} ${chosen.length === 1 ? 'selecionada' : 'selecionadas'}${hidden > 0 ? `, ${hidden} fora desta busca` : ''}`}
        </span>
        <button
          type="button"
          className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'primary')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`}
          disabled={chosen.length === 0 || busy !== null}
          aria-busy={adding}
          onClick={() => onAddMany(chosen)}
        >
          {adding ? (
            <>
              <span
                className={page.adventureDetailSpinner}
                aria-hidden="true"
              />
              Adicionando…
            </>
          ) : (
            <>
              <PlusIcon />
              {chosen.length === 0
                ? 'Adicionar fichas'
                : `Adicionar ${chosen.length} ${chosen.length === 1 ? 'ficha' : 'fichas'}`}
            </>
          )}
        </button>
      </div>
      <div
        className={handles.detailPickerList}
        aria-busy={picker.loading || undefined}
      >
        {available.map(row)}
        {unavailable.length > 0 && (
          <div className={handles.detailPickerDivider}>Indisponíveis</div>
        )}
        {unavailable.map(row)}
        {picker.items && items.length === 0 && (
          <p className={handles.detailPickerEmpty}>
            Nenhuma ficha aprovada
            {picker.applied ? ` com “${picker.applied}”` : ''}.
          </p>
        )}
      </div>
    </section>
  );
};

export default CandidatePicker;
