'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PlusIcon } from '../../Icons';
import ItemRailHandles from './handles';

export interface IRailShop {
  id: string;
  name: string;
  count: number;
  categories: { id: string; name: string; count: number; isNew: boolean }[];
}

interface IProps {
  shops: IRailShop[];
  total: number;
  shop: string | null;
  category: string | null;
  // Só a staff vê o atalho "Nova categoria".
  canEdit: boolean;
  onShop: (shop: string | null) => void;
  onCategory: (category: string | null) => void;
  // `null`: sem loja escolhida (o campo vem vazio no construtor).
  onNewCategory: (shop: string | null) => void;
}

/**
 * Régua de lojas: navegação e filtro ao mesmo tempo, com o volume de cada
 * uma. A loja escolhida abre as categorias. No celular vira uma faixa rolável
 * presa ao topo (só as lojas); o atalho "Nova categoria" fica preso à direita,
 * fora da área rolável.
 */
const Rail = ({
  shops,
  total,
  shop,
  category,
  canEdit,
  onShop,
  onCategory,
  onNewCategory,
}: IProps) => {
  const handles = useCssHandles(ItemRailHandles);
  const shortcut = (target: string | null, pill = false) => {
    const name = shops.find((s) => s.id === target)?.name;
    const label = name ? `Nova categoria em ${name}` : 'Nova categoria';
    return (
      <button
        type="button"
        className={`${handles.itemRailNew}${
          pill ? ` ${applyModifiers(handles.itemRailNew, 'pill')}` : ''
        }`}
        aria-label={label}
        title={label}
        onClick={() => onNewCategory(target)}
      >
        <PlusIcon />
        <span>{pill ? 'Categoria' : 'Nova categoria'}</span>
      </button>
    );
  };
  return (
    <div
      className={`${handles.itemRailWrap}${
        canEdit ? ` ${applyModifiers(handles.itemRailWrap, 'staff')}` : ''
      }`}
    >
      <nav className={handles.itemRail} aria-label="Lojas">
        <span className={handles.itemRailHead}>Lojas</span>
        <button
          type="button"
          className={handles.itemRailShop}
          aria-current={!shop ? 'true' : undefined}
          onClick={() => onShop(null)}
        >
          Todas
          <span className={handles.itemRailCount}>{total}</span>
        </button>
        {shops.map((s) => (
          <div key={s.id} className={handles.itemRailGroup}>
            <button
              type="button"
              className={handles.itemRailShop}
              aria-current={shop === s.id && !category ? 'true' : undefined}
              onClick={() => onShop(s.id)}
            >
              {s.name}
              <span className={handles.itemRailCount}>{s.count}</span>
            </button>
            {shop === s.id && (s.categories.length > 0 || canEdit) && (
              <div className={handles.itemRailCats}>
                {s.categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={handles.itemRailCat}
                    aria-current={category === c.id ? 'true' : undefined}
                    onClick={() => onCategory(category === c.id ? null : c.id)}
                  >
                    <span className={handles.itemRailCatName}>
                      {c.name}
                      {canEdit && c.isNew && (
                        <span className={handles.itemRailSeal}>nova</span>
                      )}
                    </span>
                    <span className={handles.itemRailCount}>{c.count}</span>
                  </button>
                ))}
                {canEdit && shortcut(s.id)}
              </div>
            )}
          </div>
        ))}
        {canEdit && !shop && shortcut(null)}
      </nav>
      {canEdit && (
        <div className={handles.itemRailBar}>{shortcut(shop, true)}</div>
      )}
    </div>
  );
};

export default Rail;
