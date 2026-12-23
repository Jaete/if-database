'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { attributeCap, ATTRIBUTES, type IAttrLine } from '@/lib/creation';
import type { EvolutionBonus } from '@/lib/crossEvolution';
import { ATTRIBUTE_CAP, ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { formatModifier, type AttributeKey } from '@/lib/stats';
import CreationViewHandles from '../../handles';

interface IProps {
  totals: Record<AttributeKey, IAttrLine>;
  placed: boolean;
  hp: number | null;
  hitDie: number | null;
  /** The sheet has a cross-race evolution: one more column. */
  hasEvolution: boolean;
  /** Staff-granted bonus, outside the cap. */
  exempt: EvolutionBonus;
}

/** O resumo ao vivo: base, raça, total, modificador e a vida resultante. */
const Summary = ({
  totals,
  placed,
  hp,
  hitDie,
  hasEvolution,
  exempt,
}: IProps) => {
  const handles = useCssHandles(CreationViewHandles);
  return (
    <aside
      className={`${handles.crSummary}${
        hasEvolution ? ` ${handles.crSummaryEvo}` : ''
      }`}
      aria-live="polite"
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Atr.</th>
            <th scope="col">Base</th>
            <th scope="col">Raça</th>
            {hasEvolution && <th scope="col">Evol.</th>}
            <th scope="col">Total</th>
            <th scope="col">Mod.</th>
          </tr>
        </thead>
        <tbody>
          {ATTRIBUTES.map((key) => {
            const t = totals[key];
            return (
              <tr
                key={key}
                className={handles.crSummaryRow}
                data-over={
                  (t.base > 0 && t.total > attributeCap(key, exempt)) ||
                  undefined
                }
              >
                <th scope="row">{ATTRIBUTE_LABELS[key][0]}</th>
                <td>{t.base || '–'}</td>
                <td>{t.race ? `+${t.race}` : '·'}</td>
                {hasEvolution && (
                  <td>{t.evolution ? `+${t.evolution}` : '·'}</td>
                )}
                <td>
                  <b>{t.base ? t.total : '–'}</b>
                </td>
                <td>{t.base ? formatModifier(t.mod) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        Vida no nível 1:{' '}
        <b>{hp !== null ? hp : hitDie ? (placed ? '?' : '–') : 'a definir'}</b>
        {hitDie ? ` (d${hitDie} máximo + CON)` : ''}
      </p>
      {hasEvolution && (
        <p>
          Teto na criação: <b>{ATTRIBUTE_CAP}</b> por atributo, já com raça
          {Object.keys(exempt).length > 0
            ? '. A evolução concedida pela staff não conta.'
            : ' e evolução.'}
        </p>
      )}
    </aside>
  );
};

export default Summary;
