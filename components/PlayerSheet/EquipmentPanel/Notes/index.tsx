'use client';

import { useEffect, useId, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { ICatalog } from '@/lib/itemCatalog';
import { plural } from '@/lib/plural';
import {
  addToInventory,
  backpackWithout,
  matchBackpack,
  snapshotFromCatalog,
  type IInventoryLine,
} from '@/lib/sheetItems';
import { splitBackpack } from '../../sheetData';
import { loadItemCatalog } from '../../catalogs';
import EditableText from '../../EditableText';
import { useEditing } from '../../EditingContext';
import ItemTier from '../../../ItemTier';
import Block from '../../Block';
import NotesHandles from './handles';

interface IProps {
  text: string;
  inventory: IInventoryLine[];
  onConvert: (inventory: IInventoryLine[], notes: string) => void;
}

/**
 * As Anotações: o texto antigo da mochila. Não entra no inventário nem nas
 * contas. Para a staff, as linhas que batem com o catálogo podem virar
 * inventário: a conversão é assistida (a staff marca o que vale), nunca
 * automática, e o que não bate fica aqui.
 */
const Notes = ({ text, inventory, onConvert }: IProps) => {
  const handles = useCssHandles(NotesHandles);
  const { editable } = useEditing();
  const headingId = useId();
  const parts = splitBackpack(text);
  const hasText = text.trim().length > 0;

  const [catalog, setCatalog] = useState<ICatalog | null>(null);
  useEffect(() => {
    if (!editable || !hasText) return;
    let active = true;
    loadItemCatalog()
      .then((loaded) => active && setCatalog(loaded))
      .catch(() => {
        // Sem catálogo não há o que sugerir; as Anotações seguem editáveis.
      });
    return () => {
      active = false;
    };
  }, [editable, hasText]);

  // Marcadas por padrão; a staff desmarca o que não quer levar.
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const matches = editable && catalog ? matchBackpack(text, catalog.items) : [];
  const chosen = matches.filter((m) => !unchecked.has(m.line));

  const convert = () => {
    if (!catalog) return;
    let lines = inventory;
    for (const match of chosen) {
      lines = addToInventory(lines, {
        itemId: match.item._id,
        snapshot: snapshotFromCatalog(catalog, match.item),
        qty: match.qty,
      });
    }
    onConvert(
      lines,
      backpackWithout(
        text,
        chosen.map((m) => m.line)
      )
    );
  };

  const toggle = (line: string) =>
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });

  return (
    <Block title="Anotações">
      <div className={handles.sheetNotes}>
        <p className={handles.sheetNotesHint}>
          O texto livre da mochila antiga. Não entra no inventário nem nas
          contas.
        </p>

        {matches.length > 0 && (
          <div
            className={handles.sheetConvert}
            role="region"
            aria-labelledby={headingId}
          >
            <h4 id={headingId}>A mochila desta ficha era texto</h4>
            <p>
              {plural(matches.length, 'linha bate', 'linhas batem')} com itens
              do catálogo. Marque o que vira inventário; o resto continua nas
              anotações.
            </p>
            <ul className={handles.sheetConvertList}>
              {matches.map((m) => (
                <li key={m.line}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!unchecked.has(m.line)}
                      onChange={() => toggle(m.line)}
                    />
                    <span>
                      <span className={handles.sheetConvertFrom}>{m.line}</span>
                      <span aria-hidden="true"> → </span>
                      <span className={handles.sheetConvertTo}>
                        {m.item.name} ×{m.qty}
                      </span>
                    </span>
                    <ItemTier tier={m.item.tier} />
                  </label>
                </li>
              ))}
            </ul>
            <div className={handles.sheetConvertActs}>
              <button type="button" onClick={convert} disabled={!chosen.length}>
                Levar {chosen.length} para o inventário
              </button>
            </div>
          </div>
        )}

        {/* O texto é um só, separado por ";" ou quebra de linha: edita como
          textarea, e não como lista. */}
        <EditableText
          path="equipment.backpack"
          label="Anotações"
          as="multiline"
          placeholder="Sem anotações"
        >
          {parts.length > 0 ? (
            <ul className={handles.sheetPack}>
              {parts.map((entry, i) => (
                <li key={`${entry}:${i}`} className={handles.sheetPackItem}>
                  {entry}
                </li>
              ))}
            </ul>
          ) : (
            <p className={handles.sheetNotesEmpty}>Sem anotações.</p>
          )}
        </EditableText>
      </div>
    </Block>
  );
};

export default Notes;
