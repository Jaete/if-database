'use client';

import { useState, type ReactNode } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { useSummons } from '@/app/context/SummonsContext';
import type { ISummonView, TUse } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { effectiveForm } from '@/lib/summon/resolve';
import { hiddenFormIds } from '@/lib/summon/tree';
import { USE_LABELS, usesOf } from '@/lib/summon/uses';
import AlertModal from '@/components/AlertModal';
import CreatureCard from '@/components/CreatureCard';
import Dropdown from '@/components/Dropdown';
import EntityGrid, { type IEntityFormProps } from '@/components/EntityGrid';
import SummonData from '@/components/SummonData';
import BeastPortraitIcon from '@/components/Icons/BeastPortraitIcon';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import { toEditable } from '@/components/SummonEditForm/draft';
import { useSummonGrid } from './useSummonGrid';
import SummonGridHandles from './handles';
import '@/styles/components/summonGrid.scss';

const LABELS = {
  summon: {
    title: 'INVOCAÇÕES DE TERRALÉM',
    subtitle: 'Criaturas vinculadas a um personagem.',
    createButton: '+ CADASTRAR INVOCAÇÃO',
    createTab: 'Nova Invocação',
    searchPlaceholder: 'Buscar invocação pelo nome...',
    none: 'Nenhuma invocação cadastrada ainda.',
    unpublished: 'Nenhuma invocação publicada ainda.',
    deleteTitle: 'Excluir Invocação',
    filtered: 'Nenhuma invocação com essa busca e esses filtros.',
    removeFailed: 'Não foi possível excluir a invocação.',
  },
  animal: {
    title: 'ANIMAIS E COMPANHEIROS',
    subtitle: 'Montarias, bichos de fazenda e quem caminha ao lado de alguém.',
    createButton: '+ CADASTRAR ANIMAL',
    createTab: 'Novo Animal',
    searchPlaceholder: 'Buscar animal pelo nome...',
    none: 'Nenhum animal cadastrado ainda.',
    unpublished: 'Nenhum animal publicado ainda.',
    deleteTitle: 'Excluir Animal',
    filtered: 'Nenhum animal com essa busca e esses filtros.',
    removeFailed: 'Não foi possível excluir o animal.',
  },
} satisfies Record<TUse, Record<string, string>>;

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const formCount = ({ forms }: ISummonView) => {
  const branches = forms.filter((f) => f.parentId).length;
  return [
    plural(forms.length - branches, 'forma', 'formas'),
    branches && plural(branches, 'ramo', 'ramos'),
  ]
    .filter(Boolean)
    .join(' e ');
};

/** Invocations show the first form; animals, the last of the main line. */
const cardImage = (summon: ISummonView, use: TUse) => {
  const form =
    use === 'animal'
      ? summon.forms.filter((f) => !f.parentId).pop()
      : summon.forms[0];
  return (form && effectiveForm(summon, form.id, use)?.image) ?? null;
};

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
  const { use, summons, loading, remove, update, fresh, reload } = useSummons();
  const labels = LABELS[use];
  const animal = use === 'animal';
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
    diets,
    diet,
    setDiet,
    filtersActive,
    filter,
    clear,
  } = useSummonGrid(summons);

  const erase = async (summon: ISummonView) => {
    try {
      await remove(summon.slug);
    } catch (error) {
      setRemoveError(
        error instanceof Error ? error.message : labels.removeFailed
      );
    }
  };

  const setHidden = async (slug: string, formId: string, hidden: boolean) => {
    // Read again, so that what others saved meanwhile is not undone.
    const stored = await fresh(slug);
    const shown = summons.find((s) => s.slug === slug);
    // Revealing is confirmed over what is on screen: it has to be current.
    if (!hidden && shown && shown.updatedAt !== stored.updatedAt) {
      await reload();
      throw new Error(
        'A espécie foi alterada em outro lugar. Confira o que mudou e revele de novo.'
      );
    }
    await update({
      ...toEditable(stored),
      forms: stored.forms.map((form) => {
        if (form.id !== formId) return form;
        const next = { ...form, hidden };
        if (!hidden) delete (next as { hidden?: boolean }).hidden;
        return next;
      }),
    } as ISummonView);
  };

  const deleteMessage = (name: string) => {
    const uses = usesOf(summons.find((s) => s.name === name) ?? {});
    return uses.length > 1
      ? `${name} é um cadastro só para os dois usos. Excluir tira a espécie de ${USE_LABELS.animal} e de ${USE_LABELS.summon}, e não pode ser desfeito. Para tirar de um só, edite a espécie e desmarque o uso.`
      : `Tem certeza que deseja excluir ${name}? Esta ação não pode ser desfeita.`;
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
          title: labels.title,
          subtitle: labels.subtitle,
          createButton: labels.createButton,
          createTab: labels.createTab,
          searchPlaceholder: labels.searchPlaceholder,
          emptyState: canEdit ? labels.none : labels.unpublished,
          deleteTitle: labels.deleteTitle,
          deleteMessage,
        }}
        renderCreateAction={form ? undefined : () => null}
        wideCards
        beforeCloseForm={beforeCloseForm}
        renderExtraAction={renderExtraAction}
        filters={
          <div
            className={`${handles.summonGridFilters}${animal ? ` ${applyModifiers(handles.summonGridFilters, 'pair')}` : ''}`}
          >
            {!animal && (
              <>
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
              </>
            )}
            <Dropdown
              label="Família"
              showLabel
              value={family}
              options={families}
              onChange={setFamily}
            />
            {animal && (
              <Dropdown
                label="Dieta"
                showLabel
                value={diet}
                options={diets}
                onChange={setDiet}
              />
            )}
          </div>
        }
        filter={filter}
        filtersActive={filtersActive}
        filteredEmptyState={labels.filtered}
        onClearFilters={clear}
        renderCard={({ entity, onClick, onEdit, onDelete, onEditInNewTab }) => (
          <CreatureCard
            key={entity.slug}
            creature={entity}
            onClick={onClick}
            onEdit={form ? onEdit : undefined}
            onEditInNewTab={form ? onEditInNewTab : undefined}
            onDelete={onDelete}
            image={cardImage(entity, use)}
            eyebrow={
              (animal ? entity.family : entity.origin?.className) ?? null
            }
            meta={
              animal ? (
                <>
                  {entity.role}
                  {entity.role && <br />}
                  {formCount(entity)}
                  {canEdit && hiddenFormIds(entity.forms).size > 0 && (
                    <>
                      <br />
                      {plural(
                        hiddenFormIds(entity.forms).size,
                        'oculta',
                        'ocultas'
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  {entity.origin?.archetypeName}
                  {entity.origin?.archetypeName && <br />}
                  {entity.origin?.unlockLevel &&
                    `Nível ${entity.origin.unlockLevel}`}
                </>
              )
            }
            draft={canEdit && entity.status === 'draft'}
            placeholder={
              animal ? (
                <BeastPortraitIcon className={handles.summonGridPortrait} />
              ) : (
                <SummonPortraitIcon className={handles.summonGridPortrait} />
              )
            }
            nameButton
          />
        )}
        renderData={(selected, { edit }) => {
          // As stored now: revealing a form changes it under the drawer.
          const summon =
            summons.find((s) => s.slug === selected.slug) ?? selected;
          return (
            <SummonData
              key={summon.slug}
              summon={summon}
              use={use}
              onSetHidden={
                form
                  ? (formId, hidden) => setHidden(summon.slug, formId, hidden)
                  : undefined
              }
              onEdit={
                form
                  ? () => {
                      // The drawer sits above the modal.
                      window.dispatchEvent(new CustomEvent('drawer:close'));
                      edit();
                    }
                  : undefined
              }
            />
          );
        }}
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
