import { useCssHandles } from '@/hooks/useCssHandles';
import HowStepsHandles from './handles';

/** The turn, step by step: in the booklet and in the handheld sheet. */
const HowSteps = () => {
  const handles = useCssHandles(HowStepsHandles);

  return (
    <ol className={handles.diceBookletSteps}>
      <li>Na sua vez, jogue os seis dados.</li>
      <li>Separe pelo menos um dado que valha ponto.</li>
      <li>
        Escolha: <b>guardar</b> os pontos e passar a vez, ou{' '}
        <b>jogar de novo</b> os dados que sobraram.
      </li>
      <li>
        Se nenhum dado jogado valer ponto, você <b>estoura</b>: perde o que
        juntou no turno.
      </li>
      <li>Pontuou com os seis? Pegue todos de volta e continue somando.</li>
    </ol>
  );
};

export default HowSteps;
