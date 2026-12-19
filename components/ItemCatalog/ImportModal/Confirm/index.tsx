'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import type { IImportReport } from '@/services/itemImport.service';
import ItemButton from '../../../ItemButton';
import Modal from '../../../Modal';
import { needsAck, type ITotals } from '../flow';
import ItemImportConfirmHandles from './handles';

interface IProps {
  report: IImportReport;
  totals: ITotals;
  ack: boolean;
  onAck: (ack: boolean) => void;
  onBack: () => void;
  onApply: () => void;
}

/** Última frase antes de gravar, com os números que importam. */
const Confirm = ({ report, totals, ack, onAck, onBack, onApply }: IProps) => {
  const handles = useCssHandles(ItemImportConfirmHandles);
  const ackNeeded = needsAck(totals);

  const creates = [
    totals.categories.created &&
      plural(totals.categories.created, 'categoria', 'categorias'),
    totals.items.created && plural(totals.items.created, 'item', 'itens'),
    totals.effects.created &&
      plural(totals.effects.created, 'efeito', 'efeitos'),
  ].filter(Boolean);
  const updates = [
    totals.items.updated && plural(totals.items.updated, 'item', 'itens'),
    totals.effects.updated &&
      plural(totals.effects.updated, 'efeito', 'efeitos'),
    totals.categories.updated &&
      plural(totals.categories.updated, 'categoria', 'categorias'),
  ].filter(Boolean);

  const big: { value: number; label: string; tone: 'ok' | 'lose' | 'zero' }[] =
    [
      {
        value: totals.items.created,
        label: totals.items.created === 1 ? 'item novo' : 'itens novos',
        tone: totals.items.created ? 'ok' : 'zero',
      },
      {
        value: totals.items.updated,
        label: totals.items.updated === 1 ? 'alterado' : 'alterados',
        tone: totals.items.updated ? 'ok' : 'zero',
      },
      {
        value: totals.offShop,
        label: 'saem da loja',
        tone: totals.offShop ? 'lose' : 'zero',
      },
      {
        value: totals.sheetImpact,
        label: 'mudam nas fichas',
        tone: totals.sheetImpact ? 'lose' : 'zero',
      },
    ];

  const label =
    totals.toApply > 0
      ? `Aplicar ${plural(totals.toApply, 'mudança', 'mudanças')}`
      : 'Aplicar colunas';

  return (
    <Modal
      isOpen
      onClose={onBack}
      eyebrow="Aplicar importação"
      title="Gravar no catálogo?"
    >
      <div className={handles.itemImpConf}>
        <p>
          {creates.length > 0 && (
            <>
              Cria <strong>{creates.join(', ')}</strong>
              {updates.length > 0 ? '; ' : '. '}
            </>
          )}
          {updates.length > 0 && (
            <>
              {creates.length > 0 ? 'atualiza' : 'Atualiza'}{' '}
              <strong>{updates.join(', ')}</strong>.{' '}
            </>
          )}
          {creates.length + updates.length === 0 &&
            'Não cria nem atualiza registros. '}
          {report.blockedShops.map((b) => (
            <span key={b.id}>
              A {b.title} ({b.id}) fica de fora: leu {b.loaded} de {b.had}.{' '}
            </span>
          ))}
        </p>
        <div className={handles.itemImpConfBig}>
          {big.map((n) => (
            <div key={n.label}>
              <b
                className={`${handles.itemImpConfNum} ${applyModifiers(handles.itemImpConfNum, n.tone)}`}
              >
                {n.value}
              </b>
              <span>{n.label}</span>
            </div>
          ))}
        </div>
        {(totals.columnWrites > 0 || totals.columnsKept > 0) && (
          <p>
            Colunas:{' '}
            {[
              totals.columnWrites > 0 &&
                `${plural(totals.columnWrites, 'categoria grava', 'categorias gravam')} colunas`,
              totals.columnsKept > 0 &&
                `${plural(totals.columnsKept, 'mantém', 'mantêm')} as colunas editadas no app`,
            ]
              .filter(Boolean)
              .join('; ')}
            .
          </p>
        )}
        {ackNeeded && (
          <label className={handles.itemImpConfAck}>
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => onAck(e.target.checked)}
            />
            <span>
              Entendi: {totals.offShop > 0 ? 'itens saem da loja' : ''}
              {totals.offShop > 0 && totals.sheetImpact > 0 ? ' e ' : ''}
              {totals.sheetImpact > 0 ? 'fichas de jogadores mudam' : ''}.
            </span>
          </label>
        )}
        <div className={handles.itemImpConfActs}>
          <ItemButton onClick={onBack}>Voltar à revisão</ItemButton>
          <ItemButton
            variant="primary"
            data-autofocus
            disabled={ackNeeded && !ack}
            onClick={onApply}
          >
            {label}
          </ItemButton>
        </div>
      </div>
    </Modal>
  );
};

export default Confirm;
