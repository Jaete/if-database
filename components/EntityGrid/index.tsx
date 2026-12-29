'use client';

import { useRef, type ReactNode } from 'react';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IGridEntity } from './useEntityGrid';
import { useEntityGrid } from './useEntityGrid';
import Drawer from '../Drawer';
import DrawerController from '../DrawerController';
import DrawerHeader from '../DrawerHeader';
import DrawerContent from '../DrawerContent';
import Modal from '../Modal';
import ConfirmModal from '../ConfirmModal';
import { PlusIcon } from '../Icons';
import EntityGridHandles from './handles';
import '@/styles/components/citizenGrid.scss';

export interface IEntityCardProps<T> {
  entity: T;
  onClick: (entity: T) => void;
  onEdit?: (entity: T) => void;
  onDelete?: (entity: T) => void;
  onEditInNewTab?: (entity: T) => void;
}

export interface IEntityFormProps<T, F> {
  entity?: T;
  mode: 'create' | 'edit';
  externalFormData?: F;
  onFormDataChange?: (data: F) => void;
  onClose: () => void;
  /** The tab's data as it was opened. */
  openedFormData?: F;
  /** Given with `beforeCloseForm`: the form's "cancel", which may ask. */
  onCancel?: () => void;
}

interface ILabels {
  title: string;
  subtitle: string;
  createButton: string;
  createTab: string;
  searchPlaceholder: string;
  emptyState: string;
  deleteTitle: string;
  deleteMessage: (name: string) => string;
}

interface IProps<T extends IGridEntity, F> {
  entities: T[];
  loading: boolean;
  erase: (entity: T) => Promise<void>;
  toFormData: (entity: T) => F;
  emptyForm: F;
  labels: ILabels;
  renderCard: (props: IEntityCardProps<T>) => ReactNode;
  renderData: (entity: T, actions: { edit: () => void }) => ReactNode;
  renderForm: (props: IEntityFormProps<T, F>) => ReactNode;
  // Permite à tela de jogadores trocar o botão de criar por uma escolha entre
  // começar do zero e importar do fórum.
  renderCreateAction?: (start: (formData?: F) => void) => ReactNode;
  /**
   * A second action beside the create one, shown to who can edit. Not repeated
   * in the collapsed header, which `filters` turns off.
   */
  renderExtraAction?: () => ReactNode;
  initialSelectedSlug?: string;
  /**
   * Controls under the search field. With them the header neither sticks nor
   * collapses, so scrolling never moves the page.
   */
  filters?: ReactNode;
  /** Narrows the list on top of the search by name. */
  filter?: (entity: T) => boolean;
  /** Whether `filter` is narrowing the list now. */
  filtersActive?: boolean;
  /** Empty state while searching or filtering; else `labels.emptyState`. */
  filteredEmptyState?: string;
  /**
   * Used only with `filters`: while searching or filtering, a bar that sticks
   * to the top shows the count and a button that clears the search and calls
   * this.
   */
  onClearFilters?: () => void;
  /** Columns of at least 350px, for detailed cards; four columns otherwise. */
  wideCards?: boolean;
  /**
   * Takes over closing a form (X, Escape, cancel), to ask or to wait; `close`
   * then does it. Saving closes without going through here.
   */
  beforeCloseForm?: (close: () => void) => void;
}

const EntityGrid = <T extends IGridEntity, F>({
  entities,
  loading,
  erase,
  toFormData,
  emptyForm,
  labels,
  renderCard,
  renderData,
  renderForm,
  renderCreateAction,
  renderExtraAction,
  initialSelectedSlug,
  filters,
  filter,
  filtersActive,
  filteredEmptyState,
  onClearFilters,
  wideCards,
  beforeCloseForm,
}: IProps<T, F>) => {
  const handles = useCssHandles(EntityGridHandles);
  const {
    canEdit,
    searchTerm,
    setSearchTerm,
    selected,
    deleteTarget,
    isDeleteModalOpen,
    isSticky,
    sentinelRef,
    activeTab,
    directEdit,
    isDirectModalOpen,
    filtered,
    handleEditClick,
    handleEditInNewTabClick,
    handleCreateClick,
    handleViewClick,
    handleDeleteClick,
    handleConfirmDelete,
    handleDirectModalClose,
    handleTabModalClose,
    handleTabFormDataChange,
    handleDeleteModalClose,
  } = useEntityGrid<T, F>({
    entities,
    loading,
    erase,
    toFormData,
    emptyForm,
    createTabLabel: labels.createTab,
    initialSelectedSlug,
    filter,
  });

  const guarded = (close: () => void) =>
    beforeCloseForm ? () => beforeCloseForm(close) : close;

  const createButton = (compact: boolean) =>
    renderCreateAction ? (
      renderCreateAction(handleCreateClick)
    ) : (
      <button
        className={compact ? handles.cgCompactActionBtn : handles.cgNavButton}
        onClick={() => handleCreateClick()}
        aria-label={labels.createButton}
      >
        {compact ? <PlusIcon /> : labels.createButton}
      </button>
    );

  // Cleared along with its button, the focus goes to the bar, which stays on
  // screen; focusing the search field would scroll, or open a phone keyboard.
  const filterNoteRef = useRef<HTMLDivElement>(null);
  const clearable = !!filters && !!onClearFilters;
  // Collapsing the header shortens the page, which can undo the very scroll.
  const compact = isSticky && !filters;
  const wide = (handle: string) =>
    wideCards ? `${handle} ${applyModifiers(handle, 'wide')}` : handle;

  const narrowed = searchTerm.length > 0 || !!filtersActive;
  const countLabel = `${filtered.length} resultado${filtered.length !== 1 ? 's' : ''}`;
  const resultsCount = searchTerm.length > 0 && (
    <span className={handles.cgResultsCount}>{countLabel}</span>
  );

  const searchField = (
    <>
      <input
        type="text"
        className={handles.cgSearchInput}
        placeholder={labels.searchPlaceholder}
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
      />
      {/* With a clear button, the count goes beside it. */}
      {!clearable && resultsCount}
    </>
  );

  return (
    <div
      className={`${handles.cgContainer}${!canEdit ? ` ${applyModifiers(handles.cgContainer, 'viewOnly')}` : ''}`}
    >
      <div ref={sentinelRef} className={handles.cgHeaderSentinel} />
      <header
        className={`${handles.cgHeader}${compact ? ` ${applyModifiers(handles.cgHeader, 'compact')}` : ''}${filters ? ` ${applyModifiers(handles.cgHeader, 'static')}` : ''}`}
      >
        <h1 className={handles.cgTitle}>{labels.title}</h1>
        <p className={handles.cgSubtitle}>{labels.subtitle}</p>
        <div className={handles.cgNavButtons}>
          {canEdit && createButton(false)}
          {canEdit && renderExtraAction?.()}
        </div>

        <div className={handles.cgCompactSearchBar}>
          <div className={handles.cgCompactSearchInput}>
            <input
              type="text"
              className={handles.cgSearchInput}
              placeholder={labels.searchPlaceholder}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {resultsCount}
          </div>
          {canEdit && createButton(true)}
        </div>
      </header>

      <div
        className={`${handles.cgSearchContainer}${compact ? ` ${applyModifiers(handles.cgSearchContainer, 'hidden')}` : ''}${clearable ? ` ${applyModifiers(handles.cgSearchContainer, 'clearable')}` : ''}`}
      >
        {filters ? (
          // The count is positioned against its own field, not the filters.
          <div className={handles.cgSearchField}>{searchField}</div>
        ) : (
          searchField
        )}
        {filters && <div className={handles.cgFilters}>{filters}</div>}
      </div>

      {/* Outside the search container, so it can stick for the whole list.
          Always mounted: a live region has to exist before its text changes. */}
      {clearable && (
        <div
          ref={filterNoteRef}
          tabIndex={-1}
          className={`${handles.cgFilterNote}${narrowed ? ` ${applyModifiers(handles.cgFilterNote, 'active')}` : ''}`}
        >
          <span role="status">{narrowed ? countLabel : ''}</span>
          {narrowed && (
            <button
              type="button"
              className={handles.cgClearFilters}
              onClick={() => {
                filterNoteRef.current?.focus({ preventScroll: true });
                setSearchTerm('');
                onClearFilters?.();
              }}
            >
              Limpar busca e filtros
            </button>
          )}
        </div>
      )}

      <div className={wide(handles.cgGrid)}>
        {loading ? (
          <div className={wide(handles.cgGridLoading)}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className={handles.cgGridSkeleton} />
            ))}
          </div>
        ) : (
          filtered.map((entity) => (
            <DrawerController key={entity.slug}>
              {renderCard({
                entity,
                onClick: handleViewClick,
                onEdit: handleEditClick,
                onDelete: handleDeleteClick,
                onEditInNewTab: handleEditInNewTabClick,
              })}
            </DrawerController>
          ))
        )}
        {!loading && filtered.length === 0 && (
          <div className={handles.cgEmptyState}>
            {(narrowed && filteredEmptyState) || labels.emptyState}
          </div>
        )}
      </div>

      <Drawer>
        <DrawerHeader />
        <DrawerContent>
          {selected &&
            !activeTab &&
            !directEdit &&
            renderData(selected, { edit: () => handleEditClick(selected) })}
        </DrawerContent>
      </Drawer>

      {/* Edição direta (clique em editar, sem abrir aba) */}
      <Modal
        isOpen={isDirectModalOpen && !!directEdit}
        onClose={guarded(handleDirectModalClose)}
        title={`Editando: ${directEdit?.name || ''}`}
        sectionRail
      >
        {directEdit &&
          renderForm({
            entity: directEdit,
            mode: 'edit',
            onClose: handleDirectModalClose,
            ...(beforeCloseForm && {
              onCancel: guarded(handleDirectModalClose),
            }),
          })}
      </Modal>

      {/* Edição por aba */}
      <Modal
        isOpen={!!activeTab}
        onClose={guarded(handleTabModalClose)}
        title={activeTab?.label || 'Formulário'}
        sectionRail
      >
        {activeTab &&
          renderForm({
            mode: activeTab.mode,
            externalFormData: activeTab.formData,
            onFormDataChange: handleTabFormDataChange,
            onClose: handleTabModalClose,
            openedFormData: activeTab.openedData,
            ...(beforeCloseForm && {
              onCancel: guarded(handleTabModalClose),
            }),
          })}
      </Modal>

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={handleDeleteModalClose}
        onConfirm={handleConfirmDelete}
        title={labels.deleteTitle}
        message={labels.deleteMessage(deleteTarget?.name ?? '')}
        confirmLabel="Sim, Excluir"
        cancelLabel="Cancelar"
      />
    </div>
  );
};

export default EntityGrid;
