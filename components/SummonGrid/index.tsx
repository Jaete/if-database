'use client';

import { useState, type ReactNode } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { useSummons } from '@/app/context/SummonsContext';
import type { ISummonView } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import AlertModal from '@/components/AlertModal';
import CreatureCard from '@/components/CreatureCard';
import Dropdown from '@/components/Dropdown';
import EntityGrid, { type IEntityFormProps } from '@/components/EntityGrid';
import SummonData from '@/components/SummonData';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import { useSummonGrid } from './useSummonGrid';
import SummonGridHandles from './handles';
import '@/styles/components/summonGrid.scss';

interface IProps<F> {
  /**
   * The staff form. Without it the screen only reads: no create or edit
   * button is shown.
   */
  form?: {
    render: (props: IEntityFormProps<ISummonView, F>) => ReactNode;
    toFormData: (summon: ISummonView) => F;
    emptyForm: F;
  };
  /** See `EntityGrid`. */
  beforeCloseForm?: (close: () => void) => void;
  /** See `EntityGrid`. */
  renderExtraAction?: () => ReactNode;
}

const SummonGrid = <F,>({
  form,
  beforeCloseForm,
  renderExtraAction,
}: IProps<F>) => {
  const handles = useCssHandles(SummonGridHandles);
  const { canEdit } = useAuth();
  const { summons, loading, remove } = useSummons();
  const [removeError, setRemoveError] = useState('');
  const {
    classes,
    className,
    chooseClass,
    archetypes,
    archetype,
    setArchetype,
    families,
    family,
    setFamily,
    filtersActive,
    filter,
    clear,
  } = useSummonGrid(summons);

  const erase = async (summon: ISummonView) => {
    try {
      await remove(summon.slug);
    } catch (error) {
      setRemoveError(
        error instanceof Error
          ? error.message
          : 'Não foi possível excluir a invocação.'
      );
    }
  };

  return (
    <div className={handles.summonGrid}>
      <EntityGrid<ISummonView, F>
        entities={summons}
        loading={loading}
        erase={erase}
        toFormData={form?.toFormData ?? (() => undefined as F)}
        emptyForm={form?.emptyForm as F}
        labels={{
          title: 'INVOCAÇÕES DE TERRALÉM',
          subtitle: 'Criaturas vinculadas a um personagem.',
          createButton: '+ CADASTRAR INVOCAÇÃO',
          createTab: 'Nova Invocação',
          searchPlaceholder: 'Buscar invocação pelo nome...',
          emptyState: canEdit
            ? 'Nenhuma invocação cadastrada ainda.'
            : 'Nenhuma invocação publicada ainda.',
          deleteTitle: 'Excluir Invocação',
          deleteMessage: (name) =>
            `Tem certeza que deseja excluir ${name}? Esta ação não pode ser desfeita.`,
        }}
        renderCreateAction={form ? undefined : () => null}
        wideCards
        beforeCloseForm={beforeCloseForm}
        renderExtraAction={renderExtraAction}
        filters={
          <div className={handles.summonGridFilters}>
            <Dropdown
              label="Classe"
              showLabel
              value={className}
              options={classes}
              onChange={chooseClass}
            />
            <Dropdown
              label="Arquétipo"
              showLabel
              value={archetype}
              options={archetypes}
              onChange={setArchetype}
            />
            <Dropdown
              label="Família"
              showLabel
              value={family}
              options={families}
              onChange={setFamily}
            />
          </div>
        }
        filter={filter}
        filtersActive={filtersActive}
        filteredEmptyState="Nenhuma invocação com essa busca e esses filtros."
        onClearFilters={clear}
        renderCard={({ entity, onClick, onEdit, onDelete, onEditInNewTab }) => (
          <CreatureCard
            key={entity.slug}
            creature={entity}
            onClick={onClick}
            onEdit={form ? onEdit : undefined}
            onEditInNewTab={form ? onEditInNewTab : undefined}
            onDelete={onDelete}
            image={entity.forms[0]?.image ?? null}
            eyebrow={entity.origin?.className ?? null}
            meta={
              <>
                {entity.origin?.archetypeName}
                {entity.origin?.archetypeName && <br />}
                {entity.origin?.unlockLevel &&
                  `Nível ${entity.origin.unlockLevel}`}
              </>
            }
            draft={canEdit && entity.status === 'draft'}
            placeholder={
              <SummonPortraitIcon className={handles.summonGridPortrait} />
            }
            nameButton
          />
        )}
        renderData={(summon) => (
          <SummonData key={summon.slug} summon={summon} />
        )}
        renderForm={(props) => form?.render(props)}
      />
      <AlertModal
        isOpen={!!removeError}
        title="Não foi possível excluir"
        message={removeError}
        onClose={() => setRemoveError('')}
      />
    </div>
  );
};

export default SummonGrid;
