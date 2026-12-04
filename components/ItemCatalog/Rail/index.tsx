'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import ItemRailHandles from './handles';

export interface IRailShop {
  id: string;
  name: string;
  count: number;
  categories: { id: string; name: string; count: number }[];
}

interface IProps {
  shops: IRailShop[];
  total: number;
  shop: string | null;
  category: string | null;
  onShop: (shop: string | null) => void;
  onCategory: (category: string | null) => void;
}

/**
 * Régua de lojas: navegação e filtro ao mesmo tempo, com o volume de cada
 * uma. A loja escolhida abre as categorias. No celular vira uma faixa rolável
 * presa ao topo (só as lojas).
 */
const Rail = ({ shops, total, shop, category, onShop, onCategory }: IProps) => {
  const handles = useCssHandles(ItemRailHandles);
  return (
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
          {shop === s.id && s.categories.length > 0 && (
            <div className={handles.itemRailCats}>
              {s.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={handles.itemRailCat}
                  aria-current={category === c.id ? 'true' : undefined}
                  onClick={() => onCategory(category === c.id ? null : c.id)}
                >
                  {c.name}
                  <span className={handles.itemRailCount}>{c.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
};

export default Rail;
