'use client';

import type { ReactNode } from 'react';
import { stripBbcode } from '@/lib/bbcodeText';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  customColumnsOf,
  formatCell,
  isRoleHidden,
  ownExtra,
  statOf,
  type ICategoryView,
  type IItemView,
} from '@/lib/itemCatalog';
import type { ColumnRole } from '@/lib/itemColumns';
import { effectText } from '@/lib/itemFormat';
import { AlertIcon } from '../../../Icons';
import ItemIcon from '../../../ItemIcon';
import ItemTier from '../../../ItemTier';
import ItemCardsHandles from './handles';

interface IProps {
  category: ICategoryView;
  items: IItemView[];
  books: boolean;
  canEdit: boolean;
  selected: string | null;
  checked: string[];
  onToggleChecked: (slugs: string[], on: boolean) => void;
  onOpen: (slug: string) => void;
  /** Forum shop only: what goes under each card, and how the card then reads. */
  buyOf?: (item: IItemView) => { strip: ReactNode; state: '' | 'in' | 'lock' };
}

/** A linha de resumo do cartão: o que o item faz, em uma ou duas linhas. */
function summary(item: IItemView, category: ICategoryView): string {
  const hidden = (...roles: ColumnRole[]) => isRoleHidden(category, ...roles);
  if (item.kind === 'grimoire' && !hidden('contents')) {
    const spells = item.contents ?? [];
    const pending = spells.some((s) => s.circle === null);
    return `${spells.length} ${spells.length === 1 ? 'feitiço' : 'feitiços'}${
      pending ? ' · círculos ainda não definidos' : ''
    }`;
  }
  const description = hidden('description') ? null : item.description;
  if (item.kind === 'kit' && description) return stripBbcode(description);
  const parts: string[] = [];
  const stat = statOf(item);
  if (stat?.value && !hidden('damage', 'ac')) {
    parts.push(`${stat.label} ${stat.value}`);
  }
  if (item.effects.length && !hidden('effects')) {
    parts.push(item.effects.map(effectText).join(' · '));
  }
  if (!parts.length && description) parts.push(stripBbcode(description));
  if (!parts.length) {
    const cells = customColumnsOf(category)
      .map((col) => formatCell(col.def, ownExtra(item.extra, col.key)))
      .filter((v): v is string => v !== null);
    parts.push(...cells.slice(0, 3));
  }
  if (!parts.length && item.kind === 'service') {
    parts.push('Serviço: só catálogo, não vai para o inventário');
  }
  return parts.join(' · ');
}

/** Consumíveis, kits, serviços e livros em cartões. */
const Cards = ({
  category,
  items,
  books,
  canEdit,
  selected,
  checked,
  onToggleChecked,
  onOpen,
  buyOf,
}: IProps) => {
  const handles = useCssHandles(ItemCardsHandles);
  return (
    <ul
      className={`${handles.itemCards}${
        books ? ` ${applyModifiers(handles.itemCards, 'books')}` : ''
      }`}
    >
      {items.map((item) => {
        const flagged = canEdit && (item.warnings?.length ?? 0) > 0;
        const line = summary(item, category);
        const showTier = !isRoleHidden(category, 'tier');
        const showPrice = !isRoleHidden(category, 'price');
        const buy = buyOf?.(item);
        return (
          <li
            key={item.slug}
            className={[
              handles.itemCardItem,
              buy && applyModifiers(handles.itemCardItem, 'buy'),
              buy?.state && applyModifiers(handles.itemCardItem, buy.state),
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {canEdit && (
              <input
                type="checkbox"
                className={handles.itemCardCheck}
                aria-label={`Selecionar ${item.name}`}
                checked={checked.includes(item.slug)}
                onChange={(e) => onToggleChecked([item.slug], e.target.checked)}
              />
            )}
            <button
              type="button"
              className={`${handles.itemCard}${
                books ? ` ${applyModifiers(handles.itemCard, 'book')}` : ''
              }`}
              aria-current={selected === item.slug ? 'true' : undefined}
              onClick={() => onOpen(item.slug)}
            >
              <ItemIcon
                icon={item.icon}
                fallback={category.banner}
                size={books ? 'book' : 'md'}
              />
              <span className={handles.itemCardTop}>
                <span className={handles.itemCardName}>{item.name}</span>
                {showTier && item.tier && <ItemTier tier={item.tier} />}
              </span>
              {line && <span className={handles.itemCardLine}>{line}</span>}
              <span className={handles.itemCardFoot}>
                {showPrice && (
                  <span className={handles.itemCardGil}>
                    {item.price === null
                      ? '—'
                      : item.price.toLocaleString('pt-BR')}{' '}
                    <small>Gil</small>
                  </span>
                )}
                {item.packSize && (
                  <span className={handles.itemCardTag}>
                    ×{item.packSize} por compra
                  </span>
                )}
                {item.kind === 'service' && (
                  <span className={handles.itemCardTag}>Serviço</span>
                )}
                {item.tierRaw && (
                  <span className={handles.itemCardRank}>
                    rank {item.tierRaw}
                  </span>
                )}
                {flagged && (
                  <span
                    className={handles.itemCardFlag}
                    title={item.warnings?.map((w) => w.message).join('\n')}
                  >
                    <AlertIcon />
                    revisar
                  </span>
                )}
              </span>
            </button>
            {buy?.strip}
          </li>
        );
      })}
    </ul>
  );
};

export default Cards;
