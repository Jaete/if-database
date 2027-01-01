'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import type IDeificOrder from '@/db/deificOrders/deificOrder';
import type {
  IOrderAbility,
  TChannelingAffinity,
} from '@/db/deificOrders/deificOrder';
import type IDeity from '@/db/deities/deity';
import { ORDER_SHARED_RULES } from '@/lib/pantheon/orderRules';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../../GameText';
import OrderHandles from './handles';

interface IProps {
  deity: IDeity;
  order?: IDeificOrder;
  /** Away from the app, a spell opens without replacing what is on screen. */
  newTabLinks?: boolean;
}

const AFFINITY_LABELS: Record<TChannelingAffinity, string> = {
  sagrada: 'Sagrada',
  sombria: 'Sombria',
};

/** Cleric-only benefits; shows what is registered and invents nothing. */
const Order = ({ deity, order, newTabLinks }: IProps) => {
  const handles = useCssHandles(OrderHandles);
  // The forum's names are not all "Ordem X" (e.g. "Caóticos", "As Fiandeiras
  // do Véu"), so the name is shown as written and "Ordem Deífica" goes above it.
  const name = order?.name ?? deity.orderName;

  const ability = (item: IOrderAbility): ReactNode => (
    <div key={item.name}>
      <strong>{item.name}</strong>
      <GameText text={item.text} />
    </div>
  );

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
              {spell.level !== undefined && `${spell.level}º círculo: `}
              {spell.spellSlug ? (
                <Link
                  href={`/spells?magia=${encodeURIComponent(spell.spellSlug)}`}
                  className={handles.deityOrderSpell}
                  prefetch={false}
                  {...(newTabLinks && {
                    target: '_blank',
                    rel: 'noopener noreferrer',
                  })}
                >
                  {spell.name}
                </Link>
              ) : (
                spell.name
              )}
            </li>
          ))}
        </ul>
      ),
    ],
    [
      'Canalizar Energia',
      'Sem registro',
      order?.affinity && <p>Afinidade {AFFINITY_LABELS[order.affinity]}</p>,
    ],
    [
      'Aspecto da Divindade',
      'Sem registro',
      !!order?.aspects.length && order.aspects.map(ability),
    ],
  ];

  return (
    <article className={handles.deityOrderPage}>
      {name && <p className={handles.deityOrderEyebrow}>Ordem Deífica</p>}
      <h1 className={handles.deityOrderTitle}>{name ?? 'Ordem Deífica'}</h1>
      {order?.presentation && (
        <p className={handles.deityOrderLead}>{order.presentation}</p>
      )}
      <p className={handles.deityOrderLead}>
        A Ordem Deífica de {deity.name}. Seus benefícios são exclusivos do
        Clérigo.
        {order && (
          <>
            {' '}
            Domínios e arma predileta estão em <a href="#devocao">Devoção</a>.
          </>
        )}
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
      {order && (
        <details className={handles.deityOrderRules}>
          <summary>Regras comuns às Ordens Deíficas</summary>
          {ORDER_SHARED_RULES.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </details>
      )}
    </article>
  );
};

export default Order;
