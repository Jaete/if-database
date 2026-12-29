'use client';

import Link from 'next/link';
import type { ISummonForm, IYield } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import StatSection from '../../StatSection';
import YieldsHandles from './handles';

interface IProps {
  title: string;
  lead: string;
  /** What this form gives. */
  here: IYield[];
  /** Every record of the species, to tell what other forms give. */
  all: IYield[];
  formId: string;
  forms: ISummonForm[];
  /** Staff note about where the list comes from. */
  source?: string;
}

const list = (items: string[]) => new Intl.ListFormat('pt-BR').format(items);

/** Drops or living produce of one form. */
const Yields = ({ title, lead, here, all, formId, forms, source }: IProps) => {
  const handles = useCssHandles(YieldsHandles);
  const other = all.filter(
    (y) => y.formIds?.length && !y.formIds.includes(formId)
  );
  if (!here.length && !other.length) return null;

  return (
    <StatSection title={title}>
      <p className={handles.summonYieldsLead}>{lead}</p>
      {here.length > 0 ? (
        <ul className={handles.summonYields}>
          {here.map((record) => {
            const facts = [
              ['Frequência', record.frequency],
              ['Chance', record.chance],
              ['Condição', record.conditions],
            ].filter(([, value]) => value);
            return (
              <li key={record.id}>
                <b>
                  {record.itemSlug ? (
                    <Link
                      className={handles.summonYieldLink}
                      href={`/items?item=${encodeURIComponent(record.itemSlug)}`}
                    >
                      {record.name}
                    </Link>
                  ) : (
                    record.name
                  )}
                </b>
                {record.quantity && (
                  <span className={handles.summonYieldQuantity}>
                    {record.quantity}
                  </span>
                )}
                {facts.length > 0 && (
                  <dl>
                    {facts.map(([term, value]) => (
                      <div key={term}>
                        <dt>{term}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={handles.summonYieldsOther}>Nada nesta forma.</p>
      )}
      {other.length > 0 && (
        <p className={handles.summonYieldsOther}>
          Em outras formas:{' '}
          {list(
            other.map(
              (y) =>
                `${y.name} (${list(
                  forms
                    .filter((f) => y.formIds!.includes(f.id))
                    .map((f) => f.name)
                )})`
            )
          )}
          .
        </p>
      )}
      {source && <p className={handles.summonYieldsOther}>{source}</p>}
    </StatSection>
  );
};

export default Yields;
