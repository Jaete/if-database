'use client';

import { useId } from 'react';
import type { ReactNode, RefObject } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { ICatalog, IItemView } from '@/lib/itemCatalog';
import {
  KIND_LABELS,
  TIERS,
  armorText,
  damageText,
  effectText,
} from '@/lib/itemFormat';
import { packOf, ruleLine, snapshotFromCatalog } from '@/lib/sheetItems';
import { plural } from '@/lib/plural';
import { lockReason, type TCart } from '@/lib/shopCart';
import { CloseIcon, LockIcon, PlusIcon, SearchIcon } from '../../../Icons';
import ItemIcon from '../../../ItemIcon';
import ItemTier from '../../../ItemTier';
import ItemReader from '../../ItemReader';
import QtyStepper from '../../QtyStepper';
import { formatNumber } from '../../sheetData';
import { useBrowse } from './useBrowse';
import BrowseHandles from './handles';
import ItemLayerHandles from '../../ItemLayer/handles';

interface IProps {
  catalog: ICatalog;
  cart: TCart;
  /** Prices the server corrected, by item. */
  prices: Record<string, number>;
  setPacks: (id: string, packs: number) => void;
  gil: number;
  /** Gil left after what is in the cart. */
  left: number;
  have: (itemId: string) => number;
  shopOfItem: (categoryId: string, fallback: string) => string;
  detailId: string | null;
  onDetail: (id: string | null) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** What does not fit the Gil left cannot be added. */
  strict?: boolean;
}

const statOf = (item: IItemView): string =>
  item.weapon
    ? damageText(item.weapon.damage)
    : item.armor
      ? armorText(item.armor)
      : ruleLine(item) ||
        item.effects
          .filter((e) => e.type !== 'ref')
          .map(effectText)
          .join(', ');

/** The shops: categories on the side, the items of one on a table. */
const Browse = ({
  catalog,
  cart,
  prices,
  setPacks,
  gil,
  left,
  have,
  shopOfItem,
  detailId,
  onDetail,
  headingRef,
  strict = false,
}: IProps) => {
  const handles = useCssHandles(BrowseHandles);
  const pick = useCssHandles(ItemLayerHandles);
  const selectId = useId();
  const detailHeadingId = useId();
  const items = catalog.items.map((item) =>
    prices[item._id] === undefined ? item : { ...item, price: prices[item._id] }
  );
  // The ref is taken apart: the compiler would treat all of `view` as one.
  const { railRef, ...view } = useBrowse({ catalog, items, gil, shopOfItem });
  const { shop, category, list, searching } = view;

  const bannerOf = (categoryId: string) =>
    catalog.categories.find((c) => c._id === categoryId)?.banner ?? null;
  const lockOf = (item: IItemView) =>
    lockReason(item, shopOfItem(item.categoryId, item.shop));

  const kind = list[0]?.kind;
  const statLabel = searching
    ? 'Dano, CA ou efeito'
    : kind === 'weapon'
      ? 'Dano'
      : kind === 'armor' || kind === 'shield'
        ? 'CA'
        : 'Efeito';
  const hasStat = list.some(statOf);

  const lockNote = (reason: string): ReactNode => (
    <span className={handles.sheetBuyLock}>
      <LockIcon />
      {reason}
    </span>
  );

  // Adding swaps the button for a stepper (and back): the focus follows.
  const keepFocus = (host: Element | null | undefined) =>
    requestAnimationFrame(() => {
      const buttons = host?.querySelectorAll('button');
      buttons?.[buttons.length - 1]?.focus();
    });

  const addControl = (item: IItemView, primary = false) => {
    const pack = packOf(item);
    const packs = cart[item._id] ?? 0;
    return packs > 0 ? (
      <QtyStepper
        value={packs * pack}
        step={pack}
        min={0}
        fixed
        label={`Quantidade de ${item.name} no carrinho`}
        onChange={(units) => {
          if (units <= 0) {
            const stepper = document.activeElement?.closest('[role="group"]');
            keepFocus(stepper?.parentElement);
          }
          setPacks(item._id, units / pack);
        }}
      />
    ) : (
      <button
        type="button"
        className={`${pick.sheetPickBtn}${
          primary ? ` ${applyModifiers(pick.sheetPickBtn, 'primary')}` : ''
        }`}
        aria-label={`Pôr ${item.name} no carrinho`}
        disabled={strict && Number(item.price) > left}
        onClick={(event) => {
          keepFocus(event.currentTarget.parentElement);
          setPacks(item._id, 1);
        }}
      >
        <PlusIcon />
        {pack > 1 ? `1 pacote (${pack})` : 'Adicionar'}
      </button>
    );
  };

  const detail = detailId ? items.find((i) => i._id === detailId) : undefined;

  if (!shop || !category) {
    return (
      <div className={pick.sheetPickEmpty}>
        <h4>Nada à venda</h4>
        <p>O catálogo ainda não tem itens.</p>
      </div>
    );
  }

  return (
    <div
      className={`${pick.sheetPick} ${applyModifiers(pick.sheetPick, 'buy')}`}
    >
      <nav
        ref={railRef}
        className={pick.sheetPickRail}
        aria-label="Lojas e categorias"
      >
        {view.shops.map((s) => (
          <div key={s.id}>
            <button
              type="button"
              className={handles.sheetBuyShop}
              aria-expanded={s.id === shop.id}
              onClick={() => {
                view.openShop(s.id);
                onDetail(null);
              }}
            >
              {s.name}
              <span className={pick.sheetPickCatCount}>{s.count}</span>
            </button>
            {s.id === shop.id && (
              <div className={handles.sheetBuyCats}>
                {s.categories.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={pick.sheetPickCat}
                    aria-current={!searching && c.key === category.key}
                    onClick={() => {
                      view.openCategory(c.key);
                      onDetail(null);
                    }}
                  >
                    {c.name}
                    <span className={pick.sheetPickCatCount}>{c.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className={pick.sheetPickMain}>
        <div className={pick.sheetPickHead}>
          <h3 ref={headingRef} tabIndex={-1}>
            {searching
              ? 'Busca em todas as lojas'
              : `${shop.name} · ${category.name}`}
          </h3>
          <p>
            {searching
              ? plural(list.length, 'item encontrado', 'itens encontrados')
              : list[0] && packOf(list[0]) > 1
                ? 'Vendidas em pacote: o preço é o do pacote.'
                : 'O item comprado vai para o inventário. O nome abre os detalhes.'}
          </p>
        </div>
        <label className={handles.sheetBuySelect} htmlFor={selectId}>
          <span>Loja e categoria</span>
          <select
            id={selectId}
            value={category.key}
            onChange={(e) => view.openCategory(e.target.value)}
          >
            {view.shops.map((s) => (
              <optgroup key={s.id} label={s.label}>
                {s.categories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className={pick.sheetPickTools}>
          <label className={pick.sheetPickSearch}>
            <span className={pick.sheetPickSr}>Buscar em todas as lojas</span>
            <SearchIcon />
            <input
              type="search"
              className={pick.sheetPickSearchInput}
              placeholder="Buscar em todas as lojas"
              value={view.query}
              onChange={(e) => view.setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Esc empties the search before it leaves the shop.
                if (e.key !== 'Escape' || !view.query) return;
                e.preventDefault();
                view.setQuery('');
              }}
            />
          </label>
          <div className={pick.sheetPickTiers} role="group" aria-label="Tier">
            {TIERS.slice(0, 7).map((t) => (
              <button
                key={t}
                type="button"
                className={pick.sheetPickTier}
                aria-pressed={view.tier === t}
                onClick={() => view.toggleTier(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={handles.sheetBuyAfford}
            aria-pressed={view.affordable}
            onClick={view.toggleAffordable}
          >
            Até {formatNumber(gil)} gil
          </button>
        </div>

        {list.length === 0 ? (
          <div className={pick.sheetPickEmpty}>
            <h4>Nada aqui</h4>
            <p>
              Nenhum item com esse filtro. Limpe a busca, o tier ou o limite de
              gil.
            </p>
          </div>
        ) : (
          <div className={pick.sheetPickTableWrap}>
            <table className={pick.sheetPickTable}>
              <thead>
                <tr>
                  <th scope="col">Tier</th>
                  <th scope="col">Item</th>
                  {hasStat && <th scope="col">{statLabel}</th>}
                  <th scope="col">Gil</th>
                  <th scope="col">Na ficha</th>
                  <th scope="col">
                    <span className={pick.sheetPickSr}>Carrinho</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => {
                  const inCart = (cart[item._id] ?? 0) > 0;
                  const locked = lockOf(item);
                  const pack = packOf(item);
                  const price = Number(item.price);
                  const short = !locked && !inCart && price > left;
                  return (
                    <tr
                      key={item._id}
                      className={`${pick.sheetPickRow}${
                        inCart
                          ? ` ${applyModifiers(pick.sheetPickRow, 'on')}`
                          : ''
                      }${
                        locked
                          ? ` ${applyModifiers(pick.sheetPickRow, 'locked')}`
                          : ''
                      }`}
                    >
                      <td>
                        <ItemTier tier={item.tier} />
                      </td>
                      <td>
                        <span className={pick.sheetPickName}>
                          <ItemIcon
                            icon={item.icon}
                            fallback={bannerOf(item.categoryId)}
                            size="sm"
                          />
                          <span className={pick.sheetPickNameText}>
                            <button
                              type="button"
                              className={handles.sheetBuyName}
                              onClick={() => onDetail(item._id)}
                            >
                              {item.name}
                            </button>
                            {(searching || pack > 1 || item.twoHanded) && (
                              <span className={pick.sheetPickTags}>
                                {searching && (
                                  <span className={pick.sheetPickTag}>
                                    {item.categoryName}
                                  </span>
                                )}
                                {pack > 1 && (
                                  <span className={pick.sheetPickTag}>
                                    Pacote de {pack}
                                  </span>
                                )}
                                {item.twoHanded && (
                                  <span className={pick.sheetPickTag}>
                                    Duas mãos
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      {hasStat && (
                        <td
                          className={pick.sheetPickCell}
                          data-label={searching ? 'Efeito' : statLabel}
                        >
                          <span className={pick.sheetPickStat}>
                            {statOf(item) || '—'}
                          </span>
                        </td>
                      )}
                      <td className={pick.sheetPickCell} data-label="Gil">
                        <span className={pick.sheetPickMono}>
                          {item.price === null ? '—' : formatNumber(price)}
                        </span>
                        {short && (
                          <span className={handles.sheetBuyShort}>
                            faltam {formatNumber(price - Math.max(left, 0))}
                          </span>
                        )}
                      </td>
                      <td className={pick.sheetPickCell} data-label="Na ficha">
                        <span className={pick.sheetPickMono}>
                          {have(item._id) ? `×${have(item._id)}` : '—'}
                        </span>
                      </td>
                      <td
                        className={`${handles.sheetBuyAct}${
                          locked
                            ? ` ${applyModifiers(handles.sheetBuyAct, 'locked')}`
                            : ''
                        }`}
                      >
                        {locked ? lockNote(locked) : addControl(item)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail && (
        <aside
          className={pick.sheetPickDrawer}
          aria-label={`Detalhe de ${detail.name}`}
        >
          <div className={pick.sheetPickDrawerBar}>
            <span>{detail.categoryName}</span>
            <button
              type="button"
              className={pick.sheetPickInfo}
              aria-label="Fechar"
              onClick={() => onDetail(null)}
            >
              <CloseIcon />
            </button>
          </div>
          <div className={pick.sheetPickDrawerBody}>
            <ItemReader
              headingId={detailHeadingId}
              kicker={
                detail.price === null
                  ? KIND_LABELS[detail.kind]
                  : `${formatNumber(detail.price)} gil${
                      packOf(detail) > 1 ? ` o pacote de ${packOf(detail)}` : ''
                    }`
              }
              snapshot={snapshotFromCatalog(catalog, detail)}
              actions={
                lockOf(detail)
                  ? lockNote(lockOf(detail))
                  : addControl(detail, true)
              }
            />
          </div>
        </aside>
      )}
    </div>
  );
};

export default Browse;
