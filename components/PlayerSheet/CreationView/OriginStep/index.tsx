'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { WizardStepId } from '@/lib/creation';
import type { Sex } from '@/lib/originCities';
import { sheetSounds } from '@/lib/sheetSounds';
import { D10Icon } from '../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpViewHandles from '../../LevelUpView/handles';
import EvolutionChips from '../EvolutionChips';
import { useStep } from '../useStep';
import OfferPane from './OfferPane';
import OriginAudit from './OriginAudit';
import OriginRollAsk from './OriginRollAsk';
import OriginRollStage from './OriginRollStage';
import OriginTable from './OriginTable';
import StaffFix from './StaffFix';
import CreationViewHandles from '../handles';
import { originName } from './originName';

interface IProps {
  onGo: (step: WizardStepId) => void;
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the character was born: 1d10 once, and the evolution it may offer. */
const OriginStep = ({ onGo }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data, player } = useStep();
  const { origin } = data;
  const sex = ((player as { sex?: string }).sex ?? null) as Sex | null;
  const { city, cleared, roll, offer, decision } = origin;
  const [ask, setAsk] = useState(false);
  const [stage, setStage] = useState<null | 'tumble' | 'settled'>(null);
  // The roll was asked and no answer came: the next click repeats it.
  const [failed, setFailed] = useState(false);
  const timer = useRef(0);

  const doRoll = async () => {
    setAsk(false);
    setFailed(false);
    setStage('tumble');
    const wait = reducedMotion() ? 250 : 1700;
    sheetSounds.die(wait / 1000);
    const [result] = await Promise.all([
      creation.rollOrigin(),
      new Promise((resolve) => {
        timer.current = window.setTimeout(resolve, wait);
      }),
    ]);
    if (!result?.origin.roll) {
      setStage(null);
      setFailed(!result);
      return;
    }
    sheetSounds.play('dieBell');
    setStage('settled');
  };

  const staffFix = creation.isStaff ? <StaffFix /> : null;
  const overlay = stage && (
    <OriginRollStage
      roll={stage === 'settled' ? (roll ?? undefined) : undefined}
      offered={!!offer}
      onContinue={() => {
        setStage(null);
        sheetSounds.play('paperSlide');
      }}
    />
  );

  // While the die is on screen the offer waits behind it.
  if (offer && origin.pending && !stage) {
    return (
      <OfferPane
        offer={offer}
        roll={roll}
        disabled={!creation.canEdit}
        busy={creation.busy}
        onAnswer={creation.answerEvolution}
      >
        {staffFix}
      </OfferPane>
    );
  }

  const evolution = decision?.evolution;

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Origem</h3>
          <p>
            Onde a personagem nasceu. Sai em <b>1d10</b>, uma vez só por ficha.
          </p>
        </div>

        {!city && !cleared && !sex && (
          <div className={`${handles.crEmpty} ${handles.crOriginNeed}`}>
            <span>
              <b>Falta o sexo da personagem.</b> A rolagem depende dele.
            </span>
            <LevelUpButton variant="primary" onClick={() => onGo('identidade')}>
              Escolher em Identidade
            </LevelUpButton>
          </div>
        )}
        {!city && !cleared && sex && (
          <div className={handles.crOriginRoll}>
            <div className={lu.luWax} data-roll>
              <D10Icon />
            </div>
            <div>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={!creation.canEdit || creation.busy}
                onClick={() => {
                  if (failed || roll) {
                    void doRoll();
                    return;
                  }
                  setAsk(true);
                  sheetSounds.play('paperSlide');
                }}
              >
                {failed ? 'Tentar de novo' : 'Rolar a origem'}
              </LevelUpButton>
              <small className={handles.crHint}>
                O resultado vale para sempre: não há segunda rolagem.
              </small>
            </div>
          </div>
        )}

        {cleared && (
          <div className={handles.crEmpty}>
            <span>
              <b>A origem foi removida pela staff.</b> Não há rolagem a fazer:
              se houver uma nova cidade, é a staff quem define.
            </span>
          </div>
        )}

        {city && (
          <div className={`${handles.crPlate} ${handles.crOriginPlate}`}>
            <div className={lu.luDie} aria-hidden="true">
              <D10Icon />
              {roll && <b>{roll.face}</b>}
            </div>
            <div className={handles.crPlateBody}>
              <span className={handles.crPlateName}>{originName(city)}</span>
              <small className={handles.crRule}>
                {city.by === 'staff'
                  ? `Definida pela staff.${
                      roll ? ` A rolagem deu ${roll.city.name}.` : ''
                    }`
                  : city.slug === 'andarilho'
                    ? 'O personagem não nasceu em nenhuma das nove cidades. Conte de onde ele veio no passo História.'
                    : 'Cidade de nascimento da personagem.'}
              </small>
              {roll && <OriginAudit roll={roll} />}
            </div>
          </div>
        )}

        {evolution && (
          <div className={`${handles.crPlate} ${handles.crEvoPlate}`}>
            {evolution.image && (
              <Image
                className={handles.crEvoArt}
                src={evolution.image}
                alt=""
                width={1672}
                height={941}
                unoptimized
              />
            )}
            <div className={handles.crPlateBody}>
              <span className={handles.crPlateName}>{evolution.name}</span>
              <EvolutionChips
                bonus={origin.bonus}
                unarmedDice={evolution.unarmedDice}
              />
              <small className={handles.crRule}>
                {decision?.by === 'staff'
                  ? 'Evolução concedida pela staff.'
                  : 'Evolução aceita.'}{' '}
                As características já estão na ficha.
              </small>
            </div>
          </div>
        )}
        {decision?.status === 'refused' && offer && (
          <div className={handles.crEmpty}>
            <span>
              <b>Evolução {offer.evolution.name} recusada.</b> A raça segue sem
              mudança. Só você e a staff veem esta linha.
            </span>
          </div>
        )}

        {staffFix}

        <div className={lu.luNote}>
          <b>Origem não é o Reino.</b> A origem é onde a personagem nasceu e não
          muda. O campo Reino continua livre e diz onde ela está hoje: dá para
          nascer em um lugar e começar a história em outro.
        </div>
      </div>
      <OriginTable
        sex={roll?.sex ?? sex}
        face={
          stage === 'tumble'
            ? undefined
            : (roll?.face ?? (city?.slug === 'andarilho' ? 10 : undefined))
        }
      />
      {ask && sex && (
        <OriginRollAsk
          sex={sex}
          busy={creation.busy}
          onCancel={() => setAsk(false)}
          onRoll={() => void doRoll()}
        />
      )}
      {overlay}
    </div>
  );
};

export default OriginStep;
