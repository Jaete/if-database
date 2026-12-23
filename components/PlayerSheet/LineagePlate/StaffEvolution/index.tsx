'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { evolutionBonusOf } from '@/lib/crossEvolution';
import { useEditing } from '../../EditingContext';
import {
  useCrossEvolutions,
  useEvolutionDraft,
} from '../../useCrossEvolutions';
import StaffSpeedHandles from '../StaffSpeed/handles';
import LineagePlateHandles from '../handles';
import StaffEvolutionHandles from './handles';

/**
 * The staff grants or removes a cross-race evolution on a finished sheet. The
 * traits and the unarmed die follow on save; the attribute bonus is typed by
 * hand, so the reminder comes with the change.
 */
const StaffEvolution = () => {
  const handles = useCssHandles(StaffEvolutionHandles);
  const plate = useCssHandles(LineagePlateHandles);
  const line = useCssHandles(StaffSpeedHandles);
  const { editable, setField, revertField } = useEditing();
  const { list, failed, retry } = useCrossEvolutions(editable);
  const { saved, current, dirty } = useEvolutionDraft();

  if (!editable) return null;

  const button = (variant: 'secondary' | 'ghost') =>
    `${plate.sheetLineageButton} ${applyModifiers(plate.sheetLineageButton, variant)}`;

  if (failed) {
    return (
      <div className={handles.sheetEvoStaff} role="alert">
        <div className={line.sheetStaffSpeed}>
          <span>As evoluções não carregaram.</span>
          <button type="button" className={button('ghost')} onClick={retry}>
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  const changed = list.find((e) => e.slug === (current ?? saved));
  if (list.length === 0) return null;

  const bonus = Object.entries(evolutionBonusOf(changed))
    .map(([key, value]) => `${ABBR[key]} +${value}`)
    .join(', ');
  const granting = dirty && !!current;

  return (
    <div className={handles.sheetEvoStaff}>
      <div className={line.sheetStaffSpeed}>
        <span>
          {dirty ? (
            <>
              <b>{changed?.name}</b>: {granting ? 'entra' : 'sai'} ao salvar.
            </>
          ) : changed ? (
            <>
              Evolução: <b>{changed.name}</b>.
            </>
          ) : (
            'Evolução: nenhuma.'
          )}
        </span>
        {dirty ? (
          <button
            type="button"
            className={button('ghost')}
            onClick={() => revertField('crossEvolution')}
          >
            Desfazer
          </button>
        ) : saved ? (
          <button
            type="button"
            className={button('ghost')}
            onClick={() => setField('crossEvolution', null)}
          >
            Remover {changed?.name}
          </button>
        ) : (
          list.map((evolution) => (
            <button
              key={evolution.slug}
              type="button"
              className={button('secondary')}
              onClick={() => setField('crossEvolution', evolution.slug)}
            >
              Conceder {evolution.name}
            </button>
          ))
        )}
      </div>
      {dirty && (
        <div className={plate.sheetLineageWarn} role="status">
          <span>
            {bonus && (
              <b>
                {granting ? 'Falta à mão' : 'Tire à mão'}: {bonus}.{' '}
              </b>
            )}
            {granting
              ? 'Preencha a coluna Evolução nos Atributos, abaixo, e confira a vida. As características e o ataque desarmado da evolução entram sozinhos.'
              : 'Zere a coluna Evolução nos Atributos, abaixo, e confira a vida. As características e o ataque desarmado da evolução saem sozinhos.'}
          </span>
        </div>
      )}
    </div>
  );
};

const ABBR: Record<string, string> = {
  str: 'FOR',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};

export default StaffEvolution;
