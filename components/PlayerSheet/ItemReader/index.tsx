'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { KIND_LABELS, SLOT_LABELS, effectText } from '@/lib/itemFormat';
import { splitProperty } from '@/lib/itemCatalog';
import {
  armorOf,
  bonusOf,
  copyTitle,
  damageOf,
  type IItemSnapshot,
} from '@/lib/sheetItems';
import ItemIcon from '../../ItemIcon';
import ItemProps from '../../ItemProps';
import ItemTier from '../../ItemTier';
import CopyMarks from '../CopyMarks';
import ItemReaderHandles from './handles';

interface IProps {
  /** Id do `<h3>`, que nomeia a região. */
  headingId: string;
  kicker: string;
  snapshot: IItemSnapshot;
  refine?: number;
  customName?: string;
  gone?: boolean;
  /** Mostra o aviso do que mudou quando o item saiu do catálogo. */
  note?: ReactNode;
  /** O que fica no pé: ações da staff, "Escolher este", "Ver no catálogo". */
  actions?: ReactNode;
  /** Trancado: quem vê sabe por que o painel não acompanha o mouse. */
  lock?: ReactNode;
  /** Os números calculados nesta ficha (dano, acerto, CA), antes das linhas. */
  calc?: ReactNode;
}

/**
 * Uma cópia de item lida em tela cheia de detalhe: identidade, números (com o
 * refino somado), propriedades, efeitos e descrição. Tudo sai do retrato
 * guardado; não consulta o catálogo.
 */
const ItemReader = ({
  headingId,
  kicker,
  snapshot,
  refine = 0,
  customName,
  gone = false,
  note,
  actions,
  lock,
  calc,
}: IProps) => {
  const handles = useCssHandles(ItemReaderHandles);
  const weapon = snapshot.weapon;
  const typed = snapshot.effects.filter((e) => e.type !== 'ref');
  const damage = damageOf(snapshot, refine);
  const armor = armorOf(snapshot, refine);

  const rows: { key: string; value: ReactNode; hint?: string }[] = [];
  if (damage) rows.push({ key: 'Dano', value: <b>{damage}</b> });
  if (armor) rows.push({ key: 'CA', value: <b>{armor}</b> });
  if (snapshot.tier || refine > 0) {
    const base = bonusOf(snapshot);
    rows.push({
      key: 'Bônus',
      value: <b>+{bonusOf(snapshot, refine)}</b>,
      hint: `${snapshot.tier && base > 0 ? `tier ${snapshot.tier} +${base}` : ''}${
        refine > 0
          ? `${snapshot.tier && base > 0 ? ' · ' : ''}refino +${refine}`
          : ''
      }`,
    });
  }
  if (weapon?.range) rows.push({ key: 'Alcance', value: weapon.range });
  if (weapon?.extraRange) {
    rows.push({ key: 'Alcance extra', value: weapon.extraRange });
  }
  if (weapon?.shots) rows.push({ key: 'Tiros', value: weapon.shots });
  if (weapon?.reload) rows.push({ key: 'Recarga', value: weapon.reload });
  if (snapshot.target) rows.push({ key: 'Alvo', value: snapshot.target });
  for (const effect of typed) {
    rows.push({ key: 'Efeito', value: effectText(effect) });
  }
  if (snapshot.twoHanded) {
    rows.push({ key: 'Mãos', value: 'Ocupa as duas mãos' });
  } else if (snapshot.slots.length > 0) {
    rows.push({
      key: 'Espaços',
      value: snapshot.slots.map((s) => SLOT_LABELS[s]).join(', '),
    });
  }
  if (snapshot.packSize && snapshot.packSize > 1) {
    rows.push({ key: 'Por compra', value: `${snapshot.packSize} unidades` });
  }

  const title = copyTitle({ snapshot, customName });
  const properties = snapshot.properties.filter(
    (p) => splitProperty(p).name.trim().length > 0
  );

  return (
    <section className={handles.sheetItemReader} aria-labelledby={headingId}>
      <span className={handles.sheetItemKicker}>{kicker}</span>
      {lock}
      <div className={handles.sheetItemHero}>
        <ItemIcon icon={snapshot.icon} fallback={snapshot.banner} size="lg" />
        <div>
          <h3 className={handles.sheetItemName} id={headingId}>
            {title}
          </h3>
          {customName && (
            <p className={handles.sheetItemAlias}>
              {snapshot.name}
              {refine > 0 ? ` +${refine}` : ''}
            </p>
          )}
          <div className={handles.sheetItemBadges}>
            <ItemTier tier={snapshot.tier} />
            <CopyMarks refine={refine} gone={gone} />
            <span className={handles.sheetItemKind}>
              {KIND_LABELS[snapshot.kind]}
            </span>
          </div>
        </div>
      </div>

      {note && <p className={handles.sheetItemNote}>{note}</p>}

      {calc}

      {rows.length > 0 && (
        <dl className={handles.sheetItemRows}>
          {rows.map((row, i) => (
            <div key={`${row.key}-${i}`} className={handles.sheetItemRow}>
              <dt className={handles.sheetItemRowKey}>{row.key}</dt>
              <dd className={handles.sheetItemRowValue}>
                {row.value}
                {row.hint && <small>{row.hint}</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <ItemProps properties={properties} />

      {snapshot.namedEffects.map((named) => (
        <div key={named.key} className={handles.sheetItemNamed}>
          <h4 className={handles.sheetItemNamedName}>{named.name}</h4>
          <p className={handles.sheetItemNamedText}>{named.description}</p>
        </div>
      ))}

      {snapshot.description && (
        <div className={handles.sheetItemNamed}>
          <h4 className={handles.sheetItemNamedName}>
            {snapshot.kind === 'kit' ? 'Conteúdo' : 'Descrição'}
          </h4>
          <p className={handles.sheetItemNamedText}>{snapshot.description}</p>
        </div>
      )}

      {actions && <div className={handles.sheetItemActs}>{actions}</div>}
    </section>
  );
};

export default ItemReader;
