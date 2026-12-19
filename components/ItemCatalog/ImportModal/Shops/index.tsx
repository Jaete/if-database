'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { InfoIcon, LockIcon } from '../../../Icons';
import Pill from '../Pill';
import { selectable, type IShopOption } from '../flow';
import ItemImportShopsHandles from './handles';

interface IProps {
  shops: IShopOption[];
  selected: string[];
  onToggle: (id: string) => void;
  onAll: () => void;
  onClear: () => void;
}

/** Passo Lojas: o que entra na leitura, com o formato e o que já há no catálogo. */
const Shops = ({ shops, selected, onToggle, onAll, onClear }: IProps) => {
  const handles = useCssHandles(ItemImportShopsHandles);
  const open = selectable(shops);
  const chosen = open.filter((s) => selected.includes(s.id)).length;

  return (
    <div className={handles.itemImpPad}>
      <p className={handles.itemImpLead}>
        Marque as lojas que entram nesta leitura.
      </p>
      <div className={handles.itemImpShopsBar}>
        <span className={handles.itemImpCap}>
          {chosen} de {open.length} disponíveis
        </span>
        <span>
          <button type="button" className={handles.itemImpLink} onClick={onAll}>
            Marcar todas
          </button>
          {' · '}
          <button
            type="button"
            className={handles.itemImpLink}
            onClick={onClear}
          >
            Limpar
          </button>
        </span>
      </div>
      <div className={handles.itemImpShops}>
        {shops.map((shop) => {
          const count = (
            <div className={handles.itemImpShopCount}>
              <b>{shop.count}</b>no catálogo
            </div>
          );
          const name = (
            <div className={handles.itemImpShopName}>
              <strong>{shop.title}</strong>
              <code>{shop.id}</code>
            </div>
          );
          if (shop.paused) {
            return (
              <div
                key={shop.id}
                className={`${handles.itemImpShop} ${applyModifiers(handles.itemImpShop, 'off')}`}
              >
                <input
                  type="checkbox"
                  disabled
                  aria-label={`${shop.title} (indisponível)`}
                />
                {name}
                {count}
                <div className={handles.itemImpShopMeta}>
                  <Pill tone="warn" icon={<LockIcon aria-hidden="true" />}>
                    em obras (pausada)
                  </Pill>
                </div>
                <div className={handles.itemImpShopWhy}>
                  {shop.paused}. Fica de fora até reabrir.
                </div>
              </div>
            );
          }
          return (
            <label key={shop.id} className={handles.itemImpShop}>
              <input
                type="checkbox"
                checked={selected.includes(shop.id)}
                onChange={() => onToggle(shop.id)}
              />
              {name}
              {count}
              <div className={handles.itemImpShopMeta}>
                <Pill tone={shop.format === 'v2' ? 'ok' : undefined}>
                  {shop.format === 'v2' ? 'formato novo' : 'formato antigo'}
                </Pill>
                <span>
                  {shop.format === 'v2'
                    ? 'colunas inferidas da tabela do fórum'
                    : 'colunas fixas (Tier, Custo, Efeito…)'}
                </span>
              </div>
            </label>
          );
        })}
      </div>
      <div className={handles.itemImpFixed}>
        <InfoIcon aria-hidden="true" />
        <span>
          <strong>Efeitos de eventos (t280)</strong> entram sempre: os itens das
          lojas apontam para eles.
        </span>
      </div>
    </div>
  );
};

export default Shops;
