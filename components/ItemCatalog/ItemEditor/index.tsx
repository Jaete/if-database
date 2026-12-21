'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  EQUIPPABLE_KINDS,
  categorySupport,
  kindsOfCategory,
  ownExtra,
  shopIdOf,
  shopOf,
  type ICatalog,
  type IItemView,
} from '@/lib/itemCatalog';
import { KINDS, KIND_LABELS, TIERS, tierBonus } from '@/lib/itemFormat';
import { AlertIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemField from '../../ItemField';
import ItemFxBuilder from '../../ItemFxBuilder';
import ItemImageField from '../../ItemImageField';
import ItemSlotDoll from '../../ItemSlotDoll';
import Modal from '../../Modal';
import ColumnField from './ColumnField';
import { useItemEditor } from './useItemEditor';
import ItemEditorHandles from './handles';
import '@/styles/components/itemEditor.scss';

interface IProps {
  // `null`: item novo.
  item: IItemView | null;
  catalog: ICatalog;
  defaultCategoryId: string | null;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
  onReleased: () => void | Promise<void>;
}

const CIRCLES = [
  'Truque',
  '1º',
  '2º',
  '3º',
  '4º',
  '5º',
  '6º',
  '7º',
  '8º',
  '9º',
];

const goTo = (id: string) => {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
};

/**
 * O editor do item: modal largo com índice de seções. Campo editado no app
 * mostra a marca e "Devolver ao fórum". Salvar manda só o que mudou.
 */
const ItemEditor = ({
  item,
  catalog,
  defaultCategoryId,
  onClose,
  onSaved,
  onReleased,
}: IProps) => {
  const handles = useCssHandles(ItemEditorHandles);
  const ed = useItemEditor({
    item,
    catalog,
    defaultCategoryId,
    onSaved,
    onClose,
    onReleased,
  });
  const { draft, patch, category, errors, tried, extraColumns } = ed;
  const err = (key: string) => (tried ? (errors[key] ?? null) : null);
  const rel = (field: string) => ({
    curated: ed.isCurated(field),
    onRelease: () => void ed.release(field),
  });

  // Categoria só de inventário: o tipo precisa caber nas colunas ligadas (o
  // tipo que o item já tem fica, para não sumir da lista).
  const kindOptions = KINDS.filter(
    (k) =>
      k === draft.kind || !category || kindsOfCategory(category).includes(k)
  );
  const service = draft.kind === 'service';
  const stackable = ['consumable', 'ammo', 'thrown'].includes(draft.kind);
  const isBook = draft.kind === 'grimoire' && !!item?.contents;
  const shop = shopOf(
    category ? shopIdOf(category, catalog.shops) : 't17',
    catalog.shops
  );
  // Categoria do app com colunas próprias: só aparece o que uma coluna ligada
  // a papel (ou o tipo de item) pede. As do fórum seguem como sempre.
  const own = !!category?.hasStoredColumnDefs;
  const has = (role: string) =>
    !own || !!category?.columnDefs.some((d) => d.role === role);
  const showTier = has('tier');
  const showPrice = has('price');
  const showAvail = has('availability');
  const showPack = stackable && !own;
  const showDesc = has('description');
  const showEquip =
    !service &&
    (!own ||
      (EQUIPPABLE_KINDS.includes(draft.kind) &&
        categorySupport(category?.columnDefs ?? []).equip));
  const showDamage = draft.kind === 'weapon' && has('damage');
  const showArmor =
    (draft.kind === 'armor' || draft.kind === 'shield') && has('ac');
  const showTarget = draft.kind === 'consumable' && has('target');
  const showFx = has('effects');
  const showIdentityRow = showTier || showPrice || showAvail || showPack;

  const sections: { id: string; label: string; keys: string[] }[] = [
    {
      id: 'item-ed-id',
      label: 'Identidade',
      keys: ['name', 'price', 'availability', 'packSize'],
    },
    { id: 'item-ed-icon', label: 'Ícone', keys: [] },
    ...(showEquip
      ? [{ id: 'item-ed-slots', label: 'Equipar', keys: [] as string[] }]
      : []),
    {
      id: 'item-ed-fields',
      label: `Campos de ${category?.name ?? 'categoria'}`,
      keys: [
        'damageRaw',
        'armorRaw',
        ...Object.keys(errors).filter((k) => k.startsWith('x:')),
      ],
    },
    ...(showFx
      ? [
          {
            id: 'item-ed-fx',
            label: 'Efeitos',
            keys: Object.keys(errors).filter((k) => k.startsWith('fx')),
          },
        ]
      : []),
    ...(isBook ? [{ id: 'item-ed-spells', label: 'Feitiços', keys: [] }] : []),
  ];

  const circles = draft.circles.filter((c) => c !== '').length;

  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="sheet"
      eyebrow={`${item ? 'Editar item' : 'Novo item'} · ${shop.name} › ${category?.name ?? ''}`}
      title={draft.name || 'Item sem nome'}
    >
      <div className={handles.itemEd}>
        <div className={handles.itemEdNavCol}>
          <nav className={handles.itemEdNav} aria-label="Seções do editor">
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                className={handles.itemEdNavLink}
                onClick={() => goTo(s.id)}
              >
                {s.label}
                {tried && s.keys.some((k) => errors[k]) && (
                  <span
                    className={handles.itemEdNavBad}
                    role="img"
                    aria-label="com erro"
                  />
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className={handles.itemEdMain}>
          <section className={handles.itemEdSec} id="item-ed-id">
            <h3 className={handles.itemEdSecTitle}>Identidade</h3>
            <p className={handles.itemEdHint}>
              {item && !item.isApp
                ? 'Campos que você mudar aqui ficam protegidos: a próxima importação do fórum não sobrescreve.'
                : 'Item da staff: a importação do fórum não o toca.'}
            </p>
            <div className={handles.itemEdGrid2}>
              <ItemField
                className={handles.itemEdSpan2}
                label="Nome"
                htmlFor="item-ed-name"
                required
                error={err('name')}
                {...rel('name')}
              >
                <input
                  id="item-ed-name"
                  value={draft.name}
                  autoFocus={!item}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </ItemField>
              <ItemField
                label="Categoria"
                htmlFor="item-ed-cat"
                {...rel('categoryId')}
              >
                <select
                  id="item-ed-cat"
                  value={draft.categoryId}
                  onChange={(e) => ed.changeCategory(e.target.value)}
                >
                  {catalog.shops.map((s) => {
                    const list = catalog.categories.filter(
                      (c) => shopIdOf(c, catalog.shops) === s.id
                    );
                    return list.length ? (
                      <optgroup key={s.id} label={s.name}>
                        {list.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.name}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </ItemField>
              <ItemField
                label="Tipo"
                htmlFor="item-ed-kind"
                hint={
                  service
                    ? 'Serviço: só catálogo, sem slot nem inventário.'
                    : undefined
                }
                {...rel('kind')}
              >
                <select
                  id="item-ed-kind"
                  value={draft.kind}
                  onChange={(e) =>
                    patch({ kind: e.target.value as typeof draft.kind })
                  }
                >
                  {kindOptions.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </ItemField>
            </div>
            {showIdentityRow && (
              <div className={`${handles.itemEdGrid4} ${handles.itemEdForum}`}>
                {showTier && (
                  <ItemField
                    label="Tier"
                    htmlFor="item-ed-tier"
                    hint={
                      item?.tierRaw && draft.tier
                        ? `No fórum: rank ${item.tierRaw}. Tier ${draft.tier} = +${tierBonus(draft.tier)}.`
                        : undefined
                    }
                    {...rel('tier')}
                  >
                    <select
                      id="item-ed-tier"
                      value={draft.tier}
                      onChange={(e) => patch({ tier: e.target.value })}
                    >
                      <option value="">Sem tier</option>
                      {TIERS.map((t) => (
                        <option key={t} value={t}>
                          {t} · bônus +{tierBonus(t)}
                        </option>
                      ))}
                    </select>
                  </ItemField>
                )}
                {showPrice && (
                  <ItemField
                    label="Custo (Gil)"
                    htmlFor="item-ed-price"
                    required={!item || item.price !== null}
                    error={err('price')}
                    {...rel('price')}
                  >
                    <input
                      id="item-ed-price"
                      inputMode="numeric"
                      value={draft.price}
                      onChange={(e) => patch({ price: e.target.value })}
                    />
                  </ItemField>
                )}
                {showAvail && (
                  <ItemField
                    label="Disponibilidade (%)"
                    htmlFor="item-ed-avail"
                    hint="Raridade no mundo; é só informativa."
                    error={err('availability')}
                    {...rel('availability')}
                  >
                    <input
                      id="item-ed-avail"
                      inputMode="numeric"
                      value={draft.availability}
                      onChange={(e) => patch({ availability: e.target.value })}
                    />
                  </ItemField>
                )}
                {showPack ? (
                  <ItemField
                    label="Unidades por compra"
                    htmlFor="item-ed-pack"
                    hint="Quantas unidades vêm numa compra. Não há limite de pilha."
                    error={err('packSize')}
                    {...rel('packSize')}
                  >
                    <input
                      id="item-ed-pack"
                      inputMode="numeric"
                      value={draft.packSize}
                      onChange={(e) => patch({ packSize: e.target.value })}
                    />
                  </ItemField>
                ) : (
                  <div />
                )}
              </div>
            )}
            {showDesc && (
              <ItemField
                className={handles.itemEdSpanAll}
                label="Descrição (opcional)"
                htmlFor="item-ed-desc"
                {...rel('description')}
              >
                <textarea
                  id="item-ed-desc"
                  value={draft.description}
                  placeholder="Texto próprio do item. Sem texto, vale a descrição da categoria."
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </ItemField>
            )}
          </section>

          <section className={handles.itemEdSec} id="item-ed-icon">
            <h3 className={handles.itemEdSecTitle}>Ícone</h3>
            <p className={handles.itemEdHint}>
              Quadrado, a partir de 128px. Sem ícone, o item usa a arte da
              categoria.
            </p>
            <ItemImageField
              label="Ícone do item (URL)"
              value={draft.icon}
              onChange={(icon) => patch({ icon })}
              fallback={category?.banner ?? null}
              hint="Envie um arquivo ou cole um link. PNG, JPG ou WebP."
            />
          </section>

          {showEquip && (
            <section className={handles.itemEdSec} id="item-ed-slots">
              <h3 className={handles.itemEdSecTitle}>Equipar</h3>
              <p className={handles.itemEdHint}>
                Onde o item pode ser equipado na ficha. A categoria sugere; o
                item pode mudar.
              </p>
              <ItemField label="" {...rel('slots')}>
                <ItemSlotDoll
                  label="Slots permitidos"
                  value={draft.slots}
                  onChange={(slots) => patch({ slots })}
                  twoHanded={draft.twoHanded}
                  onTwoHandedChange={(twoHanded) => patch({ twoHanded })}
                />
              </ItemField>
            </section>
          )}

          <section className={handles.itemEdSec} id="item-ed-fields">
            <h3 className={handles.itemEdSecTitle}>
              Campos de {category?.name ?? 'categoria'}
            </h3>
            <p className={handles.itemEdHint}>
              Colunas definidas na categoria. Para criar ou renomear uma coluna,
              edite a categoria.
            </p>
            <div className={handles.itemEdGrid2}>
              {showDamage && (
                <ItemField
                  label="Dano"
                  htmlFor="item-ed-damage"
                  hint="Dados e atributo, ex.: d12 + DES + 6. * vale o maior atributo da categoria."
                  error={err('damageRaw')}
                  {...rel('weapon')}
                >
                  <input
                    id="item-ed-damage"
                    value={draft.damageRaw}
                    placeholder="d12 + DES + 6"
                    onChange={(e) => patch({ damageRaw: e.target.value })}
                  />
                </ItemField>
              )}
              {showArmor && (
                <ItemField
                  label="CA"
                  htmlFor="item-ed-armor"
                  hint='Número, "+2" ou 12 + DES (máx. 2).'
                  error={err('armorRaw')}
                  {...rel('armor')}
                >
                  <input
                    id="item-ed-armor"
                    value={draft.armorRaw}
                    placeholder="16 + 3"
                    onChange={(e) => patch({ armorRaw: e.target.value })}
                  />
                </ItemField>
              )}
              {showTarget && (
                <ItemField
                  label="Alvo"
                  htmlFor="item-ed-target"
                  {...rel('target')}
                >
                  <input
                    id="item-ed-target"
                    value={draft.target}
                    placeholder="Único"
                    onChange={(e) => patch({ target: e.target.value })}
                  />
                </ItemField>
              )}
              {extraColumns.map((column) => (
                <ColumnField
                  key={column.key}
                  def={column.def}
                  value={String(ownExtra(draft.extra, column.key) ?? '')}
                  error={err(`x:${column.key}`)}
                  curated={ed.isCurated(`extra.${column.key}`)}
                  onRelease={() => void ed.release(`extra.${column.key}`)}
                  onChange={(next) =>
                    patch({ extra: { ...draft.extra, [column.key]: next } })
                  }
                />
              ))}
            </div>
            {!showDamage &&
              !showArmor &&
              !showTarget &&
              !extraColumns.length && (
                <p className={handles.itemEdEmpty}>
                  Esta categoria não tem campos próprios.
                </p>
              )}
          </section>

          {showFx && (
            <section className={handles.itemEdSec} id="item-ed-fx">
              <h3 className={handles.itemEdSecTitle}>Efeitos</h3>
              <p className={handles.itemEdHint}>
                Cada linha é um efeito que a ficha entende. Combine quantos
                precisar; a ordem é a de leitura no detalhe. Editar qualquer
                linha protege a lista inteira contra a importação.
              </p>
              <ItemField label="" {...rel('effects')}>
                <ItemFxBuilder
                  effects={draft.effects}
                  onChange={(effects) => patch({ effects })}
                  catalog={catalog.effects}
                  showErrors={tried}
                />
              </ItemField>
            </section>
          )}

          {isBook && item?.contents && (
            <section className={handles.itemEdSec} id="item-ed-spells">
              <h3 className={handles.itemEdSecTitle}>Feitiços</h3>
              <p className={handles.itemEdHint}>
                O custo de mana vem do fórum e não muda aqui. Preencha o círculo
                de cada feitiço quando a conversão for decidida; vazio fica “a
                definir”.
              </p>
              <ItemField label="" {...rel('contents')}>
                <table className={handles.itemEdSpells}>
                  <thead>
                    <tr>
                      <th scope="col">Feitiço</th>
                      <th scope="col">Mana (fórum)</th>
                      <th scope="col">Círculo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.contents.map((spell, i) => (
                      <tr key={spell.name}>
                        <td>
                          <b>{spell.name}</b>
                          <span className={handles.itemEdSpellDesc}>
                            {spell.description}
                          </span>
                        </td>
                        <td>{spell.manaCost ?? '—'}</td>
                        <td>
                          <select
                            aria-label={`Círculo de ${spell.name}`}
                            value={draft.circles[i] ?? ''}
                            onChange={(e) =>
                              patch({
                                circles: draft.circles.map((c, n) =>
                                  n === i ? e.target.value : c
                                ),
                              })
                            }
                          >
                            <option value="">—</option>
                            {CIRCLES.map((label, n) => (
                              <option key={label} value={n}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ItemField>
              <p className={handles.itemEdSpellCount}>
                {circles} de {item.contents.length} com círculo.
              </p>
            </section>
          )}
        </div>
      </div>

      <div className={handles.itemEdFoot}>
        <div className={handles.itemEdFootGrow}>
          {ed.submitError ? (
            <span className={handles.itemEdFootError} role="alert">
              <AlertIcon />
              {ed.submitError}
            </span>
          ) : tried && ed.errorCount ? (
            <span className={handles.itemEdFootError} role="alert">
              <AlertIcon />
              {ed.errorCount}{' '}
              {ed.errorCount === 1 ? 'campo precisa' : 'campos precisam'} de
              atenção
            </span>
          ) : (
            <span className={handles.itemEdFootNote} role="status">
              {ed.notice ??
                (ed.curated.length
                  ? `${ed.curated.length} ${ed.curated.length === 1 ? 'campo protegido' : 'campos protegidos'} contra reimportação`
                  : 'Nenhum campo editado no app ainda')}
            </span>
          )}
        </div>
        <ItemButton onClick={onClose}>Cancelar</ItemButton>
        <ItemButton
          variant="primary"
          disabled={ed.saving}
          onClick={() => void ed.save()}
        >
          {ed.saving ? 'Salvando…' : item ? 'Salvar item' : 'Criar item'}
        </ItemButton>
      </div>
    </Modal>
  );
};

export default ItemEditor;
