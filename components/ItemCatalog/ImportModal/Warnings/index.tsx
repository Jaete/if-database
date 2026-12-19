'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ChevronRightIcon } from '../../../Icons';
import Pill from '../Pill';
import type { IWarningEntry, IWarningGroups } from '../flow';
import ItemImportWarningsHandles from './handles';

interface IProps {
  groups: IWarningGroups;
}

/** Revisar · Avisos: agrupados por tipo e categoria; não impedem aplicar. */
const Warnings = ({ groups }: IProps) => {
  const handles = useCssHandles(ItemImportWarningsHandles);

  const byGroup = (list: IWarningEntry[]) => {
    const out = new Map<string, IWarningEntry[]>();
    for (const w of list) out.set(w.group, [...(out.get(w.group) ?? []), w]);
    return [...out];
  };

  const block = (
    title: string,
    list: IWarningEntry[],
    open: boolean,
    note?: string
  ) =>
    list.length > 0 && (
      <details className={handles.itemImpGroup} open={open}>
        <summary className={handles.itemImpGroupHead}>
          <ChevronRightIcon aria-hidden="true" />
          <h4 className={handles.itemImpGroupName}>{title}</h4>
          <Pill tone="warn">{String(list.length)}</Pill>
        </summary>
        <div className={handles.itemImpGroupBody}>
          {note && <p className={handles.itemImpLead}>{note}</p>}
          {byGroup(list).map(([group, entries]) => (
            <div key={group}>
              <p className={handles.itemImpSub}>{group}</p>
              <ul className={handles.itemImpWarnList}>
                {entries.map((w, i) => (
                  <li key={i}>
                    <b>{w.title ?? ''}</b>
                    <span>{w.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    );

  if (groups.total === 0) {
    return (
      <div className={handles.itemImpWarns}>
        <p className={handles.itemImpEmpty}>Nenhum aviso nesta leitura.</p>
      </div>
    );
  }

  return (
    <div className={handles.itemImpWarns}>
      <p className={handles.itemImpLead}>
        Nenhum aviso impede aplicar. Itens com aviso entram e ficam marcados
        “revisar” no catálogo.
      </p>
      {block(
        'Células recusadas',
        groups.cells,
        true,
        'A coluna não aceitou o valor; o item entra sem ele.'
      )}
      {block('Itens', groups.items, true)}
      {block('Colunas', groups.columns, false)}
      {block('Efeitos duplicados', groups.dropped, false)}
    </div>
  );
};

export default Warnings;
