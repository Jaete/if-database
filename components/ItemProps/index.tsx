'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { glossaryFor, splitProperty } from '@/lib/itemCatalog';
import ItemPropsHandles from './handles';
import '@/styles/components/itemProps.scss';

interface IProps {
  properties: string[];
}

/**
 * Propriedades da categoria como chips. As que têm regra no glossário viram
 * botão: passar o mouse ou focar (Tab, toque) mostra o texto da regra.
 */
const ItemProps = ({ properties }: IProps) => {
  const handles = useCssHandles(ItemPropsHandles);
  const base = useId();
  if (!properties.length) return null;

  return (
    <ul className={handles.itemProps} aria-label="Propriedades">
      {properties.map((property, index) => {
        const { name, value } = splitProperty(property);
        const rule = glossaryFor(property);
        const tipId = `${base}-${index}`;
        const content = (
          <>
            {name}
            {value && <em className={handles.itemPropsValue}>{value}</em>}
          </>
        );
        return (
          <li key={`${property}-${index}`} className={handles.itemPropsItem}>
            {rule ? (
              <>
                <button
                  type="button"
                  className={handles.itemPropsChip}
                  aria-describedby={tipId}
                >
                  {content}
                </button>
                <span
                  id={tipId}
                  role="tooltip"
                  className={handles.itemPropsTip}
                >
                  <b className={handles.itemPropsTipName}>{name}</b>
                  {rule}
                </span>
              </>
            ) : (
              <span
                className={`${handles.itemPropsChip} ${applyModifiers(handles.itemPropsChip, 'plain')}`}
              >
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default ItemProps;
