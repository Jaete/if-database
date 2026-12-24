'use client';

import type { Ref } from 'react';
import type { TRuleKey } from '@/lib/diceGame/rules';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceFaceIcon } from '../../Icons';
import { RULES_TABLE } from '../rulesTable';
import RulesBookHandles from './handles';

interface IProps {
  ref: Ref<HTMLButtonElement>;
  /** Lines matching the current selection. */
  hits: Set<TRuleKey>;
  onOpen: () => void;
}

const RulesBook = ({ ref, hits, onOpen }: IProps) => {
  const handles = useCssHandles(RulesBookHandles);

  return (
    <button
      ref={ref}
      type="button"
      className={handles.diceBook}
      aria-label="Tabela de combinações: abrir em tamanho grande"
      onClick={onOpen}
    >
      <span className={handles.diceBookCover} />
      <span className={handles.diceBookPage}>
        <span className={handles.diceBookTitle}>O que vale ponto</span>
        {RULES_TABLE.map((row) => (
          <span
            key={row.key}
            className={`${handles.diceBookRow}${hits.has(row.key) ? ` ${applyModifiers(handles.diceBookRow, 'hit')}` : ''}`}
          >
            <DiceFaceIcon value={row.dice[0]} width={24} height={24} />
            <span>{row.label}</span>
            <b>{row.points}</b>
          </span>
        ))}
        <span className={handles.diceBookMore}>
          Abrir com exemplos e contas
        </span>
      </span>
    </button>
  );
};

export default RulesBook;
