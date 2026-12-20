'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { isImageUrl } from '@/lib/imageUrl';
import {
  SHOPS,
  displayOfCategory,
  shopIdOf,
  shopOf,
  type IShop,
} from '@/lib/itemCatalog';
import { CopyIcon, PencilIcon, PlusIcon, UploadIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemClamp from '../../ItemClamp';
import ItemProps from '../../ItemProps';
import type { IGroup } from '../useItemCatalog';
import Cards from './Cards';
import ItemCategoryHandles from './handles';

interface IProps {
  group: IGroup;
  shops: readonly IShop[];
  canEdit: boolean;
  selected: string | null;
  checked: string[];
  onToggleChecked: (slugs: string[], on: boolean) => void;
  onOpen: (slug: string) => void;
  onEditItem: (slug: string) => void;
  onDeleteItem: (slug: string) => void;
  onEditCategory: (key: string) => void;
  onAddItem: (categoryId: string) => void;
  // Atalho: importar um item da planilha já nesta categoria.
  onImportItem: (key: string) => void;
}

/** Uma categoria: a prancha da arte, o texto do fórum e os itens dela. */
const Category = ({
  group,
  shops = SHOPS,
  canEdit,
  selected,
  checked,
  onToggleChecked,
  onOpen,
  onEditItem,
  onDeleteItem,
  onEditCategory,
  onAddItem,
  onImportItem,
}: IProps) => {
  const handles = useCssHandles(ItemCategoryHandles);
  const [copied, setCopied] = useState(false);
  // Cola no fórum: o embed da loja desta categoria.
  const copyBbcode = async () => {
    try {
      await navigator.clipboard.writeText(`[loja=${group.category._id}]`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const { category, items, all } = group;
  const display = displayOfCategory(category);
  const shop = shopOf(shopIdOf(category, shops), shops);
  const banner =
    category.banner && isImageUrl(category.banner) ? category.banner : null;

  return (
    <section className={handles.itemCat} id={`item-cat-${category._id}`}>
      <header className={handles.itemCatHead}>
        <span
          className={handles.itemCatPlate}
          style={
            banner
              ? { backgroundImage: `url(${JSON.stringify(banner)})` }
              : undefined
          }
          role="img"
          aria-label={`Arte da categoria ${category.name}`}
        />
        <div className={handles.itemCatBody}>
          <p className={handles.itemCatShop}>
            <span className={handles.itemCatOrn} aria-hidden="true">
              ◆
            </span>
            {shop.label} · {items.length}{' '}
            {items.length === 1 ? 'item' : 'itens'}
          </p>
          <h2 className={handles.itemCatName}>{category.name}</h2>
          {category.description ? (
            <ItemClamp
              className={handles.itemCatDesc}
              text={category.description}
              lines={2}
            />
          ) : (
            <p className={handles.itemCatEmpty}>
              {category.isApp
                ? 'Sem descrição.'
                : 'Sem descrição no tópico do fórum.'}
            </p>
          )}
          <ItemProps properties={category.properties} />
        </div>
        {canEdit && (
          <div className={handles.itemCatActs}>
            <ItemButton
              variant="ghost"
              small
              icon={<UploadIcon />}
              onClick={() => onImportItem(category.key)}
            >
              Importar item da planilha
            </ItemButton>
            <ItemButton
              variant="ghost"
              small
              icon={<CopyIcon />}
              onClick={() => void copyBbcode()}
            >
              {copied ? 'BBCode copiado' : 'Copiar BBCode'}
            </ItemButton>
            <ItemButton
              variant="ghost"
              small
              icon={<PencilIcon />}
              onClick={() => onEditCategory(category.key)}
            >
              Categoria
            </ItemButton>
          </div>
        )}
      </header>
      {all.length === 0 ? (
        <div className={handles.itemCatNone}>
          <span className={handles.itemCatOrn} aria-hidden="true">
            ◆
          </span>
          <h3>Nenhum item ainda</h3>
          <p>
            {canEdit
              ? 'Adicione o primeiro item. As colunas desta categoria:'
              : 'Esta categoria ainda não tem itens. Volte mais tarde.'}
          </p>
          {canEdit && (
            <>
              <ul className={handles.itemCatNoneChips}>
                {category.columnDefs.map((def) => (
                  <li key={def.id} className={handles.itemCatNoneChip}>
                    {def.label}
                  </li>
                ))}
              </ul>
              <div className={handles.itemCatNoneActs}>
                <ItemButton
                  variant="primary"
                  icon={<PlusIcon />}
                  onClick={() => onAddItem(category._id)}
                >
                  Adicionar item
                </ItemButton>
                <ItemButton
                  variant="ghost"
                  icon={<PencilIcon />}
                  onClick={() => onEditCategory(category.key)}
                >
                  Colunas
                </ItemButton>
              </div>
            </>
          )}
        </div>
      ) : (
        <Cards
          category={category}
          items={items}
          books={display === 'books'}
          canEdit={canEdit}
          selected={selected}
          checked={checked}
          onToggleChecked={onToggleChecked}
          onOpen={onOpen}
        />
      )}
    </section>
  );
};

export default Category;
