'use client';

import { useAuth } from '@/app/context/AuthContext';
import { useEntityCardMenu } from '../useEntityCardMenu';

/** What a card needs of its entity: a creature, a summon species… */
export interface ICardEntity {
  slug: string;
  name: string;
  image?: string | null;
  rarity?: string;
}

interface IUseCreatureCardParams<T> {
  image?: string | null;
  onEdit?: (entity: T) => void;
  onDelete?: (entity: T) => void;
}

export const useCreatureCard = <T extends ICardEntity>({
  image,
  onEdit,
  onDelete,
}: IUseCreatureCardParams<T>) => {
  const { canEdit } = useAuth();
  const {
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
  } = useEntityCardMenu<T>({
    hasSource: !!image,
    onEdit,
    onDelete,
  });

  return {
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
  };
};
