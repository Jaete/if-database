'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { InfoIcon, LockIcon } from '../../../Icons';
import Pill from '../Pill';
import {
  selectable,
  type IMercadoTopicOption,
  type IShopOption,
} from '../flow';
import ItemButton from '../../../ItemButton';
import ItemImportShopsHandles from './handles';

interface IProps {
  shops: IShopOption[];
  // Os tópicos que o fórum Mercado lista hoje.
  topics: IMercadoTopicOption[];
  topicsError: string | null;
  linkError: string | null;
  onRelink: (shop: string, slug: string) => void;
  onCreate: (topic: IMercadoTopicOption) => void;
  selected: string[];
  onToggle: (id: string) => void;
  onAll: () => void;
  onClear: () => void;
}

/** Passo Lojas: o que entra na leitura, com o formato e o que já há no catálogo. */
const Shops = ({
  shops,
  topics,
  topicsError,
  linkError,
  onRelink,
  onCreate,
  selected,
  onToggle,
  onAll,
  onClear,
}: IProps) => {
  const handles = useCssHandles(ItemImportShopsHandles);
  const open = selectable(shops);
  const chosen = open.filter((s) => selected.includes(s.id)).length;
  const idOf = (slug: string) => slug.match(/^t\d+/)?.[0] ?? '';
  const linked = new Set(shops.map((s) => idOf(s.slug)));
  // Tópicos do Mercado que nenhuma seção lê: lojas novas.
  const fresh = topics.filter((t) => !linked.has(t.id));

  // O tópico de hoje desta seção: seletor fora do <label>, para o clique nele
  // não marcar a loja.
  const topicPicker = (shop: IShopOption) => {
    const current = idOf(shop.slug);
    const known = topics.some((t) => t.id === current);
    return (
      <div className={handles.itemImpTopic}>
        <label>
          <span>Tópico no fórum</span>
          <select
            className={handles.itemImpTopicSelect}
            value={known ? current : ''}
            disabled={topics.length === 0}
            onChange={(e) => {
              const next = topics.find((t) => t.id === e.target.value);
              if (next) onRelink(shop.id, next.slug);
            }}
          >
            {!known && (
              <option value="" disabled>
                {topics.length === 0
                  ? `${shop.slug} (lista indisponível)`
                  : `${shop.slug} (não está mais no Mercado)`}
              </option>
            )}
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.title}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  };

  const row = (shop: IShopOption) => {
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
      </label>
    );
  };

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
        {shops.map((shop) => (
          <div key={shop.id}>
            {row(shop)}
            {topicPicker(shop)}
          </div>
        ))}
      </div>
      {topicsError && (
        <div className={handles.itemImpFixed}>
          <InfoIcon aria-hidden="true" />
          <span>
            Não deu para ler a lista do Mercado ({topicsError}). A importação
            usa os últimos links salvos.
          </span>
        </div>
      )}
      {linkError && (
        <div className={handles.itemImpFixed} role="alert">
          <InfoIcon aria-hidden="true" />
          <span>{linkError}</span>
        </div>
      )}
      {fresh.length > 0 && (
        <div className={handles.itemImpNewTopics}>
          <p className={handles.itemImpLead}>
            Tópicos do Mercado que nenhuma seção lê. Crie uma seção para
            importar de um deles.
          </p>
          {fresh.map((t) => (
            <div key={t.id} className={handles.itemImpNewTopic}>
              <span>
                <strong>{t.title}</strong> <code>{t.id}</code>
              </span>
              <ItemButton small onClick={() => onCreate(t)}>
                Criar seção
              </ItemButton>
            </div>
          ))}
        </div>
      )}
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
