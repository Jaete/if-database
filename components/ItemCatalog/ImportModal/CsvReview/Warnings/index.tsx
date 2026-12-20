'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ChevronRightIcon } from '../../../../Icons';
import Pill from '../../Pill';
import type {
  ICsvWarningBlock,
  ICsvWarningEntry,
  ICsvWarningGroups,
} from '../../csvFlow';
import CsvWarningsHandles from './handles';

interface IProps {
  groups: ICsvWarningGroups;
}

/** Revisar · Avisos (vários): nada aqui impede aplicar. */
const Warnings = ({ groups }: IProps) => {
  const handles = useCssHandles(CsvWarningsHandles);

  const list = (entries: ICsvWarningEntry[]) => (
    <ul className={handles.itemImpWarnList}>
      {entries.map((w, i) => (
        <li key={i}>
          <b>{w.title ?? ''}</b>
          <span>{w.message}</span>
        </li>
      ))}
    </ul>
  );

  const block = (title: string, blocks: ICsvWarningBlock[], open: boolean) => {
    const total = blocks.reduce((n, b) => n + b.entries.length, 0);
    return (
      total > 0 && (
        <details className={handles.itemImpGroup} open={open}>
          <summary className={handles.itemImpGroupHead}>
            <ChevronRightIcon aria-hidden="true" />
            <h4 className={handles.itemImpGroupName}>{title}</h4>
            <Pill tone="warn">{String(total)}</Pill>
          </summary>
          <div className={handles.itemImpGroupBody}>
            {blocks.map((b) => (
              <div key={b.group}>
                <p className={handles.itemImpSub}>{b.group}</p>
                {list(b.entries)}
              </div>
            ))}
          </div>
        </details>
      )
    );
  };

  if (groups.total === 0) {
    return (
      <div className={handles.itemImpWarns}>
        <p className={handles.itemImpEmpty}>Nenhum aviso nesta leitura.</p>
      </div>
    );
  }

  return (
    <div className={handles.itemImpWarns}>
      {block('Células recusadas', groups.cells, true)}
      {block('Linhas', groups.rows, true)}
      {block('Colunas', groups.columns, false)}
      {block('Planilha', [{ group: 'Geral', entries: groups.sheet }], true)}
    </div>
  );
};

export default Warnings;
