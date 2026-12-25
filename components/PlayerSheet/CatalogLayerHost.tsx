'use client';

import BuyLayer from './BuyLayer';
import CatalogLayer from './CatalogLayer';
import { isItemRequest } from './CatalogLayer/types';
import ItemLayer from './ItemLayer';
import MixReview from './MixReview';
import { useCatalogRequest } from './CatalogLayerContext';
import { useCreation } from './CreationContext';
import { useEditing } from './EditingContext';

interface IProps {
  /** Montada pela tela de criação, dentro do rascunho dela. */
  inCreation?: boolean;
  /** A purchase changed the sheet: tell the forum, as a save does. */
  onSaved?: () => void;
}

/**
 * Monta a camada de escolha dentro da moldura da ficha quando alguém a pede.
 * Só existe em edição: fora dela, nenhum botão chega a pedir. Com a tela de
 * criação aberta, só a instância dela monta (a da ficha ficaria por baixo,
 * lendo o rascunho errado).
 */
const CatalogLayerHost = ({ inCreation = false, onSaved }: IProps) => {
  const { request, close } = useCatalogRequest();
  const { editable } = useEditing();
  const { view } = useCreation();
  // Buying writes on its own: it does not depend on the staff's edit mode.
  if (request?.kind === 'buy') {
    return inCreation ? null : <BuyLayer onClose={close} onSaved={onSaved} />;
  }
  if (!request || !editable) return null;
  if (!inCreation && view === 'wizard') return null;
  if (isItemRequest(request)) {
    return <ItemLayer request={request} onClose={close} />;
  }
  if (!inCreation && request.kind === 'race' && request.focus === 'mixed') {
    return <MixReview request={request} onClose={close} />;
  }
  return <CatalogLayer request={request} onClose={close} />;
};

export default CatalogLayerHost;
