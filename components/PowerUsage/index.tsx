'use client';

import { Fragment, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  capitalize,
  limitParts,
  NO_ACTIVATION,
  partsOf,
  type IPowerUsage,
  type IUsageVariation,
} from '@/lib/classView/usage';
import { ActivationIcon } from '../Icons';
import GlossaryText from '../GlossaryText';
import PowerUsageHandles from './handles';
import '@/styles/components/powerUsage.scss';

interface IProps {
  usage: IPowerUsage;
  /** Facts the screen adds after the limit (requirement, DC...). */
  extra?: [string, ReactNode][];
  /** Says "Sem ativação definida" when there is nothing to tell. */
  showNone?: boolean;
  /** How to open the ability a variation names; undefined = plain text. */
  openPower?: (powerId: string) => (() => void) | undefined;
  /** Replaces the meaning under each activation (e.g. who spends it). */
  meaning?: string;
}

const explain = (value: ReactNode) =>
  typeof value === 'string' ? <GlossaryText text={value} /> : value;

/** A short cost sits beside the only activation; a long one gets its line. */
const SIDE_COST = 13;

/**
 * The use of one ability, always in this order: activation and cost, trigger,
 * duration, range and limit. Only what it has.
 */
const PowerUsage = ({
  usage,
  extra = [],
  showNone,
  openPower,
  meaning,
}: IProps) => {
  const handles = useCssHandles(PowerUsageHandles);
  const { head, join, parts } = partsOf(usage);
  const { cost } = usage;
  const side = !head && parts.length === 1 && cost && cost.length < SIDE_COST;

  const variation = (v: IUsageVariation, i: number) => {
    const open = v.powerId ? openPower?.(v.powerId) : undefined;
    return (
      <li key={i}>
        <b>{v.count}</b>
        {v.level ? ` a partir do nível ${v.level}` : ''}
        {v.powerName && (
          <>
            {' com '}
            {open ? (
              <button
                type="button"
                className={handles.powerUsageLink}
                onClick={open}
              >
                {v.powerName}
              </button>
            ) : (
              v.powerName
            )}
          </>
        )}
        {v.when ? `, ${v.when}` : ''}
      </li>
    );
  };

  const limits = (usage.limits ?? []).map(limitParts);
  const limit = (limits.length > 0 || usage.limitNote) && (
    <>
      {limits.map((l, i) => (
        <div key={i} className={handles.powerUsageLimit}>
          {l.part && <span className={handles.powerUsageSub}>{l.part}</span>}
          <b>{l.count}</b> {l.period}
          {l.reset && <span className={handles.powerUsageSub}>{l.reset}</span>}
          {l.variations.length > 0 && (
            <ul className={handles.powerUsageVariations}>
              {l.variations.map(variation)}
            </ul>
          )}
        </div>
      ))}
      {usage.limitNote && (
        <div className={handles.powerUsageLimit}>
          {capitalize(usage.limitNote)}
        </div>
      )}
    </>
  );

  const facts: [string, ReactNode][] = (
    [
      [
        'Custo',
        !side && cost && (
          <span className={handles.powerUsageCost}>
            <GlossaryText text={cost} />
          </span>
        ),
      ],
      ['Gatilho', usage.trigger],
      ['Duração', usage.duration],
      ['Alcance', usage.range],
      ['Limite', limit],
      ...extra,
    ] as [string, ReactNode][]
  ).filter(([, value]) => !!value);

  const none = !parts.length && !head && showNone;
  if (!parts.length && !head && !none && !facts.length) return null;

  return (
    <div className={handles.powerUsage}>
      {head && (
        <p className={handles.powerUsageHead}>
          <GlossaryText text={head} />
        </p>
      )}
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <span className={handles.powerUsageJoin}>{join}</span>}
          <div className={handles.powerUsagePart}>
            <span className={handles.powerUsageMark} aria-hidden="true">
              {part.kind && part.kind !== 'feature' && (
                <ActivationIcon kind={part.kind} resources={part.resources} />
              )}
            </span>
            <div>
              <b className={handles.powerUsageName}>{part.name}</b>
              {part.note && (
                <span className={handles.powerUsageNote}>, {part.note}</span>
              )}
              {part.meaning && (
                <span className={handles.powerUsageMeaning}>
                  {explain(meaning ?? part.meaning)}
                </span>
              )}
              {part.trigger && (
                <span className={handles.powerUsageTrigger}>
                  <span>Gatilho:</span> {explain(part.trigger)}
                </span>
              )}
            </div>
            {side && (
              <span className={handles.powerUsageCost}>{explain(cost)}</span>
            )}
          </div>
        </Fragment>
      ))}
      {none && (
        <div className={handles.powerUsagePart}>
          <span className={handles.powerUsageMark} />
          <b className={handles.powerUsageName}>{NO_ACTIVATION}</b>
        </div>
      )}
      {facts.length > 0 && (
        <dl className={handles.powerUsageFacts}>
          {facts.map(([term, value], i) => (
            <div key={`${term}-${i}`}>
              <dt>{explain(term)}</dt>
              <dd>{explain(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

export default PowerUsage;
