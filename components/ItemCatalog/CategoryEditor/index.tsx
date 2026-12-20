'use client';

import { useState } from 'react';
import {
  BUILTIN_SHOP_VIEWS,
  GLOSSARY_NAMES,
  shopIdOf,
  shopOf,
  splitProperty,
  type ICatalog,
  type ICategoryView,
  type IShopView,
} from '@/lib/itemCatalog';
import { KINDS, KIND_LABELS } from '@/lib/itemFormat';
import { useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CloseIcon, PlusIcon, TrashIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemIconButton from '../../ItemButton/IconButton';
import ItemField from '../../ItemField';
import ItemImageField from '../../ItemImageField';
import ItemSlotDoll from '../../ItemSlotDoll';
import Modal from '../../Modal';
import CategoryConfirm from '../CategoryConfirm';
import ShopManager from '../../ShopManager';
import ColumnList from './ColumnList';
import { useCategoryEditor } from './useCategoryEditor';
import ItemCategoryEditorHandles from './handles';
import EditorHandles from '../ItemEditor/handles';
import '@/styles/components/itemEditor.scss';

interface IProps {
  // `null`: categoria nova.
  category: ICategoryView | null;
  catalog: ICatalog;
  // Loja que o atalho da régua já escolheu (só na categoria nova).
  initialShop: string | null;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
  onReleased: () => void | Promise<void>;
  onCreated: (created: {
    _id: string;
    shop: string;
    name: string;
  }) => void | Promise<void>;
  onDeleted: (category: ICategoryView) => void | Promise<void>;
  onShowItems: (categoryId: string) => void;
}

const goTo = (id: string) => {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
};

/**
 * O construtor de categoria (criar e editar): Geral, Na ficha e Colunas. As
 * colunas viram campos do item; as ligadas a um papel alimentam o que o
 * sistema já entende (nome, preço, tier, dano…). Remover coluna com dados,
 * mudar tipo com perda e excluir a categoria passam por confirmação.
 */
const CategoryEditor = ({
  category,
  catalog,
  initialShop,
  onClose,
  onSaved,
  onReleased,
  onCreated,
  onDeleted,
  onShowItems,
}: IProps) => {
  const handles = useCssHandles(ItemCategoryEditorHandles);
  const shared = useCssHandles(EditorHandles);
  const [managingShops, setManagingShops] = useState(false);
  const [localShops, setLocalShops] = useState<IShopView[]>(catalog.shops);
  const ed = useCategoryEditor({
    category,
    catalog,
    initialShop,
    onSaved,
    onClose,
    onReleased,
    onCreated,
    onDeleted,
  });
  const [propName, setPropName] = useState('');

  const refreshLocalShops = async () => {
    try {
      const res = await fetch('/api/item-shops');
      if (!res.ok) return;
      const custom = (await res.json()) as Array<{
        key: string;
        name: string;
        label: string;
      }>;
      const updated: IShopView[] = [
        ...BUILTIN_SHOP_VIEWS,
        ...custom.map((d): IShopView => ({
          id: d.key,
          name: d.name,
          label: d.label,
          custom: true,
        })),
      ];
      setLocalShops(updated);
      if (ed.shop && !updated.some((s) => s.id === ed.shop)) {
        ed.setShop('');
      }
    } catch {
      // Best-effort: if refetch fails, stale list remains until modal closes.
    }
  };
  const [propValue, setPropValue] = useState('');
  const err = (key: string) => (ed.tried ? (ed.errors[key] ?? null) : null);
  const rel = (field: string) => ({
    curated: ed.isCurated(field),
    onRelease: () => void ed.release(field),
  });
  const colsBad = ed.tried && Object.keys(ed.colErrors).length > 0;
  const generalBad = ed.tried && (!!ed.errors.name || !!ed.errors.shop);

  const addProperty = () => {
    const name = propName.trim();
    if (!name) return;
    const value = propValue.trim();
    ed.setProperties([...ed.properties, value ? `${name}: ${value}` : name]);
    setPropName('');
    setPropValue('');
  };

  const shops = localShops;
  const shopLabel = ed.shop
    ? shopOf(ed.shop, shops).label
    : category
      ? shopOf(shopIdOf(category, shops), shops).label
      : null;
  const sections = [
    { id: 'item-cat-geral', label: 'Geral', bad: generalBad, count: null },
    { id: 'item-cat-ficha', label: 'Na ficha', bad: false, count: null },
    {
      id: 'item-cat-cols',
      label: 'Colunas',
      bad: colsBad,
      count: ed.defs.length,
    },
  ];
  const shopHint = !ed.isNew
    ? 'Trocar a loja leva a categoria e todos os itens dela para a nova seção.'
    : initialShop
      ? `Já veio escolhida: você abriu pelo atalho da régua em ${shopOf(initialShop, shops).name}. Dá para trocar.`
      : 'Escolha em qual loja da régua a categoria aparece.';

  return (
    <>
      <Modal
        isOpen
        onClose={onClose}
        variant="sheet"
        eyebrow={
          ed.isNew
            ? ed.name
              ? `Nova categoria${ed.shop ? ` · ${shopOf(ed.shop, shops).label}` : ''}`
              : ed.shop
                ? shopOf(ed.shop, shops).label
                : undefined
            : `Editar categoria · ${shopLabel}`
        }
        title={ed.name || (ed.isNew ? 'Nova categoria' : category?.name)}
      >
        <div className={shared.itemEd}>
          <div className={shared.itemEdNavCol}>
            <nav className={shared.itemEdNav} aria-label="Seções do construtor">
              {sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={shared.itemEdNavLink}
                  onClick={() => goTo(s.id)}
                >
                  <span>
                    {s.label}
                    {s.count !== null && (
                      <span className={handles.itemCatEdCount}>{s.count}</span>
                    )}
                  </span>
                  {s.bad && (
                    <span
                      className={shared.itemEdNavBad}
                      role="img"
                      aria-label="com erro"
                    />
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className={shared.itemEdMain}>
            {ed.tried && ed.errorCount > 0 && (
              <p className={handles.itemCatEdBanner} role="alert">
                <AlertIcon />
                <span>
                  Corrija {ed.errorCount}{' '}
                  {ed.errorCount === 1 ? 'problema' : 'problemas'} antes de
                  salvar. Os campos com erro estão marcados.
                </span>
              </p>
            )}

            <section className={shared.itemEdSec} id="item-cat-geral">
              <h3 className={shared.itemEdSecTitle}>Geral</h3>
              <p className={shared.itemEdHint}>
                Nome e textos aparecem no topo da categoria, no catálogo.
              </p>
              <div className={shared.itemEdGrid2}>
                <ItemField
                  label="Nome"
                  htmlFor="item-cat-name"
                  required
                  error={err('name')}
                  {...rel('name')}
                >
                  <input
                    id="item-cat-name"
                    value={ed.name}
                    autoFocus={ed.isNew}
                    placeholder="Ex.: Poções"
                    onChange={(e) => ed.setName(e.target.value)}
                  />
                </ItemField>
                <ItemField
                  label="Seção da loja"
                  htmlFor="item-cat-shop"
                  required={ed.isNew}
                  error={err('shop')}
                  hint={shopHint}
                >
                  <select
                    id="item-cat-shop"
                    value={
                      ed.shop || (category ? shopIdOf(category, shops) : '')
                    }
                    onChange={(e) => ed.setShop(e.target.value)}
                  >
                    {ed.isNew && !ed.shop && (
                      <option value="" disabled>
                        Escolha a loja…
                      </option>
                    )}
                    {shops
                      .filter(
                        (s) =>
                          s.id !== 'app' ||
                          (!ed.isNew &&
                            !!category &&
                            shopIdOf(category, shops) === 'app')
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    {!ed.isNew &&
                      category &&
                      !shops.some(
                        (s) => s.id === shopIdOf(category, shops)
                      ) && (
                        <option value={shopIdOf(category, shops)}>
                          {shopIdOf(category, shops)}
                        </option>
                      )}
                  </select>
                  <ItemButton small onClick={() => setManagingShops(true)}>
                    <PlusIcon />
                    Nova seção…
                  </ItemButton>
                </ItemField>
                <ItemField
                  className={shared.itemEdSpanAll}
                  label="Descrição"
                  htmlFor="item-cat-desc"
                  {...rel('description')}
                >
                  <textarea
                    id="item-cat-desc"
                    value={ed.description}
                    placeholder="Uma ou duas frases sobre o que a categoria vende."
                    onChange={(e) => ed.setDescription(e.target.value)}
                  />
                </ItemField>
                <ItemField
                  className={shared.itemEdSpanAll}
                  label="Banner"
                  hint="Retrato 392 × 588 (2:3). Também é o ícone dos itens que não têm um próprio."
                  {...rel('banner')}
                >
                  <ItemImageField
                    label="Banner da categoria (URL)"
                    aspect="portrait"
                    value={ed.banner}
                    onChange={ed.setBanner}
                  />
                </ItemField>
              </div>

              {!ed.isNew && (
                <>
                  <h4 className={handles.itemCatEdSub}>Propriedades</h4>
                  <p className={shared.itemEdHint}>
                    Aparecem como chips; as que têm regra no glossário mostram o
                    texto ao passar o mouse.
                  </p>
                  <ItemField label="" {...rel('properties')}>
                    <ul className={handles.itemCatEdProps}>
                      {ed.properties.length === 0 && (
                        <li>Nenhuma propriedade.</li>
                      )}
                      {ed.properties.map((property, i) => {
                        const { name, value } = splitProperty(property);
                        return (
                          <li
                            key={`${property}-${i}`}
                            className={handles.itemCatEdProp}
                          >
                            {name}
                            {value && <em>{value}</em>}
                            <ItemIconButton
                              label={`Remover ${name}`}
                              onClick={() =>
                                ed.setProperties(
                                  ed.properties.filter((_, n) => n !== i)
                                )
                              }
                            >
                              <CloseIcon />
                            </ItemIconButton>
                          </li>
                        );
                      })}
                    </ul>
                  </ItemField>
                  <div className={handles.itemCatEdAdd}>
                    <ItemField label="Propriedade" htmlFor="item-cat-prop">
                      <input
                        id="item-cat-prop"
                        list="item-cat-prop-list"
                        value={propName}
                        onChange={(e) => setPropName(e.target.value)}
                      />
                      <datalist id="item-cat-prop-list">
                        {GLOSSARY_NAMES.map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    </ItemField>
                    <ItemField label="Valor (opcional)" htmlFor="item-cat-pval">
                      <input
                        id="item-cat-pval"
                        value={propValue}
                        placeholder="45m a 182m"
                        onChange={(e) => setPropValue(e.target.value)}
                      />
                    </ItemField>
                    <ItemButton icon={<PlusIcon />} onClick={addProperty}>
                      Adicionar
                    </ItemButton>
                  </div>
                </>
              )}
            </section>

            <section className={shared.itemEdSec} id="item-cat-ficha">
              <h3 className={shared.itemEdSecTitle}>Na ficha</h3>
              <p className={shared.itemEdHint}>
                Como o item se comporta no inventário da ficha do jogador. As
                colunas personalizadas não aparecem na ficha, só no catálogo.
              </p>
              <div className={shared.itemEdGrid2}>
                <ItemField
                  label="Tipo de item"
                  htmlFor="item-cat-kind"
                  required={ed.isNew}
                  hint={
                    !ed.isNew
                      ? 'Definido na criação da categoria.'
                      : ed.equippable
                        ? 'Equipável: escolha os slots padrão abaixo.'
                        : 'Vai para o inventário; não ocupa slot.'
                  }
                  {...rel('kind')}
                >
                  <select
                    id="item-cat-kind"
                    value={ed.kind}
                    disabled={!ed.isNew}
                    onChange={(e) =>
                      ed.changeKind(e.target.value as typeof ed.kind)
                    }
                  >
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </ItemField>
              </div>
              {(ed.equippable || ed.slots.length > 0) && (
                <div className={handles.itemCatEdSlots}>
                  <p className={shared.itemEdHint}>
                    Slots padrão valem só para itens novos desta categoria; os
                    que já existem não mudam.
                  </p>
                  <ItemField label="" {...rel('defaultSlots')}>
                    <ItemSlotDoll
                      label="Slots padrão"
                      value={ed.slots}
                      onChange={ed.setSlots}
                      twoHanded={ed.twoHanded}
                      onTwoHandedChange={ed.setTwoHanded}
                    />
                  </ItemField>
                </div>
              )}
            </section>

            <section className={shared.itemEdSec} id="item-cat-cols">
              <h3 className={shared.itemEdSecTitle}>Colunas</h3>
              <p className={shared.itemEdHint}>
                Cada coluna vira um campo do item. Colunas com cadeado estão
                ligadas a um campo do sistema.
              </p>
              <ColumnList
                defs={ed.defs}
                errors={ed.colErrors}
                savedIds={ed.savedIds}
                withData={ed.withData}
                onChange={ed.setDefs}
                onAdd={ed.addColumn}
                onAddRole={ed.addRoleColumn}
                onRequestRemove={ed.requestRemove}
                onRequestType={ed.requestType}
              />
            </section>
          </div>
        </div>

        <div className={shared.itemEdFoot}>
          <div className={shared.itemEdFootGrow}>
            {!ed.isNew && (
              <ItemButton
                variant="ghost"
                className={handles.itemCatEdDelete}
                icon={<TrashIcon />}
                onClick={ed.requestDelete}
              >
                Excluir categoria
              </ItemButton>
            )}
            {ed.submitError ? (
              <span className={shared.itemEdFootError} role="alert">
                <AlertIcon />
                {ed.submitError}
                {ed.staleCategory && (
                  <button
                    type="button"
                    className={handles.itemCatEdReload}
                    onClick={() => {
                      void onReleased();
                      onClose();
                    }}
                  >
                    Recarregar
                  </button>
                )}
              </span>
            ) : (
              <span className={shared.itemEdFootNote} role="status">
                {ed.notice ??
                  (category
                    ? `${category.isApp ? 'Categoria do app' : `Fonte: ${category.topic}`} · ${ed.itemCount} ${ed.itemCount === 1 ? 'item' : 'itens'} nesta categoria`
                    : 'Categoria do app: a importação do fórum não a toca.')}
              </span>
            )}
          </div>
          <ItemButton onClick={onClose}>Cancelar</ItemButton>
          <ItemButton variant="primary" disabled={ed.saving} onClick={ed.save}>
            {ed.saving
              ? 'Salvando…'
              : ed.isNew
                ? 'Criar categoria'
                : 'Salvar categoria'}
          </ItemButton>
        </div>
      </Modal>
      {managingShops && (
        <ShopManager
          shops={shops}
          onChanged={() => void refreshLocalShops()}
          onCreated={(shop) => {
            setLocalShops((prev) =>
              prev.some((s) => s.id === shop.id) ? prev : [...prev, shop]
            );
            ed.setShop(shop.id);
            setManagingShops(false);
          }}
          onClose={() => setManagingShops(false)}
        />
      )}
      {ed.dialog && (
        <CategoryConfirm
          key={`${ed.dialog.kind}`}
          dialog={ed.dialog}
          busy={ed.dialogBusy}
          error={ed.dialogError}
          onCancel={ed.closeDialog}
          onConfirm={ed.confirmDialog}
          onHide={ed.hideInstead}
          onViewItems={() => {
            ed.closeDialog();
            onClose();
            if (category) onShowItems(category._id);
          }}
        />
      )}
    </>
  );
};

export default CategoryEditor;
