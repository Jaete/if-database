'use client';

import { useState } from 'react';
import type { ISummonSheet, TUse } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import { USE_NAMES } from '@/lib/summon/labels';
import { originIndex } from '@/lib/summon/tree';
import { usesOf } from '@/lib/summon/uses';
import { SHEET_GROUPS, type TSheetGroup } from '../draft';
import {
  getLeaf,
  isNone,
  layeredLeaf,
  layerOf,
  LEAVES,
  setLeaf,
  type TFieldSource,
  type TFormSource,
} from '../layers';
import OriginSlot from '../OriginSlot';
import SheetFields from '../SheetFields';
import LeafSheetHandles from './handles';

interface IProps {
  /** The draft with the Bestiary sheets. */
  source: TFormSource;
  index: number;
  use?: TUse;
  context: IFormulaContext;
  /** Writes the layer being edited. */
  onChange: (
    change: (layer: Partial<ISummonSheet>) => Partial<ISummonSheet>
  ) => void;
  /** Whether the free traits and actions are on the form. */
  entries: boolean;
}

const NAMES: Record<TFieldSource, (from: string, one: boolean) => string> = {
  use: () => '',
  own: (_from, one) => (one ? 'próprio' : 'próprios'),
  monster: () => 'do Bestiário',
  parent: (from) => `de ${from}`,
};

const list = (items: string[]) => new Intl.ListFormat('pt-BR').format(items);

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The sheet field by field, each saying where its value comes from. */
const LeafSheet = ({
  source,
  index,
  use,
  context,
  onChange,
  entries,
}: IProps) => {
  const handles = useCssHandles(LeafSheetHandles);
  // Kept while typing, so that erasing does not jump to the value below.
  const [held, setHeld] = useState<{ leaf: string; value: unknown } | null>(
    null
  );
  const form = source.forms[index];
  const mine = use ? 'use' : 'own';
  const origin = source.forms[originIndex(source.forms, index)];

  const current = Object.fromEntries(
    LEAVES.map((leaf) => [leaf, layeredLeaf(source, index, leaf, use)])
  );
  const shown = LEAVES.reduce<Partial<ISummonSheet>>((sheet, leaf) => {
    const value = held?.leaf === leaf ? held.value : current[leaf].value;
    return isNone(value) ? sheet : setLeaf(sheet, leaf, value);
  }, {});

  const change = (next: Partial<ISummonSheet>) => {
    const written = LEAVES.filter(
      (leaf) => !same(getLeaf(shown, leaf), getLeaf(next, leaf))
    );
    if (!written.length) return;
    const last = written[written.length - 1];
    setHeld({ leaf: last, value: getLeaf(next, last) });
    onChange((layer) =>
      written.reduce(
        (sheet, leaf) => setLeaf(sheet, leaf, getLeaf(next, leaf)),
        layer
      )
    );
  };

  const counts: Partial<Record<TFieldSource, number>> = {};
  for (const leaf of LEAVES) {
    const { src } = current[leaf];
    if (src) counts[src] = (counts[src] ?? 0) + 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const said = (['use', 'own', 'monster', 'parent'] as const)
    .filter((src) => counts[src])
    .map((src) => {
      const n = counts[src]!;
      const name =
        src === 'use'
          ? `só como ${USE_NAMES[use!]}`
          : src === 'own' && use
            ? 'da ficha comum'
            : NAMES[src](origin?.name || 'forma anterior', n === 1);
      return `${n} ${name}`;
    });

  const others = (leaf: string): [string, string][] => {
    const both = usesOf(source);
    if (use || both.length < 2) return [];
    return both.flatMap((u): [string, string][] => {
      const value = getLeaf(layerOf(source, form.id, u), leaf);
      if (isNone(value)) return [];
      const text =
        typeof value === 'string' || typeof value === 'number'
          ? String(value)
          : 'outro valor';
      return [[USE_NAMES[u], text]];
    });
  };

  return (
    <div className={handles.smfLeaves}>
      <p className={handles.smfLeavesTally} role="status">
        {total} {total === 1 ? 'campo' : 'campos'}
        {said.length > 0 && `: ${list(said)}`}. Escreva por cima para mudar;
        apague ou use a seta para voltar.
      </p>
      {(Object.keys(SHEET_GROUPS) as TSheetGroup[])
        .filter((group) => group !== 'entries' || entries)
        .map((group) => (
          <div
            key={group}
            className={handles.smfLeavesGroup}
            data-path={
              use
                ? `overrides.${use}.forms.${form.id}.sheet`
                : `forms[${index}].sheet`
            }
          >
            <h4 className={handles.smfLeavesTitle}>
              {SHEET_GROUPS[group].label}
            </h4>
            <SheetFields
              group={group}
              sheet={shown}
              inherited={{}}
              path={
                use
                  ? `overrides.${use}.forms.${form.id}.sheet`
                  : `forms[${index}].sheet`
              }
              context={context}
              onChange={change}
              decorate={(leaf, label, field) => (
                <OriginSlot
                  label={label}
                  current={current[leaf]}
                  below={layeredLeaf(source, index, leaf, use, true)}
                  mine={mine}
                  useName={use && USE_NAMES[use]}
                  others={others(leaf)}
                  onBlur={() => setHeld(null)}
                  onBack={() => {
                    setHeld(null);
                    onChange((layer) => setLeaf(layer, leaf, undefined));
                  }}
                >
                  {field}
                </OriginSlot>
              )}
            />
          </div>
        ))}
    </div>
  );
};

export default LeafSheet;
