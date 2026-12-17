'use client';

import { useId } from 'react';
import type {
  IAdventureAdminView,
  INarratorOption,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../../Icons';
import NarratorPicker from '../../NarratorPicker';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import DataFormHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  narrators: INarratorOption[];
  title: string;
  narrator: number | null;
  dirty: boolean;
  error: string | null;
  canWrite: boolean;
  saving: boolean;
  /** Another action is running: nothing else may start. */
  locked: boolean;
  onTitle: (title: string) => void;
  onNarrator: (forumUserId: number) => void;
  onDiscard: () => void;
  onSave: () => void;
}

const UNLINKED_HINT = 'Vincule sua conta do fórum para alterar aventuras.';

/** Title and narrator, saved together with an optimistic version check. */
const DataForm = ({
  view,
  narrators,
  title,
  narrator,
  dirty,
  error,
  canWrite,
  saving,
  locked,
  onTitle,
  onNarrator,
  onDiscard,
  onSave,
}: IProps) => {
  const handles = useCssHandles(DataFormHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const narratorLabel = `${baseId}-narrator`;
  const errorId = `${baseId}-error`;
  const hintId = `${baseId}-hint`;

  return (
    <section
      className={page.adventureDetailPanel}
      aria-labelledby={`${baseId}-heading`}
    >
      <h2 id={`${baseId}-heading`} className={page.adventureDetailPanelTitle}>
        Dados
      </h2>
      <form
        className={handles.detailData}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <div className={handles.detailDataField}>
          <label className={handles.detailDataLabel} htmlFor={titleId}>
            Título
          </label>
          <input
            id={titleId}
            className={handles.detailDataInput}
            type="text"
            maxLength={200}
            autoComplete="off"
            placeholder={`Tópico #${view.forumTopicId}`}
            value={title}
            disabled={!canWrite}
            onChange={(event) => onTitle(event.target.value)}
          />
          <p className={handles.detailDataHelp}>
            Não renomeia o tópico no fórum.
          </p>
        </div>

        <div className={handles.detailDataField}>
          <span className={handles.detailDataLabel} id={narratorLabel}>
            Narrador
          </span>
          {canWrite ? (
            <NarratorPicker
              narrators={narrators}
              value={narrator}
              onChange={onNarrator}
              labelledBy={narratorLabel}
              describedBy={error ? errorId : undefined}
              invalid={!!error}
            />
          ) : (
            <p className={handles.detailDataHelp}>{view.narrator.username}</p>
          )}
          {error && (
            <p id={errorId} className={handles.detailDataError} role="alert">
              <AlertIcon />
              <span>{error}</span>
            </p>
          )}
        </div>

        {canWrite ? (
          <div className={handles.detailDataActions}>
            {dirty && (
              <button
                type="button"
                className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'ghost')}`}
                disabled={locked}
                onClick={onDiscard}
              >
                Descartar
              </button>
            )}
            <button
              type="submit"
              className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'primary')}`}
              disabled={!dirty || locked}
              aria-busy={saving}
            >
              {saving ? (
                <>
                  <span
                    className={page.adventureDetailSpinner}
                    aria-hidden="true"
                  />
                  Salvando…
                </>
              ) : (
                'Salvar'
              )}
            </button>
          </div>
        ) : (
          <p id={hintId} className={page.adventureDetailHint}>
            {UNLINKED_HINT}
          </p>
        )}
      </form>
    </section>
  );
};

export default DataForm;
