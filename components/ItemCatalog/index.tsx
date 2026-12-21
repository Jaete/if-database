'use client';

import { useState } from 'react';
import { useOptionalAuth } from '@/app/context/AuthContext';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopIdOf, shopOf, type ICatalog } from '@/lib/itemCatalog';
import { CloseIcon, DownloadIcon, PlusIcon } from '../Icons';
import ConfirmModal from '../ConfirmModal';
import ItemButton from '../ItemButton';
import ItemState from '../ItemState';
import Skeleton, { SkeletonStatus } from '../Skeleton';
import ShopManager from '../ShopManager';
import BulkBar from './BulkBar';
import Category from './Category';
import CategoryEditor from './CategoryEditor';
import Detail from './Detail';
import EffectEditor from './EffectEditor';
import Effects from './Effects';
import Filters from './Filters';
import ImportChoice from './ImportChoice';
import ImportModal from './ImportModal';
import BbcodeModal from './ImportModal/BbcodeModal';
import CsvModal from './ImportModal/CsvModal';
import Source from './ImportModal/Source';
import ItemEditor from './ItemEditor';
import Rail from './Rail';
import { useItemCatalog } from './useItemCatalog';
import ItemCatalogHandles from './handles';
import '@/styles/components/itemCatalog.scss';

interface IProps {
  initial: ICatalog;
  // Item que abre a gaveta de cara (`?item=slug`).
  initialItem?: string;
}

/**
 * O catálogo de itens de Terralém: as lojas do fórum em tabelas e cartões, com
 * o detalhe numa gaveta e, para a staff, os editores e a importação.
 */
const ItemCatalog = ({ initial, initialItem }: IProps) => {
  const handles = useCssHandles(ItemCatalogHandles);
  const auth = useOptionalAuth();
  const canEdit = auth?.canEdit ?? false;
  const cat = useItemCatalog({ initial, initialItem, canEdit });
  // Estado vazio: as origens de importação num modal (`shop` = a seção).
  const [choice, setChoice] = useState<{ shop?: string } | null>(null);
  const { catalog, filters } = cat;

  const total = catalog.items.length;
  const editingItem = cat.itemEditor?.slug
    ? (catalog.items.find((i) => i.slug === cat.itemEditor?.slug) ?? null)
    : null;
  const editingEffect = cat.effectEditor?.key
    ? (catalog.effects.find((e) => e.key === cat.effectEditor?.key) ?? null)
    : null;
  const editingCategory = cat.categoryEditor
    ? (catalog.categories.find((c) => c.key === cat.categoryEditor) ?? null)
    : null;
  const deletingItem = cat.deleting
    ? (catalog.items.find((i) => i.slug === cat.deleting) ?? null)
    : null;
  const anyModal =
    !!cat.itemEditor ||
    !!cat.effectEditor ||
    !!cat.categoryEditor ||
    !!cat.newCategory ||
    cat.importing ||
    !!cat.csvImport ||
    cat.bbcodeImport ||
    cat.shopManager ||
    !!cat.deleting;
  const sheetCategories = cat.orderedCategories.filter(
    (c) => !filters.shop || shopIdOf(c, catalog.shops) === filters.shop
  );

  const results = () => {
    if (cat.loading) {
      return (
        <div className={handles.itemLoading} aria-hidden="false">
          <SkeletonStatus>Carregando itens…</SkeletonStatus>
          {[0, 1].map((n) => (
            <div key={n}>
              <Skeleton>Loja de Armas · 8 itens</Skeleton>
              <Skeleton>Categoria</Skeleton>
              <Skeleton>
                Descrição da categoria em duas linhas, carregando do banco de
                dados.
              </Skeleton>
            </div>
          ))}
        </div>
      );
    }
    if (cat.loadError) {
      return (
        <ItemState
          title="Não foi possível carregar os itens"
          actions={
            <ItemButton onClick={() => void cat.reload()}>
              Tentar de novo
            </ItemButton>
          }
        >
          {cat.loadError}
        </ItemState>
      );
    }
    if (total === 0) {
      return (
        <ItemState
          title="As lojas ainda estão vazias"
          actions={
            canEdit && (
              <>
                <ItemButton
                  variant="primary"
                  icon={<DownloadIcon />}
                  onClick={() => setChoice({})}
                >
                  Importar
                </ItemButton>
                <ItemButton
                  icon={<PlusIcon />}
                  onClick={() => cat.setItemEditor({ slug: null })}
                >
                  Novo item
                </ItemButton>
              </>
            )
          }
        >
          {canEdit
            ? 'Nenhum item foi cadastrado. Importe as lojas do fórum para começar; a prévia mostra tudo antes de gravar.'
            : 'Os itens das lojas de Terralém ainda não foram cadastrados. Volte mais tarde.'}
        </ItemState>
      );
    }
    // Só a loja está escolhida e ela não tem item algum (depois de um wipe).
    const emptyShop =
      cat.groups.length === 0 &&
      cat.chips.length === 1 &&
      cat.chips[0].key === 'shop' &&
      filters.shop
        ? cat.shopCounts.find((s) => s.id === filters.shop)
        : undefined;
    if (emptyShop && emptyShop.count === 0) {
      const shop = shopOf(emptyShop.id, catalog.shops);
      return (
        <ItemState
          title={canEdit ? `Nenhum item em ${shop.label}` : 'Ainda sem itens'}
          actions={
            canEdit && (
              <>
                {!('custom' in shop && shop.custom) && (
                  <ItemButton
                    variant="primary"
                    icon={<DownloadIcon />}
                    onClick={() => setChoice({ shop: shop.id })}
                  >
                    Importar
                  </ItemButton>
                )}
                <ItemButton
                  icon={<PlusIcon />}
                  onClick={() => cat.setNewCategory({ shop: shop.id })}
                >
                  Criar categoria
                </ItemButton>
              </>
            )
          }
        >
          {canEdit
            ? 'custom' in shop && shop.custom
              ? 'Nenhuma categoria nem item. Crie uma categoria para começar.'
              : `Nenhuma categoria nem item. Importe do fórum (${shop.id}) para criar as categorias com as colunas da tabela, ou crie à mão.`
            : 'Esta loja ainda não tem itens. Volte em breve.'}
        </ItemState>
      );
    }
    if (cat.groups.length === 0) {
      return (
        <ItemState
          title="Nenhum item com esses filtros"
          actions={
            <ItemButton onClick={cat.clearAll}>Limpar filtros</ItemButton>
          }
        >
          Filtros ativos: {cat.chips.map((c) => c.label).join(', ')}. Tente
          remover algum, ou procure na aba Efeitos se você lembra do efeito e
          não do nome.
        </ItemState>
      );
    }
    return (
      <>
        <div className={handles.itemMeta}>
          <span className={handles.itemMetaCount} role="status">
            {plural(cat.visibleCount, 'item', 'itens')} em{' '}
            {plural(cat.groups.length, 'categoria', 'categorias')}
          </span>
          {cat.chips.length > 0 && (
            <span className={handles.itemActive}>
              {cat.chips.map((chip) => (
                <span key={chip.key} className={handles.itemChip}>
                  {chip.label}
                  <button
                    type="button"
                    aria-label={`Remover filtro ${chip.label}`}
                    onClick={() => cat.clearFilter(chip.key)}
                  >
                    <CloseIcon />
                  </button>
                </span>
              ))}
              <button
                type="button"
                className={handles.itemLink}
                onClick={cat.clearAll}
              >
                Limpar
              </button>
            </span>
          )}
        </div>
        {cat.groups.map((group) => (
          <Category
            key={group.category._id}
            group={group}
            shops={catalog.shops}
            canEdit={canEdit}
            selected={cat.detail}
            checked={cat.checked}
            onToggleChecked={cat.toggleChecked}
            onOpen={cat.openItem}
            onEditItem={(slug) => cat.setItemEditor({ slug })}
            onDeleteItem={cat.setDeleting}
            onEditCategory={cat.setCategoryEditor}
            onAddItem={(categoryId) =>
              cat.setItemEditor({ slug: null, categoryId })
            }
            onImportItem={(key) => cat.openCsvImport('single', key)}
          />
        ))}
      </>
    );
  };

  return (
    <div className={handles.itemCatalog}>
      <div className={handles.itemPage}>
        <header className={handles.itemHead}>
          <div>
            <h1 className={handles.itemTitle}>Itens</h1>
            <p className={handles.itemSub}>
              As lojas de Terralém: armas, armaduras, consumíveis, serviços e
              grimórios, com os efeitos que carregam.
            </p>
            <div className={handles.itemTabs} role="tablist" aria-label="Seção">
              <button
                type="button"
                role="tab"
                className={handles.itemTab}
                aria-selected={cat.tab === 'items'}
                onClick={() => cat.setTab('items')}
              >
                Itens<small className={handles.itemTabCount}>{total}</small>
              </button>
              <button
                type="button"
                role="tab"
                className={handles.itemTab}
                aria-selected={cat.tab === 'effects'}
                onClick={() => cat.setTab('effects')}
              >
                Efeitos
                <small className={handles.itemTabCount}>
                  {catalog.effects.length}
                </small>
              </button>
            </div>
          </div>
          {canEdit && (
            <div className={handles.itemActions}>
              {cat.tab === 'items' ? (
                <>
                  <Source
                    onForum={() => cat.openImport()}
                    onSingle={() => cat.openCsvImport('single')}
                    onMany={() => cat.openCsvImport('many')}
                    onBbcode={cat.openBbcodeImport}
                  />
                  <ItemButton
                    icon={<PlusIcon />}
                    onClick={() => cat.setNewCategory({ shop: null })}
                  >
                    Nova categoria
                  </ItemButton>
                  <ItemButton onClick={cat.openShopManager}>Seções</ItemButton>
                  <ItemButton
                    variant="primary"
                    icon={<PlusIcon />}
                    onClick={() => cat.setItemEditor({ slug: null })}
                  >
                    Novo item
                  </ItemButton>
                </>
              ) : (
                <ItemButton
                  variant="primary"
                  icon={<PlusIcon />}
                  onClick={() => cat.setEffectEditor({ key: null })}
                >
                  Novo efeito
                </ItemButton>
              )}
            </div>
          )}
        </header>

        {cat.tab === 'items' ? (
          <div className={handles.itemLayout}>
            <Rail
              shops={cat.shopCounts}
              total={total}
              shop={filters.shop}
              category={filters.category}
              canEdit={canEdit}
              onNewCategory={(shop) => cat.setNewCategory({ shop })}
              onShop={(shop) => cat.patchFilters({ shop, category: null })}
              onCategory={(category) => cat.patchFilters({ category })}
            />
            <main className={handles.itemMain}>
              <Filters
                filters={filters}
                onChange={cat.patchFilters}
                onClear={cat.clearAll}
                categories={sheetCategories}
                shops={catalog.shops}
                activeCount={cat.sheetCount}
                visibleCount={cat.visibleCount}
              />
              {results()}
            </main>
          </div>
        ) : (
          <main>
            <Effects
              effects={cat.effectList}
              total={catalog.effects.length}
              query={cat.effectQuery}
              onQuery={cat.setEffectQuery}
              scope={cat.effectScope}
              onScope={cat.setEffectScope}
              canEdit={canEdit}
              onEdit={(key) => cat.setEffectEditor({ key })}
              onOpenItem={(slug) => {
                cat.setTab('items');
                cat.openItem(slug);
              }}
            />
          </main>
        )}
      </div>

      {cat.detailItem && (
        <Detail
          item={cat.detailItem}
          category={cat.categoryById.get(cat.detailItem.categoryId) ?? null}
          effectByKey={cat.effectByKey}
          shops={catalog.shops}
          canEdit={canEdit}
          suspended={anyModal}
          onClose={cat.closeDetail}
          onEdit={(slug) => {
            cat.closeDetail();
            cat.setItemEditor({ slug });
          }}
          onDelete={cat.setDeleting}
        />
      )}

      {canEdit && cat.itemEditor && (
        <ItemEditor
          key={cat.itemEditor.slug ?? 'new'}
          item={editingItem}
          catalog={catalog}
          defaultCategoryId={cat.itemEditor.categoryId ?? filters.category}
          onClose={() => cat.setItemEditor(null)}
          onSaved={cat.onSaved}
          onReleased={cat.reload}
        />
      )}
      {canEdit && cat.effectEditor && (
        <EffectEditor
          key={cat.effectEditor.key ?? 'new'}
          effect={editingEffect}
          catalog={catalog}
          onClose={() => cat.setEffectEditor(null)}
          onSaved={cat.onSaved}
          onReleased={cat.reload}
        />
      )}
      {canEdit && (editingCategory || cat.newCategory) && (
        <CategoryEditor
          key={editingCategory?.key ?? 'new'}
          category={editingCategory}
          catalog={catalog}
          initialShop={cat.newCategory?.shop ?? null}
          onClose={() => {
            cat.setCategoryEditor(null);
            cat.setNewCategory(null);
          }}
          onSaved={cat.onSaved}
          onReleased={cat.reload}
          onCreated={cat.onCategoryCreated}
          onDeleted={cat.onCategoryDeleted}
          onShowItems={(categoryId) => {
            const owner = cat.categoryById.get(categoryId);
            cat.patchFilters({
              shop: owner ? shopIdOf(owner, catalog.shops) : null,
              category: categoryId,
            });
          }}
        />
      )}
      {canEdit && (
        <ImportChoice
          isOpen={choice !== null}
          onClose={() => setChoice(null)}
          onForum={() => cat.openImport(choice?.shop)}
          onSingle={() => cat.openCsvImport('single')}
          onMany={() => cat.openCsvImport('many')}
          onBbcode={cat.openBbcodeImport}
        />
      )}
      {canEdit && cat.importing && (
        <ImportModal
          initialShop={cat.importShop ?? undefined}
          onClose={cat.closeImport}
          onApplied={cat.reload}
          onOpenCategory={cat.openCategoryByKey}
          onEditCategory={cat.editCategoryByKey}
        />
      )}
      {canEdit && cat.csvImport && (
        <CsvModal
          mode={cat.csvImport.mode}
          catalog={catalog}
          initialShop={filters.shop}
          initialCategoryKey={cat.csvImport.categoryKey}
          onClose={cat.closeCsvImport}
          onApplied={cat.reload}
          onOpenCategory={cat.openCategoryByKey}
        />
      )}
      {canEdit && cat.bbcodeImport && (
        <BbcodeModal
          catalog={catalog}
          initialShop={filters.shop}
          onClose={cat.closeBbcodeImport}
          onApplied={cat.reload}
          onOpenCategory={cat.openCategoryByKey}
        />
      )}
      {canEdit && cat.shopManager && (
        <ShopManager
          shops={catalog.shops}
          onChanged={cat.reload}
          onClose={cat.closeShopManager}
        />
      )}
      {canEdit && deletingItem && (
        <ConfirmModal
          isOpen
          title={`Excluir ${deletingItem.name}?`}
          message={
            deletingItem.isApp
              ? 'O item é apagado do catálogo. As fichas que o têm mantêm a cópia; a remoção nas fichas é manual.'
              : 'O item sai do catálogo e a importação do fórum não o traz de volta. As fichas que o têm mantêm a cópia; a remoção nas fichas é manual.'
          }
          confirmLabel="Excluir item"
          onConfirm={() => void cat.confirmDelete()}
          onClose={() => cat.setDeleting(null)}
        />
      )}

      {canEdit && cat.checked.length > 0 && (
        <BulkBar
          catalog={catalog}
          slugs={cat.checked}
          onClear={cat.clearChecked}
          onDone={cat.onSaved}
        />
      )}

      {cat.toast && (
        <div className={handles.itemToast} role="status">
          {cat.toast}
        </div>
      )}
    </div>
  );
};

export default ItemCatalog;
