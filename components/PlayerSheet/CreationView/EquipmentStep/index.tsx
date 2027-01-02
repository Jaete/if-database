'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { parseGilFormula } from '@/lib/creation';
import { LockIcon } from '../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { GilRollAsk } from '../RollDialog';
import { useStep } from '../useStep';
import KitEquipmentStep from '../KitEquipmentStep';
import KitLocked from '../KitLocked';
import Shop from '../Shop';
import { spentOf } from '@/lib/creationShop';
import { kitViewOf } from '../kit';

/**
 * Equipamento (texto livre, recomendado) e o gil inicial: rolado no servidor,
 * uma vez, com a fórmula da classe. Depois de rolado não há volta.
 */
const GilEquipmentStep = () => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data, player, d } = useStep();
  const [text, setText] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const k = d.klass;
  const formula = parseGilFormula(k?.startingGil);
  // O gil vale por classe: a rolagem é a da classe atual.
  const roll = data.rolls.find(
    (r) => r.kind === 'gil' && r.classSlug === k?.slug
  );
  // What was rolled, not what is left after the shop.
  const gil = roll?.sums[0] ?? 0;
  const spent = spentOf(data.creation.shop?.granted);

  const doRoll = async () => {
    setAsking(false);
    sheetSounds.die(0.8);
    const result = await creation.rollGil();
    if (result) sheetSounds.play('dieBell');
  };

  return (
    <div className={lu.luContent}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Equipamento e gil</h3>
          <p>Recomendado. Descreva o que o personagem leva.</p>
        </div>
        <label className={handles.crField}>
          <span>Equipamento e mochila</span>
          <textarea
            className={handles.crTextarea}
            rows={8}
            value={text ?? String(player.equipment?.backpack ?? '')}
            maxLength={20000}
            disabled={!creation.canEdit}
            onChange={(e) => {
              setText(e.target.value);
              creation.patch({
                fields: { equipment: { backpack: e.target.value } },
              });
            }}
          />
        </label>
        <div className={lu.luPaneHead}>
          <h3>Gil inicial</h3>
          <p>
            {k
              ? formula
                ? `${k.name}: ${k.startingGil}. A rolagem é do servidor, definitiva e gravada.`
                : `${k.name} não tem fórmula de gil inicial. A staff define.`
              : 'Escolha a classe primeiro.'}
          </p>
        </div>
        {roll ? (
          <div className={lu.luHpReveal}>
            <div>
              <span>Gil inicial</span>
              <div>
                <b>{gil}</b>
              </div>
            </div>
            <div className={lu.luHpMath}>
              {roll.sets[0].join(' + ')}
              {roll.formula ? ` (${roll.formula})` : ''} = <b>{gil}</b>
              <span className={lu.luAudit}>
                <LockIcon width={11} height={11} />
                Rolado em{' '}
                {new Date(roll.at).toLocaleString('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}{' '}
                · auditável <small>{roll.rollId}</small>
              </span>
            </div>
          </div>
        ) : (
          formula && (
            <div>
              <LevelUpButton
                variant="secondary"
                disabled={!creation.canEdit}
                busy={creation.busy}
                onClick={() => setAsking(true)}
              >
                {creation.busy ? 'Rolando…' : `Rolar ${k?.startingGil}`}
              </LevelUpButton>
            </div>
          )
        )}
        {spent > 0 && (
          <p className={handles.crHint}>Gastos na loja: {spent} gil.</p>
        )}
        <Shop />
        {asking && (
          <GilRollAsk
            formula={k?.startingGil ?? ''}
            busy={creation.busy}
            onCancel={() => setAsking(false)}
            onRoll={() => void doRoll()}
          />
        )}
      </div>
      <LevelUpDetail
        kind="Gil"
        title={roll ? `${gil} gil` : 'Ainda não rolado'}
        body="O gil inicial vem da classe: simples, médio ou nobre, conforme a vida que o personagem levava."
      />
    </div>
  );
};

/** A class 2.0 gets its equipment and Gil from the class, with no roll. */
const EquipmentStep = () => {
  const { d } = useStep();
  const k = d.klass;
  if (k?.kit?.locked) return <KitLocked className={k.name} />;
  const kit = kitViewOf(k);
  return kit ? <KitEquipmentStep view={kit} /> : <GilEquipmentStep />;
};

export default EquipmentStep;
