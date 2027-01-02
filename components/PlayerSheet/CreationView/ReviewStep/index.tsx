'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { WizardStepId } from '@/lib/creation';
import { CheckIcon } from '../../../Icons';
import Spinner from '@/components/Spinner';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { useStep } from '../useStep';
import { kitRows, kitViewOf, skipsSpells } from '../kit';
import { deliveryText } from '@/lib/creationShop';

interface IProps {
  onGo: (step: WizardStepId) => void;
}

const STEP_TITLE: Record<string, string> = {
  identidade: 'Identidade',
  origem: 'Origem',
  raca: 'Raça',
  classe: 'Classe',
  atributos: 'Atributos',
  nivel1: 'Nível 1',
  tecnicas: 'Técnicas',
  pericias: 'Perícias',
  magias: 'Magias',
  equipamento: 'Equipamento',
  historia: 'História',
};

/** O que falta: obrigatório em dourado, recomendado tracejado, com link ao passo. */
const ReviewStep = ({ onGo }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { data, creation, d } = useStep();
  const kit = kitViewOf(d.klass);
  const bought = deliveryText(data.creation.shop?.granted);
  const shopRow = {
    label: 'Compras na loja',
    value: bought,
    step: 'equipamento' as const,
  };
  const rows = (
    kit
      ? [
          ...kitRows(kit, data.creation.kit),
          {
            label: 'Perícias',
            value: d.classSkills.join(', '),
            step: 'pericias' as const,
          },
          shopRow,
          {
            label: 'Gil',
            value: String(data.player?.equipment?.gil ?? kit.gil),
            step: 'equipamento' as const,
          },
        ]
      : [shopRow]
  ).filter((r) => r.value);
  const required = data.issues.filter((i) => i.kind === 'required');
  const soft = data.issues.filter((i) => i.kind === 'recommended');
  const lastReturn = [...data.review]
    .reverse()
    .find((r) => r.kind === 'return');

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Revisão</h3>
          <p>
            {creation.saving ? (
              <Spinner>Atualizando o que falta…</Spinner>
            ) : required.length === 0 ? (
              'Tudo o que é obrigatório está feito. Dá para enviar.'
            ) : (
              `Faltam ${required.length} coisas obrigatórias para enviar.`
            )}
          </p>
        </div>
        {creation.status === 'returned' && lastReturn?.notes && (
          <div className={lu.luNote} role="status">
            <b>Observações da staff ({lastReturn.by}):</b> {lastReturn.notes}
          </div>
        )}
        {required.length === 0 && soft.length === 0 && (
          <div className={handles.crEmpty}>
            <CheckIcon width={14} height={14} /> Nada pendente.
          </div>
        )}
        <ul className={handles.crIssues}>
          {required.map((i, n) => (
            <li key={`r${n}`} className={handles.crIssue} data-kind="required">
              <span>{i.message}</span>
              <button type="button" onClick={() => onGo(i.part ?? i.step)}>
                {STEP_TITLE[i.part ?? i.step]}
              </button>
            </li>
          ))}
          {soft.map((i, n) => (
            <li
              key={`s${n}`}
              className={handles.crIssue}
              data-kind="recommended"
            >
              <span>{i.message} (recomendado)</span>
              <button type="button" onClick={() => onGo(i.part ?? i.step)}>
                {STEP_TITLE[i.part ?? i.step]}
              </button>
            </li>
          ))}
        </ul>
        {rows.length > 0 && (
          <div className={lu.luReview}>
            {rows.map((r) => (
              <div key={r.label} className={lu.luReviewRow}>
                <span data-k>{r.label}</span>
                <span data-v>{r.value}</span>
                <button
                  type="button"
                  onClick={() => onGo(r.step)}
                  aria-label={`Mudar ${r.label}`}
                >
                  Mudar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <LevelUpDetail
        kind="Envio"
        title="Antes de enviar"
        body={`Obrigatórios: nome, ${
          data.origin.required
            ? 'sexo, origem rolada (e a oferta respondida, quando houver), '
            : ''
        }raça (e sub-raça quando a raça pede), classe, atributos completos${
          data.origin.required ? ' e até 20' : ''
        }, escolhas do nível 1, ${
          skipsSpells(d.klass) ? 'e perícias' : 'perícias e magias'
        }. Recomendados: equipamento, história, retrato e idioma extra.`}
      />
    </div>
  );
};

export default ReviewStep;
