'use client';

import type { KeyboardEvent, ReactNode } from 'react';

import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import { useCreatureCard, type ICardEntity } from './useCreatureCard';
import ContextMenu, { type IContextMenuItem } from '../ContextMenu';
import {
  DotsVerticalIcon,
  ExternalLinkIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon,
} from '../Icons';

import CreatureCardHandles from './handles';
import '@/styles/components/creatureCard.scss';

interface IProps<T extends ICardEntity> {
  creature: T;
  onClick: (creature: T) => void;
  onEdit?: (creature: T) => void;
  onDelete?: (creature: T) => void;
  onEditInNewTab?: (creature: T) => void;
  /** Art, for an entity that keeps it somewhere else than `image`. */
  image?: string | null;
  /** The tag above the name; the rarity by default, `null` for none. */
  eyebrow?: ReactNode;
  /** Lines under the name. The card then grows instead of cutting them. */
  meta?: ReactNode;
  /** "Rascunho" seal over the art. */
  draft?: boolean;
  /** Stands in for the art when there is none, or it fails to load. */
  placeholder?: ReactNode;
  /** The name becomes a button, so the card opens from the keyboard. */
  nameButton?: boolean;
}

const EXTENSION_PROPS = [
  'image',
  'eyebrow',
  'meta',
  'draft',
  'placeholder',
  'nameButton',
] as const;

const CreatureCard = <T extends ICardEntity>(props: IProps<T>) => {
  const {
    creature,
    onClick,
    onEdit,
    onDelete,
    onEditInNewTab,
    image = creature.image,
    eyebrow = creature.rarity,
    meta,
    draft,
    placeholder,
    nameButton,
  } = props;
  // The bestiary card, which passes none of them, always draws its tag.
  const extended = EXTENSION_PROPS.some((key) => key in props);
  const showEyebrow =
    eyebrow !== null &&
    (!extended ||
      (eyebrow !== undefined && eyebrow !== false && eyebrow !== ''));
  const handles = useCssHandles(CreatureCardHandles);
  const {
    canEdit,
    hasImage,
    setImageError,
    menuOpen,
    menuRef,
    cardRef,
    contextMenuPos,
    setContextMenuPos,
    handleEditClick,
    handleDeleteClick,
    handleMenuToggle,
    handleContextMenu,
  } = useCreatureCard<T>({ image, onEdit, onDelete });

  // A card of the keyboard kind may have no form yet: no dead edit buttons.
  const canShowEdit = canEdit && (!nameButton || !!onEdit);
  // A DrawerController above cancels Enter and Space, and with them the click
  // of any button in here.
  const keepKeys = nameButton
    ? (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      }
    : undefined;

  const contextMenuItems: IContextMenuItem[] = [
    {
      label: 'Visualizar',
      icon: <EyeIcon />,
      onClick: () => {
        window.dispatchEvent(new CustomEvent('drawer:open', { bubbles: true }));
        onClick(creature);
      },
    },
    ...(!nameButton || onEdit
      ? [
          {
            label: 'Editar',
            icon: <PencilIcon />,
            onClick: () => onEdit?.(creature),
            disabled: !canEdit,
          },
        ]
      : []),
    ...(!nameButton || onEditInNewTab
      ? [
          {
            label: 'Editar em nova aba',
            icon: <ExternalLinkIcon />,
            onClick: () => onEditInNewTab?.(creature),
            disabled: !canEdit,
          },
        ]
      : []),
  ];

  return (
    <div
      ref={cardRef}
      className={`${handles.creatureCard}${meta !== undefined ? ` ${applyModifiers(handles.creatureCard, 'detailed')}` : ''}`}
      onClick={() => onClick(creature)}
      onContextMenu={canEdit ? handleContextMenu : undefined}
    >
      <div
        className={`${handles.creatureCardImage}${!hasImage ? ` ${applyModifiers(handles.creatureCardImage, 'placeholder')}` : ''}`}
      >
        {hasImage ? (
          <img
            src={image!}
            alt={creature.name}
            className={handles.creatureCardImg}
            onError={() => setImageError(true)}
          />
        ) : (
          placeholder
        )}
        {draft && <span className={handles.creatureCardSeal}>Rascunho</span>}
        <div className={handles.creatureCardImageOverlay} />
      </div>
      <div className={handles.creatureCardInfo}>
        {canEdit && (
          <div
            ref={menuRef}
            className={handles.creatureCardMenuButton}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={keepKeys}
          >
            <button
              className={handles.creatureCardMenuDots}
              onClick={handleMenuToggle}
              aria-label="Opções da criatura"
              aria-expanded={menuOpen}
            >
              <DotsVerticalIcon />
            </button>
            {menuOpen && (
              <div className={handles.creatureCardDropdown}>
                <button
                  className={`${handles.creatureCardDropdownItem} ${handles.creatureCardDropdownItemDelete}`}
                  onClick={(e) => handleDeleteClick(e, creature)}
                >
                  <TrashIcon />
                  Excluir
                </button>
              </div>
            )}
          </div>
        )}
        {showEyebrow && (
          <div className={handles.creatureCardRarity}>{eyebrow}</div>
        )}
        <h3 className={handles.creatureCardName}>
          {nameButton ? (
            // The click bubbles to the card, which opens it.
            <button
              type="button"
              className={handles.creatureCardOpen}
              onKeyDown={keepKeys}
            >
              {creature.name}
            </button>
          ) : (
            creature.name
          )}
        </h3>
        {meta !== undefined && (
          <div className={handles.creatureCardMeta}>{meta}</div>
        )}
        {canShowEdit && (
          <button
            onKeyDown={keepKeys}
            className={handles.creatureCardButton}
            onClick={(e) => handleEditClick(e, creature)}
          >
            <PencilIcon className={handles.creatureCardButtonIcon} />
            EDITAR
          </button>
        )}
      </div>

      {contextMenuPos && (
        <ContextMenu
          items={contextMenuItems}
          position={contextMenuPos}
          onClose={() => setContextMenuPos(null)}
        />
      )}
    </div>
  );
};

export default CreatureCard;
