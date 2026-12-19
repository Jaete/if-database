'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { COLUMN_ROLE_LABELS, COLUMN_TYPE_LABELS } from '@/lib/itemColumnLabels';
import type { ICategoryColumnsReport } from '@/lib/itemImportColumns';
import { LockIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Pill, { type PillTone } from '../Pill';
import { hasDiff, roleKind } from '../flow';
import ItemImportColumnsHandles from './handles';

interface IProps {
  columns: ICategoryColumnsReport[];
  // Fecha o modal e abre o construtor de colunas da categoria.
  onOpenBuilder: (key: string) => void;
}

const ACTION: Record<
  ICategoryColumnsReport['action'],
  { label: string; tone?: PillTone }
> = {
  create: { label: 'nova', tone: 'ok' },
  write: { label: 'grava', tone: 'info' },
  update: { label: 'atualiza', tone: 'info' },
  unchanged: { label: 'igual' },
  kept: { label: 'mantida: editada no app', tone: 'acc' },
};

// As primeiras categorias novas aparecem por inteiro; as outras, em resumo.
const FULL_CREATES = 2;

const Columns = ({ columns, onOpenBuilder }: IProps) => {
  const handles = useCssHandles(ItemImportColumnsHandles);

  const card = (entry: ICategoryColumnsReport) => {
    const action = ACTION[entry.action];
    const { diff } = entry;
    return (
      <article key={entry.key} className={handles.itemImpColCard}>
        <div className={handles.itemImpColHead}>
          <h4>{entry.name}</h4>
          <span className={handles.itemImpColSub}>
            {entry.topic} · {plural(entry.itemCount, 'item', 'itens')} ·{' '}
            {plural(entry.columns.length, 'coluna', 'colunas')}
          </span>
          <Pill
            tone={action.tone}
            icon={
              entry.action === 'kept' ? (
                <LockIcon aria-hidden="true" />
              ) : undefined
            }
          >
            {action.label}
          </Pill>
        </div>
        {entry.action === 'kept' ? (
          <p className={handles.itemImpColLead}>
            As {plural(entry.columns.length, 'coluna', 'colunas')} do app ficam
            intactas.
            {hasDiff(diff) && ' Diferenças em relação ao fórum:'}
          </p>
        ) : (
          <table className={handles.itemImpColTbl}>
            <thead>
              <tr>
                <th scope="col">Coluna</th>
                <th scope="col">Papel</th>
                <th scope="col">Tipo</th>
                <th scope="col">Opções</th>
                <th scope="col">Preenchimento</th>
                <th scope="col">Avisos</th>
              </tr>
            </thead>
            <tbody>
              {entry.columns.map((c) => {
                const kind = roleKind(c.role);
                const ratio = c.total
                  ? Math.round((c.filled / c.total) * 100)
                  : 0;
                return (
                  <tr key={c.id}>
                    <td className={handles.itemImpColLabel}>{c.label}</td>
                    <td
                      className={`${handles.itemImpColRole}${
                        kind === 'own'
                          ? ` ${applyModifiers(handles.itemImpColRole, 'own')}`
                          : ''
                      }`}
                    >
                      {c.role === null ? (
                        'coluna própria'
                      ) : (
                        <>
                          {kind === 'sheet'
                            ? 'ligada à ficha: '
                            : 'campo do sistema: '}
                          <b>{COLUMN_ROLE_LABELS[c.role]}</b>
                        </>
                      )}
                    </td>
                    <td data-l="Tipo">
                      {COLUMN_TYPE_LABELS[c.type]}
                      {c.unit ? ` · ${c.unit}` : ''}
                    </td>
                    <td className={handles.itemImpColOpts} data-wide>
                      {c.options?.join(', ')}
                    </td>
                    <td data-wide>
                      <span className={handles.itemImpColFill}>
                        {c.filled}/{c.total}
                        <span
                          className={handles.itemImpBarMeter}
                          role="img"
                          aria-label={`${ratio}% preenchido`}
                        >
                          <i style={{ width: `${ratio}%` }} />
                        </span>
                      </span>
                    </td>
                    <td className={handles.itemImpColWarn} data-wide>
                      {c.warnings.join(' ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {hasDiff(diff) && (
          <div className={handles.itemImpDiff}>
            <div>
              <h5>Nova no fórum, não adicionada</h5>
              {diff.added.length > 0 ? (
                <ul>
                  {diff.added.map((h) => (
                    <li key={h}>
                      <b>{h}</b>
                      <small>Para usar, adicione no construtor.</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <span>—</span>
              )}
            </div>
            <div>
              <h5>Sumiu do fórum</h5>
              {diff.missing.length > 0 ? (
                <ul>
                  {diff.missing.map((m) => (
                    <li key={m.id}>
                      <b>{m.label}</b>
                      <small>
                        O cabeçalho “{m.forumHeader}” sumiu. A coluna do app
                        fica, com os valores atuais.
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <span>—</span>
              )}
            </div>
            <div>
              <h5>Tipo diferente</h5>
              {diff.typeMismatch.length > 0 ? (
                <ul>
                  {diff.typeMismatch.map((t) => (
                    <li key={t.id}>
                      <b>{t.label}</b>
                      <small>
                        App: {COLUMN_TYPE_LABELS[t.stored]}. Fórum:{' '}
                        {COLUMN_TYPE_LABELS[t.inferred]}.
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <span>—</span>
              )}
            </div>
          </div>
        )}
        {entry.action === 'kept' && (
          <div className={handles.itemImpColAct}>
            <ItemButton small onClick={() => onOpenBuilder(entry.key)}>
              Abrir construtor de colunas
            </ItemButton>
          </div>
        )}
      </article>
    );
  };

  const creates = columns.filter((c) => c.action === 'create');
  const full = [
    ...creates.slice(0, FULL_CREATES),
    ...columns.filter((c) => c.action !== 'create' && c.action !== 'unchanged'),
  ];
  // Ordem do relatório, sem duplicar.
  const fullKeys = new Set(full.map((c) => c.key));
  const fullCards = columns.filter((c) => fullKeys.has(c.key));
  const moreNew = creates.slice(FULL_CREATES);
  const same = columns.filter((c) => c.action === 'unchanged');

  const mini = (list: ICategoryColumnsReport[], tone?: PillTone) => (
    <div className={handles.itemImpColMini}>
      {list.map((c) => (
        <div key={c.key}>
          <b>{c.name}</b>
          {tone ? (
            <span>
              {plural(c.columns.length, 'coluna', 'colunas')} · {c.itemCount}
            </span>
          ) : (
            <Pill>igual</Pill>
          )}
        </div>
      ))}
    </div>
  );

  if (columns.length === 0) {
    return (
      <div className={handles.itemImpCols}>
        <p className={handles.itemImpColLead}>
          Nenhuma das lojas lidas usa o formato novo, então não há colunas a
          revisar.
        </p>
      </div>
    );
  }

  return (
    <div className={handles.itemImpCols}>
      {fullCards.map(card)}
      {moreNew.length > 0 && (
        <>
          <p className={handles.itemImpColsCap}>
            {plural(
              moreNew.length,
              'outra categoria nova',
              'outras categorias novas'
            )}
          </p>
          {mini(moreNew, 'ok')}
        </>
      )}
      {same.length > 0 && (
        <>
          <p className={handles.itemImpColsCap}>
            {plural(
              same.length,
              'categoria igual ao fórum',
              'categorias iguais ao fórum'
            )}
          </p>
          {mini(same)}
        </>
      )}
    </div>
  );
};

export default Columns;
