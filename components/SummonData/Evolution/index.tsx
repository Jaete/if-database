'use client';

import type { ISummonForm } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { originIndex } from '@/lib/summon/tree';
import { ChevronRightIcon } from '../../Icons';
import StatSection from '../../StatSection';
import EvolutionHandles from './handles';

interface IProps {
  forms: ISummonForm[];
  formId: string;
  onChange: (formId: string) => void;
  staff: boolean;
}

/** How one gets to a form, and where it goes from there. */
const Evolution = ({ forms, formId, onChange, staff }: IProps) => {
  const handles = useCssHandles(EvolutionHandles);
  const index = forms.findIndex((f) => f.id === formId);
  const form = forms[index];
  if (!form) return null;
  const next = forms.filter((_, i) => originIndex(forms, i) === index);
  const branch = !!form.variant || next.some((f) => f.variant);

  return (
    <StatSection title="Como evolui">
      {form.evolution ? (
        <div className={handles.summonEvolution}>
          <h4>Para chegar a {form.name}</h4>
          <p>{form.evolution}</p>
        </div>
      ) : originIndex(forms, index) >= 0 ? (
        staff && (
          <p className={handles.summonEvolutionNote}>
            Falta escrever como se chega a {form.name}.
          </p>
        )
      ) : (
        <p className={handles.summonEvolutionNote}>
          {form.name} é a primeira forma da espécie.
        </p>
      )}
      {next.length > 0 && (
        <div className={handles.summonEvolution}>
          <h4>A partir de {form.name}</h4>
          <ul className={handles.summonEvolutionNext}>
            {next.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={handles.summonEvolutionLink}
                  onClick={() => onChange(f.id)}
                >
                  {f.name}
                  <ChevronRightIcon />
                </button>
                <span>{f.evolution || 'Condição não informada.'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {branch && (
        <p className={handles.summonEvolutionNote}>
          Uma mutação publicada aqui não fica disponível para todos: o animal
          ainda precisa cumprir a condição.
        </p>
      )}
    </StatSection>
  );
};

export default Evolution;
