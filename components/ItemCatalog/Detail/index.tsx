'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  SHOPS,
  customColumnsOf,
  formatCell,
  ownExtra,
  roleCellShown,
  shopIdOf,
  shopOf,
  statOf,
  type ICategoryView,
  type IEffectView,
  type IItemView,
  type IShop,
} from '@/lib/itemCatalog';
import {
  ABILITY_LABELS,
  EFFECT_TYPE_LABELS,
  KIND_LABELS,
  SCOPE_LABELS,
  SLOT_LABELS,
  effectText,
  formDamageText,
  tierBonus,
  validModes,
} from '@/lib/itemFormat';
import { CloseIcon, PencilIcon, TrashIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemClamp from '../../ItemClamp';
import ItemIcon from '../../ItemIcon';
import ItemProps from '../../ItemProps';
import ItemTier from '../../ItemTier';
import CellValue from '../CellValue';
import ItemDetailHandles from './handles';
import '@/styles/components/itemDetail.scss';

interface IProps {
  item: IItemView;
  category: ICategoryView | null;
  effectByKey: Map<string, IEffectView>;
  /** Full shop list to resolve custom section labels. Defaults to built-ins. */
  shops?: readonly IShop[];
  canEdit: boolean;
  // Uma janela está aberta por cima: o Escape é dela.
  suspended: boolean;
  onClose: () => void;
  onEdit: (slug: string) => void;
  onDelete: (slug: string) => void;
  // `modal`: janela centrada (embed do fórum); o padrão é a gaveta à direita.
  variant?: 'drawer' | 'modal' | 'page';
}

const gil = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('pt-BR');

const circleText = (circle: number | null) =>
  circle === null ? null : circle === 0 ? 'Truque' : `${circle}º`;

/**
 * O item numa gaveta à direita: a lista continua visível atrás, para comparar
 * itens vizinhos. Identidade, números, o que o item faz e os detalhes, nessa
 * ordem. No celular ocupa a tela toda.
 */
const Detail = ({
  item,
  category,
  effectByKey,
  shops = SHOPS,
  canEdit,
  suspended,
  onClose,
  onEdit,
  onDelete,
  variant = 'drawer',
}: IProps) => {
  const handles = useCssHandles(ItemDetailHandles);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (suspended) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [suspended, onClose]);

  const shop = shopOf(category ? shopIdOf(category, shops) : item.shop, shops);
  const stat = statOf(item);
  const typed = item.effects.filter((e) => e.type !== 'ref');
  const named = item.effects.filter((e) => e.type === 'ref');
  const curated = (field: string) =>
    canEdit && item.curatedFields?.includes(field);
  const tag = (field: string) =>
    curated(field) ? (
      <span className={handles.itemCuredTag}>editado no app</span>
    ) : null;
  const warnings = canEdit ? (item.warnings ?? []) : [];
  const bonus = tierBonus(item.tier);
  const extras = category ? customColumnsOf(category) : [];
  const weapon = item.weapon;
  const weaponModes = validModes(weapon?.modes);
  const weaponModesNote = weaponModes
    ? weapon?.modesKind === 'sequence'
      ? 'Especial · ida e volta, um acerto para cada'
      : item.properties.some((p) => /^h[ií]brida/i.test(p))
        ? 'Híbrida · lâmina ou tiro, sem somar'
        : 'Especial · ricocheteia: alvo 1, alvo 2 e volta à mão'
    : null;

  const details: [string, ReactNode][] = [];
  for (const column of extras) {
    // As tags de Propriedades mais abaixo já mostram o valor da coluna.
    if (column.def.role === 'properties' && item.properties.length) continue;
    const value = formatCell(column.def, ownExtra(item.extra, column.key));
    if (value !== null) {
      details.push([
        column.label,
        <CellValue
          key={column.key}
          def={column.def}
          value={ownExtra(item.extra, column.key)}
        />,
      ]);
    }
  }
  // A coluna com papel de alcance já mostra o valor acima (quando tem valor).
  if (weapon?.range && !roleCellShown(extras, item.extra, 'range')) {
    details.push(['Alcance', weapon.range]);
  }
  if (weapon?.extraRange && !extras.some((c) => c.key === 'alcanceExtra')) {
    details.push(['Alcance extra', weapon.extraRange]);
  }
  if (weapon?.shots && !extras.some((c) => c.key === 'tiros')) {
    details.push(['Tiros', weapon.shots]);
  }
  if (weapon?.reload) details.push(['Recarga', weapon.reload]);
  if (item.target) details.push(['Alvo', item.target]);
  if (item.slots.length) {
    details.push([
      'Slots',
      item.slots.map((s) => SLOT_LABELS[s]).join(', ') +
        (item.twoHanded ? ' · ocupa as duas mãos' : ''),
    ]);
  }
  if (item.packSize && !roleCellShown(extras, item.extra, 'packSize')) {
    details.push(['Por compra', `${item.packSize} unidades`]);
  }
  details.push(['Tipo', KIND_LABELS[item.kind]]);

  // Categoria com colunas próprias: sem coluna de preço, sem custo.
  const noPrice =
    !!category?.hasStoredColumnDefs &&
    !category.columnDefs.some((d) => d.role === 'price');
  const statCells = [
    !noPrice && (
      <div key="price" className={handles.itemStat}>
        <span>Custo{tag('price')}</span>
        <b>
          {gil(item.price)} <small>Gil</small>
        </b>
      </div>
    ),
    item.availability !== null && (
      <div key="avail" className={handles.itemStat}>
        <span>Dispon.</span>
        <b>{item.availability}%</b>
      </div>
    ),
    item.tier && (
      <div key="tier" className={handles.itemStat}>
        <span>Tier{tag('tier')}</span>
        <b>
          {item.tier}{' '}
          <small>
            {item.tierRaw ? `rank ${item.tierRaw} · ` : ''}+{bonus}
          </small>
        </b>
      </div>
    ),
  ].filter(Boolean);

  return (
    <>
      {variant !== 'page' && (
        <div
          className={handles.itemScrim}
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={
          variant === 'drawer'
            ? handles.itemDrawer
            : `${handles.itemDrawer} ${applyModifiers(handles.itemDrawer, variant)}`
        }
        data-inner-open={variant === 'modal' ? '' : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-detail-name"
      >
        <div className={handles.itemDrawerBar}>
          <span className={handles.itemDrawerCrumb}>
            {shop.name} › {category?.name ?? item.categoryName}
          </span>
          <button
            ref={closeRef}
            type="button"
            className={handles.itemDrawerClose}
            aria-label="Fechar"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className={handles.itemDrawerBody}>
          <div className={handles.itemHero}>
            <ItemIcon
              icon={item.icon}
              fallback={category?.banner ?? null}
              size="lg"
            />
            <div>
              <h2 className={handles.itemHeroName} id="item-detail-name">
                {item.name}
              </h2>
              <div className={handles.itemHeroSub}>
                <ItemTier tier={item.tier} rank={item.tierRaw} showRank />
                <span className={handles.itemKindTag}>
                  {KIND_LABELS[item.kind]}
                </span>
                {item.packSize && (
                  <span className={handles.itemKindTag}>×{item.packSize}</span>
                )}
              </div>
              {!item.icon && (
                <p className={handles.itemHeroNote}>
                  Sem ícone próprio: mostrando a arte da categoria.
                </p>
              )}
            </div>
          </div>

          {warnings.length > 0 && (
            <div
              className={`${handles.itemNote} ${applyModifiers(handles.itemNote, 'warn')}`}
            >
              <b>Revisar:</b>
              <ul className={handles.itemList}>
                {warnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          {statCells.length > 0 && (
            <div
              className={handles.itemStats}
              style={{
                gridTemplateColumns: `repeat(${statCells.length}, minmax(0, 1fr))`,
              }}
            >
              {statCells}
            </div>
          )}
          {item.availability !== null && (
            <p className={handles.itemStatHint}>
              Dispon. é a raridade do item no mundo; é só informativa.
            </p>
          )}

          {stat?.value && (
            <div className={handles.itemBig}>
              <span>
                {stat.label}
                {tag(item.weapon ? 'weapon' : 'armor')}
              </span>
              <div className={handles.itemBigValue}>{stat.value}</div>
              {weaponModes &&
                weaponModes.map((m) => (
                  <div key={m.key} className={handles.itemBigHint}>
                    {m.label}: {formDamageText(m.damage)}
                    {m.range ? ` (alcance: ${m.range})` : ''}
                  </div>
                ))}
              {weaponModesNote && (
                <div className={handles.itemBigHint}>{weaponModesNote}</div>
              )}
              {item.weapon?.damage.abilityMode === 'highest' && (
                <div className={handles.itemBigHint}>
                  * = o maior entre{' '}
                  {item.weapon.damage.abilities
                    .map((a) => ABILITY_LABELS[a])
                    .join(' e ')}{' '}
                  (regra da categoria)
                </div>
              )}
              {item.tier &&
                item.kind !== 'consumable' &&
                item.kind !== 'ammo' &&
                item.kind !== 'thrown' && (
                  <div className={handles.itemBigHint}>
                    Inclui o bônus do tier {item.tier}: +{bonus}. O refino (+1 a
                    +9) soma por cópia, na ficha.
                  </div>
                )}
            </div>
          )}

          {item.properties.length > 0 && (
            <div className={handles.itemSection}>
              <h3 className={handles.itemSectionTitle}>Propriedades</h3>
              <ItemProps properties={item.properties} />
            </div>
          )}

          {typed.length > 0 && (
            <div className={handles.itemSection}>
              <h3 className={handles.itemSectionTitle}>
                Efeitos{tag('effects')}
              </h3>
              <div className={handles.itemFxLines}>
                {typed.map((effect, i) => (
                  <div key={i} className={handles.itemFxLine}>
                    <span>{EFFECT_TYPE_LABELS[effect.type]}</span>
                    <span>{effectText(effect)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {named.map((effect, i) => {
            if (effect.type !== 'ref') return null;
            const def = effectByKey.get(effect.effectId ?? '');
            return (
              <div
                key={`${effect.effectId}-${i}`}
                className={handles.itemSection}
              >
                <h3 className={handles.itemSectionTitle}>
                  {typed.length ? 'Efeito nomeado' : 'Efeito'}
                  {i === 0 && typed.length === 0 && tag('effects')}
                </h3>
                <div className={handles.itemNamed}>
                  <span className={handles.itemNamedScope}>
                    {SCOPE_LABELS[
                      (def?.scope ?? effect.scope) as keyof typeof SCOPE_LABELS
                    ] ?? effect.scope}
                  </span>
                  <h4>{def?.name ?? effect.name}</h4>
                  {def?.description && (
                    <ItemClamp
                      className={handles.itemNamedText}
                      text={def.description}
                      lines={4}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {item.description && (
            <div className={handles.itemSection}>
              <h3 className={handles.itemSectionTitle}>
                {item.kind === 'kit' ? 'Conteúdo' : 'Descrição'}
                {tag('description')}
              </h3>
              <ItemClamp
                className={handles.itemNamedText}
                text={item.description}
                lines={6}
              />
            </div>
          )}

          {item.kind === 'grimoire' && item.contents && (
            <div className={handles.itemSection}>
              <h3 className={handles.itemSectionTitle}>Feitiços</h3>
              <table className={handles.itemSpells}>
                <thead>
                  <tr>
                    <th scope="col">Feitiço</th>
                    <th scope="col">Mana</th>
                    <th scope="col">Círculo</th>
                  </tr>
                </thead>
                <tbody>
                  {item.contents.map((spell) => (
                    <tr key={spell.name}>
                      <td>
                        <b>{spell.name}</b>
                        <span className={handles.itemSpellDesc}>
                          {spell.description}
                        </span>
                      </td>
                      <td>{spell.manaCost ?? '—'}</td>
                      <td>
                        {circleText(spell.circle) ?? (
                          <span className={handles.itemPending}>a definir</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={handles.itemStatHint}>
                O custo de mana é o do fórum. A conversão para círculo de magia
                será feita pela staff.
              </p>
            </div>
          )}

          {item.kind === 'service' && (
            <div className={handles.itemNote}>
              Serviço: aparece só no catálogo, não vai para o inventário da
              ficha.
            </div>
          )}

          {item.notes.length > 0 && (
            <div className={handles.itemSection}>
              <h3 className={handles.itemSectionTitle}>Notas</h3>
              <ul className={handles.itemList}>
                {item.notes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          <div className={handles.itemSection}>
            <h3 className={handles.itemSectionTitle}>Detalhes</h3>
            <dl className={handles.itemDl}>
              {details.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {canEdit && (
            <p className={handles.itemSourceNote}>
              {item.isApp
                ? 'Item criado pela staff: a importação do fórum não o toca.'
                : `Fonte: tópico ${item.sourceTopic ?? item.shop} do fórum`}
              {(item.curatedFields?.length ?? 0) > 0 &&
                ` · ${item.curatedFields?.length} ${
                  item.curatedFields?.length === 1
                    ? 'campo editado'
                    : 'campos editados'
                } no app, protegido${item.curatedFields?.length === 1 ? '' : 's'} na reimportação`}
              .
            </p>
          )}
        </div>

        {canEdit && (
          <div className={handles.itemDrawerFoot}>
            <ItemButton
              variant="ghost"
              icon={<TrashIcon />}
              onClick={() => onDelete(item.slug)}
            >
              Excluir
            </ItemButton>
            <ItemButton
              variant="primary"
              icon={<PencilIcon />}
              onClick={() => onEdit(item.slug)}
            >
              Editar item
            </ItemButton>
          </div>
        )}
      </aside>
    </>
  );
};

export default Detail;
