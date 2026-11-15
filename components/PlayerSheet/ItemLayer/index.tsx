'use client';

import { useId, useState } from 'react';
import type { ItemRequest } from '../CatalogLayer/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { KIND_LABELS, TIERS, armorText, damageText } from '@/lib/itemFormat';
import { packOf, ruleLine, snapshotFromCatalog } from '@/lib/sheetItems';
import { CloseIcon, InfoIcon, PlusIcon, SearchIcon } from '../../Icons';
import ItemIcon from '../../ItemIcon';
import ItemTier from '../../ItemTier';
import ChoiceBar from '../ChoiceBar';
import { useLayerFrame } from '../CatalogLayer/useLayerFrame';
import ItemReader from '../ItemReader';
import QtyStepper from '../QtyStepper';
import RefinePips from '../RefinePips';
import Tray from '../Tray';
import { useItemLayerState } from './useItemLayer';
import ItemLayerHandles from './handles';
import CatalogLayerHandles from '../CatalogLayer/handles';
import '@/styles/components/sheetCodex.scss';
import '@/styles/components/itemLayer.scss';

interface IProps {
  request: ItemRequest;
  onClose: () => void;
}

const gil = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('pt-BR');

/**
 * A camada de escolha de itens, na mesma moldura das outras (barra, corpo,
 * bandeja): o catálogo de itens filtrado pelo que cabe no espaço, ou o
 * inventário. A staff escolhe; "Aplicar à ficha" só muda o rascunho.
 */
const ItemLayer = ({ request, onClose }: IProps) => {
  const handles = useCssHandles(ItemLayerHandles);
  const frame = useCssHandles(CatalogLayerHandles);
  const state = useItemLayerState(request, onClose);
  const { tray, slot, catalog } = state;
  const [leaving, setLeaving] = useState(false);
  const labelId = useId();
  const refineLabelId = useId();
  const customId = useId();
  const detailHeadingId = useId();

  const leave = () => (tray.changed ? setLeaving(true) : onClose());
  const back = () => {
    if (state.hasDetail) state.closeDetail();
    else leave();
  };
  const rootRef = useLayerFrame(back);

  const picked = state.pickId
    ? (state.catalog?.items.find((i) => i._id === state.pickId) ?? null)
    : null;
  const bannerOf = (categoryId: string) =>
    catalog?.categories.find((c) => c._id === categoryId)?.banner ?? null;
  const equippable = !!picked && picked.slots.length > 0;

  const column = (kind: string) =>
    kind === 'weapon'
      ? 'Dano'
      : kind === 'armor' || kind === 'shield'
        ? 'CA'
        : 'Efeito';
  const statKind = state.list[0]?.kind ?? 'gear';

  const rail = (
    <nav
      className={handles.sheetPickRail}
      aria-label={
        slot ? 'Categorias que cabem no espaço' : 'Categorias do inventário'
      }
    >
      <span className={handles.sheetPickRailHead}>
        {slot ? `Cabem em ${state.title}` : 'Vão para o inventário'}
      </span>
      {state.categories.map((c) => (
        <button
          key={c.key}
          type="button"
          className={handles.sheetPickCat}
          aria-current={c.key === state.activeKey}
          onClick={() => state.setCategoryKey(c.key)}
        >
          {c.name}
          <span className={handles.sheetPickCatCount}>{c.count}</span>
        </button>
      ))}
      {slot === 'offhand' && (
        <p className={handles.sheetPickRailNote}>
          Armas de duas mãos se escolhem pela mão principal.
        </p>
      )}
      {!slot && (
        <p className={handles.sheetPickRailNote}>
          Serviços (refeições, passagens, hospedagem) não entram no inventário.
          O que se equipa entra por um espaço.
        </p>
      )}
    </nav>
  );

  const empty = (
    <div className={handles.sheetPickEmpty}>
      <h4>
        {state.categories.length === 0
          ? 'Nenhum item cabe aqui ainda'
          : 'Nada aqui'}
      </h4>
      <p>
        {state.categories.length === 0
          ? slot
            ? 'Nenhuma loja do fórum vende itens para este espaço. A staff cria o item no catálogo do app e ele aparece aqui.'
            : 'O catálogo não tem itens para o inventário.'
          : 'Nenhum item com esse filtro. Limpe a busca ou o tier.'}
      </p>
      {state.categories.length === 0 && slot && (
        <a
          className={handles.sheetPickBtn}
          href="/items"
          target="_blank"
          rel="noopener noreferrer"
        >
          Criar item no catálogo
        </a>
      )}
    </div>
  );

  const rows = state.list.map((item) => {
    const on = state.pickId === item._id;
    const equipped =
      state.current?.kind === 'copy' && state.current.copy.itemId === item._id;
    const stat = item.weapon
      ? damageText(item.weapon.damage)
      : item.armor
        ? armorText(item.armor)
        : ruleLine(item);
    const pack = packOf(item);
    const n = state.picks[item._id] ?? 0;
    const named = item.effects.find((e) => e.type === 'ref');

    return (
      <tr
        key={item._id}
        className={`${handles.sheetPickRow}${
          on || n > 0 ? ` ${applyModifiers(handles.sheetPickRow, 'on')}` : ''
        }`}
        onClick={slot ? () => state.pick(item._id) : undefined}
      >
        {slot ? (
          <td>
            <label className={handles.sheetPickRadio}>
              <input
                type="radio"
                name="item-pick"
                checked={on}
                onChange={() => state.pick(item._id)}
                aria-label={`Escolher ${item.name}`}
              />
              <span className={handles.sheetPickRadioDot} aria-hidden="true" />
            </label>
          </td>
        ) : null}
        <td>
          <ItemTier tier={item.tier} />
        </td>
        <td>
          <span className={handles.sheetPickName}>
            <ItemIcon
              icon={item.icon}
              fallback={bannerOf(item.categoryId)}
              size="sm"
            />
            <span className={handles.sheetPickNameText}>
              <b>{item.name}</b>
              {(equipped || item.twoHanded || named) && (
                <span className={handles.sheetPickTags}>
                  {equipped && (
                    <span className={handles.sheetPickTag}>Equipado agora</span>
                  )}
                  {item.twoHanded && (
                    <span className={handles.sheetPickTag}>Duas mãos</span>
                  )}
                  {named && named.type === 'ref' && (
                    <span className={handles.sheetPickTag}>{named.name}</span>
                  )}
                </span>
              )}
            </span>
          </span>
        </td>
        <td className={handles.sheetPickCell} data-label={column(statKind)}>
          <span className={handles.sheetPickMono}>{stat || '—'}</span>
        </td>
        <td className={handles.sheetPickCell} data-label="Gil">
          <span className={handles.sheetPickMono}>{gil(item.price)}</span>
        </td>
        {!slot && (
          <td className={handles.sheetPickCell} data-label="Na ficha">
            <span className={handles.sheetPickMono}>
              {state.have(item._id) ? `×${state.have(item._id)}` : '—'}
            </span>
          </td>
        )}
        <td>
          {!slot ? (
            n > 0 ? (
              <QtyStepper
                value={n}
                step={pack}
                min={0}
                fixed
                label={`Quantidade de ${item.name} a adicionar`}
                onChange={(next) => state.changePick(item._id, next - n)}
              />
            ) : (
              <button
                type="button"
                className={handles.sheetPickBtn}
                onClick={() => state.changePick(item._id, pack)}
              >
                <PlusIcon />
                {pack > 1 ? `1 pacote (${pack})` : 'Adicionar'}
              </button>
            )
          ) : (
            <button
              type="button"
              className={handles.sheetPickInfo}
              aria-label={`Detalhes de ${item.name}`}
              onClick={(event) => {
                event.stopPropagation();
                state.openDetail(item._id);
              }}
            >
              <InfoIcon />
            </button>
          )}
        </td>
      </tr>
    );
  });

  const drawer = state.detailItem && catalog && (
    <aside
      className={handles.sheetPickDrawer}
      aria-label={`Detalhe de ${state.detailItem.name}`}
    >
      <div className={handles.sheetPickDrawerBar}>
        <span>{state.detailItem.categoryName}</span>
        <button
          type="button"
          className={handles.sheetPickInfo}
          aria-label="Fechar"
          onClick={state.closeDetail}
        >
          <CloseIcon />
        </button>
      </div>
      <div className={handles.sheetPickDrawerBody}>
        <ItemReader
          headingId={detailHeadingId}
          kicker={KIND_LABELS[state.detailItem.kind]}
          snapshot={snapshotFromCatalog(catalog, state.detailItem)}
          actions={
            <button
              type="button"
              className={`${handles.sheetPickBtn} ${applyModifiers(handles.sheetPickBtn, 'primary')}`}
              onClick={() => state.pick(state.detailItem!._id)}
            >
              Escolher este
            </button>
          }
        />
      </div>
    </aside>
  );

  const controls = slot && state.copy && (
    <>
      <div className={handles.sheetPickControls}>
        {equippable && (
          <div className={handles.sheetPickField}>
            <span id={refineLabelId}>Refino desta cópia</span>
            <RefinePips
              value={state.refine}
              onChange={state.setRefine}
              labelledBy={refineLabelId}
            />
          </div>
        )}
        <div className={handles.sheetPickField}>
          <label htmlFor={customId}>Nome próprio</label>
          <input
            id={customId}
            className={handles.sheetPickInput}
            type="text"
            maxLength={40}
            placeholder="Opcional, ex.: Vésper"
            value={state.custom}
            onChange={(event) => state.setCustom(event.target.value)}
          />
        </div>
      </div>
      {state.canKeep && (
        <label className={handles.sheetPickKeep}>
          <input
            type="checkbox"
            checked={state.keep}
            onChange={(event) => state.setKeep(event.target.checked)}
          />
          Guardar o que sai no inventário
        </label>
      )}
    </>
  );

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={frame.sheetCodex}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      data-inner-open
    >
      <ChoiceBar
        labelId={labelId}
        playerName={state.playerName}
        title={state.title}
        stack={state.stack}
        onBack={back}
        onLeave={leave}
      />
      <div className={frame.sheetCodexBody}>
        {state.failed ? (
          <p className={frame.sheetCodexLoading}>
            Não foi possível carregar o catálogo de itens. Volte à ficha e tente
            de novo.
          </p>
        ) : state.loading ? (
          <p className={frame.sheetCodexLoading}>Carregando o catálogo...</p>
        ) : (
          <div className={handles.sheetPick}>
            {rail}
            <div className={handles.sheetPickMain}>
              <div className={handles.sheetPickHead}>
                <h3>
                  {state.title}
                  {state.activeCategory
                    ? ` · ${state.activeCategory.name}`
                    : ''}
                </h3>
                <p>
                  {slot
                    ? 'Escolha um item; a bandeja mostra o que entra e o que sai.'
                    : state.list[0] && packOf(state.list[0]) > 1
                      ? `Vendida em pacotes de ${packOf(state.list[0])}: cada + soma um pacote.`
                      : 'Cada + soma uma unidade. Sem limite de pilha.'}
                </p>
              </div>
              {state.activeKey && (
                <div className={handles.sheetPickTools}>
                  <label className={handles.sheetPickSearch}>
                    <span className={handles.sheetPickSr}>Buscar</span>
                    <SearchIcon />
                    <input
                      type="search"
                      className={handles.sheetPickSearchInput}
                      placeholder={`Buscar em ${state.activeCategory?.name ?? ''}`}
                      value={state.query}
                      onChange={(event) => state.setQuery(event.target.value)}
                    />
                  </label>
                  {slot && (
                    <div
                      className={handles.sheetPickTiers}
                      role="group"
                      aria-label="Tier"
                    >
                      {TIERS.map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={handles.sheetPickTier}
                          aria-pressed={state.tier === t}
                          onClick={() => state.toggleTier(t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {state.list.length > 0 ? (
                <div className={handles.sheetPickTableWrap}>
                  <table className={handles.sheetPickTable}>
                    <thead>
                      <tr>
                        {slot && (
                          <th scope="col">
                            <span className={handles.sheetPickSr}>Escolha</span>
                          </th>
                        )}
                        <th scope="col">Tier</th>
                        <th scope="col">Item</th>
                        <th scope="col">{column(statKind)}</th>
                        <th scope="col">Gil</th>
                        {!slot && <th scope="col">Na ficha</th>}
                        <th scope="col">
                          <span className={handles.sheetPickSr}>
                            {slot ? 'Detalhe' : 'Adicionar'}
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>{rows}</tbody>
                  </table>
                </div>
              ) : (
                empty
              )}
            </div>
            {drawer}
          </div>
        )}
      </div>
      <Tray
        tray={tray}
        leaving={leaving}
        controls={controls}
        onUndo={state.undo}
        onApply={state.apply}
        onConfirmRemoval={() => {}}
        onKeep={() => setLeaving(false)}
        onDiscardAndLeave={onClose}
      />
    </div>
  );
};

export default ItemLayer;
