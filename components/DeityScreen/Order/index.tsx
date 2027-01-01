'use client';

import type { ReactNode } from 'react';
import type IDeificOrder from '@/db/deificOrders/deificOrder';
import type { IOrderAbility, TAspectKind } from '@/db/deificOrders/deificOrder';
import type IDeity from '@/db/deities/deity';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../../GameText';
import OrderHandles from './handles';

interface IProps {
  deity: IDeity;
  order?: IDeificOrder;
}

const ASPECT_LABELS: Record<TAspectKind, string> = {
  impeto: 'Ímpeto',
  amparo: 'Amparo',
  revelacao: 'Revelação',
};

/** Cleric-only benefits; shows what is registered and invents nothing. */
const Order = ({ deity, order }: IProps) => {
  const handles = useCssHandles(OrderHandles);
  // The forum's names are not all "Ordem X" (e.g. "Caóticos", "As Fiandeiras
  // do Véu"), so the name is shown as written and "Ordem Deífica" goes above it.
  const name = order?.name ?? deity.orderName;

  const ability = (item: IOrderAbility, prefix?: string): ReactNode => (
    <div key={`${prefix ?? ''}${item.name}`}>
      <strong>{prefix ? `${prefix}: ${item.name}` : item.name}</strong>
      <GameText text={item.text} />
    </div>
  );

  const { sagrada, sombria } = order?.channeling ?? {};
  const boxes: [title: string, empty: string, content: ReactNode][] = [
    [
      'Habilidade inicial',
      'Nível 1. Sem registro',
      order?.levelOneAbility && ability(order.levelOneAbility),
    ],
    [
      'Magias da Ordem',
      'Sem registro',
      !!order?.grantedSpells.length && (
        <ul>
          {order.grantedSpells.map((spell) => (
            <li key={spell.name}>
              {spell.name}
              {spell.level !== undefined && ` (${spell.level}º círculo)`}
            </li>
          ))}
        </ul>
      ),
    ],
    [
      'Canalização',
      'Sem registro',
      (sagrada || sombria) && (
        <>
          {sagrada && ability(sagrada, 'Sagrada')}
          {sombria && ability(sombria, 'Sombria')}
        </>
      ),
    ],
    [
      'Aspecto da Divindade',
      'Sem registro',
      !!order?.aspects.length &&
        order.aspects.map((a) => ability(a, ASPECT_LABELS[a.kind])),
    ],
  ];

  return (
    <article className={handles.deityOrderPage}>
      {name && <p className={handles.deityOrderEyebrow}>Ordem Deífica</p>}
      <h1 className={handles.deityOrderTitle}>{name ?? 'Ordem Deífica'}</h1>
      <p className={handles.deityOrderLead}>
        A Ordem Deífica de {deity.name}. Seus benefícios são exclusivos do
        Clérigo.
      </p>
      <div
        className={`${handles.deityOrder}${
          order ? ` ${applyModifiers(handles.deityOrder, 'written')}` : ''
        }`}
      >
        {!order && (
          <header className={handles.deityOrderEmpty}>
            <h2>Esta Ordem ainda não foi escrita</h2>
            <p>
              Os benefícios aparecem aqui quando a versão 2.0 da Ordem for
              publicada. Domínios, arma e traço já estão em{' '}
              <a href="#devocao">Devoção</a>.
            </p>
          </header>
        )}
        <ul className={handles.deityOrderList}>
          {boxes.map(([title, empty, content]) => (
            <li key={title}>
              <b>{title}</b>
              {content || (
                <span className={handles.deityOrderNone}>{empty}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
};

export default Order;
