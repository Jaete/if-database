'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { statOf, type ICategoryView, type IItemView } from '@/lib/itemCatalog';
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
  onOpen: (slug: string) => void;
}

/** A linha de resumo do cartão: o que o item faz, em uma ou duas linhas. */
function summary(item: IItemView): string {
  if (item.kind === 'grimoire') {
    const spells = item.contents ?? [];
    const pending = spells.some((s) => s.circle === null);
    return `${spells.length} ${spells.length === 1 ? 'feitiço' : 'feitiços'}${
      pending ? ' · círculos ainda não definidos' : ''
    }`;
  }
  if (item.kind === 'kit' && item.description) return item.description;
  const parts: string[] = [];
  const stat = statOf(item);
  if (stat?.value) parts.push(`${stat.label} ${stat.value}`);
  if (item.effects.length) parts.push(item.effects.map(effectText).join(' · '));
  if (!parts.length && item.description) parts.push(item.description);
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
  onOpen,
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
        const line = summary(item);
        return (
          <li key={item.slug}>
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
                {item.tier && <ItemTier tier={item.tier} />}
              </span>
              {line && <span className={handles.itemCardLine}>{line}</span>}
              <span className={handles.itemCardFoot}>
                <span className={handles.itemCardGil}>
                  {item.price === null
                    ? '—'
                    : item.price.toLocaleString('pt-BR')}{' '}
                  <small>Gil</small>
                </span>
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
          </li>
        );
      })}
    </ul>
  );
};

export default Cards;
