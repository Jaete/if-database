'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { useCatalogRequest } from '../../CatalogLayerContext';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { useStep } from '../useStep';

/** Classe pelo códice: classes únicas já tomadas aparecem bloqueadas lá. */
const ClassStep = () => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, d } = useStep();
  const catalog = useCatalogRequest();
  const k = d.klass;
  const [hover, setHover] = useState<string | null>(null);
  // Trocar de classe não limpa o foco: o nome antigo simplesmente deixa de
  // existir no `featureText` da nova, e o painel volta a falar da classe.
  const focus = hover && k?.featureText[hover] !== undefined ? hover : null;

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Classe</h3>
          <p>
            A classe define vida, perícias, magias e o gil inicial. Trocar de
            classe depois zera o que dependia dela (perícias, escolhas e
            magias).
          </p>
        </div>
        <div className={handles.crPlate}>
          <div className={handles.crPlateBody}>
            <span className={handles.crPlateName}>
              {k?.name ?? 'Nenhuma classe escolhida'}
            </span>
            {k && (
              <span className={handles.crChips}>
                <span className={handles.crChip}>
                  {k.kit?.locked
                    ? 'em reformulação'
                    : k.hitDie
                      ? `dado de vida d${k.hitDie}`
                      : 'sem dado de vida'}
                </span>
                {k.savingThrows.map((s) => (
                  <span key={s} className={handles.crChip}>
                    resist. {ATTRIBUTE_LABELS[s][0]}
                  </span>
                ))}
                {k.spellcastingAbility && (
                  <span className={handles.crChip}>
                    conjura com {ATTRIBUTE_LABELS[k.spellcastingAbility][0]}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        <div>
          <LevelUpButton
            variant="primary"
            size="lg"
            disabled={!creation.canEdit}
            onClick={() => {
              sheetSounds.play('paperSlide');
              catalog.open({ kind: 'class' });
            }}
          >
            {k ? 'Trocar no códice' : 'Abrir o códice de classes'}
          </LevelUpButton>
        </div>
        {k && k.autoFeatures.length > 0 && (
          <div className={lu.luGains}>
            {k.autoFeatures.map((name) => {
              const text = k.featureText[name] ?? '';
              return (
                <button
                  key={name}
                  type="button"
                  className={lu.luGain}
                  aria-pressed={focus === name}
                  onClick={() => {
                    setHover(name);
                    sheetSounds.play('paperSlide');
                  }}
                  onMouseEnter={() => setHover(name)}
                  onFocus={() => setHover(name)}
                >
                  <span className={lu.luGainGlyph} aria-hidden="true">
                    {name.charAt(0)}
                  </span>
                  <span className={lu.luGainKey}>Característica</span>
                  <span className={lu.luGainValue}>{name}</span>
                  <p>
                    {text
                      ? `${text.slice(0, 110)}${text.length > 110 ? '…' : ''}`
                      : 'O tópico da classe não trouxe o texto desta característica.'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {focus && k ? (
        <LevelUpDetail
          kind="Característica · nível 1"
          title={focus}
          body={
            k.featureText[focus] ||
            'O tópico da classe não trouxe o texto desta característica.'
          }
        />
      ) : (
        <LevelUpDetail
          kind="Classe"
          title={k?.name ?? 'Escolha no códice'}
          body={
            k
              ? [
                  k.hpAtFirstLevel && `Vida no 1º nível: ${k.hpAtFirstLevel}.`,
                  k.startingGil && `Gil inicial: ${k.startingGil}.`,
                  k.kit?.gil && `Gil inicial: ${k.kit.gil}, fixo.`,
                  k.kit?.locked &&
                    'Em reformulação: escolha outra classe para continuar.',
                ]
                  .filter(Boolean)
                  .join('\n')
              : 'O códice mostra cada classe por inteiro antes de aplicar.'
          }
        />
      )}
    </div>
  );
};

export default ClassStep;
