'use client';

import { useState } from 'react';
import { judgeChoice, type IDraftPick } from '@/lib/kitDraft';
import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import Spinner from '../../Spinner';
import KitFlow, { type IKitStep } from '../KitFlow';
import KitArchetypePicker from '../KitArchetypePicker';
import KitInnerStep from '../KitInnerStep';
import KitRetrain, { pickName } from '../KitRetrain';
import Changes from './Changes';
import LevelUpViewHandles from '../LevelUpView/handles';
import { useKitPicks, type IKitPending } from '../KitPickLayer/useKitPicks';
import { useLevelUp } from '../LevelUpContext';
import KitFlowHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/kitFlow.scss';

/** The archetype taken after its level, with the one-time retraining. */
const KitLateArchetype = () => {
  const { player, chooseArchetype, close, busy, error, conflict, clearError } =
    useLevelUp();
  const handles = useCssHandles(KitFlowHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const [archetypeId, setArchetypeId] = useState<string | null>(null);
  const [swaps, setSwaps] = useState<Record<number, IDraftPick>>({});
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const {
    data,
    error: loadError,
    reload,
  } = useKitPicks<IKitPending>(String(player._id), false, archetypeId);
  // Swaps are positions in the techniques held: another list drops them.
  const held = data ? JSON.stringify(data.techniques.current) : '';
  const [swapsOf, setSwapsOf] = useState(held);
  if (held && swapsOf !== held) {
    setSwapsOf(held);
    setSwaps({});
  }

  // Taken elsewhere while this screen was open, or before it was.
  const gone = !!data && !data.archetype;

  if (!data || gone) {
    return (
      <div
        className={lu.luView}
        role="dialog"
        aria-label="Escolher o arquétipo"
      >
        <div className={handles.kfCenter}>
          {gone ? (
            <InlineNotice tone="info">
              O arquétipo desta ficha já foi escolhido.
            </InlineNotice>
          ) : loadError ? (
            <>
              <InlineNotice tone="error">{loadError}</InlineNotice>
              <LevelUpButton variant="primary" onClick={reload}>
                Tentar de novo
              </LevelUpButton>
            </>
          ) : (
            <Spinner>Lendo a ficha…</Spinner>
          )}
          <LevelUpButton variant="ghost" onClick={close}>
            Voltar à ficha
          </LevelUpButton>
        </div>
      </div>
    );
  }

  const options = data.archetype?.options ?? [];
  const chosen = options.find((a) => a.id === archetypeId);
  // Read through `?.` here: React Compiler hoists property reads out of the
  // closures below, where a `!` would throw while nothing is chosen.
  const chosenName = chosen?.name ?? '';
  const chosenAbilities = chosen?.abilities ?? [];
  const choiceDone = (c: (typeof inner)[number]) =>
    (choices[c.setId]?.length ?? 0) >= c.missing;
  const labels = (c: (typeof inner)[number]) =>
    (choices[c.setId] ?? [])
      .map((v) => c.options.find((o) => o.id === v)?.name.split(' / ')[0] ?? v)
      .join(', ');
  const retraining =
    !!data.archetype?.retrain && data.techniques.current.length > 0;
  const swapCount = Object.keys(swaps).length;
  const effective = data.techniques.current.map((t, i) =>
    swaps[i] ? { slotLevel: t.slotLevel, ...swaps[i] } : t
  );

  const inner = (chosen?.choices ?? []).map((c) =>
    judgeChoice(c, data.techniques, effective, choices)
  );

  const steps: IKitStep[] = [
    {
      id: 'arc',
      title: 'Arquétipo',
      desc: chosen?.name ?? 'Escolher',
      done: !!chosen,
      miss: 'Escolha o arquétipo.',
      render: () => (
        <KitArchetypePicker
          options={options}
          value={archetypeId}
          level={data.level}
          onPick={(id) => {
            setArchetypeId(id);
            setSwaps({});
            setChoices({});
          }}
        />
      ),
    },
  ];
  if (inner.length) {
    steps.push({
      id: 'int',
      title: 'Escolhas do arquétipo',
      desc: chosenName,
      done: inner.every(choiceDone),
      miss: 'Complete as escolhas do arquétipo.',
      render: () => (
        <KitInnerStep
          choices={inner}
          values={choices}
          onChange={(setId, next) =>
            setChoices((prev) => ({ ...prev, [setId]: next }))
          }
          powers={chosenAbilities}
        />
      ),
    });
  }
  // Nothing to say when the chance is there but no technique is known yet.
  if (chosen && (retraining || !data.archetype?.retrain)) {
    steps.push({
      id: 'retr',
      title: 'Retreinamento',
      desc: data.archetype?.retrain
        ? `${swapCount} ${swapCount === 1 ? 'troca' : 'trocas'}`
        : 'Já foi usado',
      done: true,
      optional: true,
      render: () => (
        <KitRetrain
          view={data}
          archetypeId={chosen.id}
          chosen={choices}
          swaps={swaps}
          onSwap={(index, pick) =>
            setSwaps((prev) => {
              const next = { ...prev };
              if (pick) next[index] = pick;
              else delete next[index];
              return next;
            })
          }
        />
      ),
    });
  }

  const row = (key: string, value: string, go: () => void) => (
    <div key={key} className={lu.luReviewRow}>
      <span data-k>{key}</span>
      <span data-v>{value}</span>
      <button type="button" onClick={go}>
        Mudar
      </button>
    </div>
  );

  const label = !retraining
    ? 'Confirmar arquétipo'
    : swapCount
      ? `Confirmar com ${swapCount} ${swapCount === 1 ? 'troca' : 'trocas'}`
      : 'Confirmar sem retreinar';

  return (
    <KitFlow
      kicker={`${String(player.name)} · nível ${data.level}`}
      title="Escolher o arquétipo"
      label="Escolher o arquétipo"
      steps={steps}
      review={(go) =>
        chosen && (
          <>
            {row('Arquétipo', chosen.name, () => go('arc'))}
            <Changes
              option={chosen}
              level={data.level}
              givesMana={options.some((o) => o.mana)}
            />
            {row(
              'Entra agora',
              chosen.abilities
                .filter((p) => (p.level ?? 1) <= data.level)
                .map((p) => p.name)
                .join(', ') || 'Nada neste nível',
              () => go('arc')
            )}
            {inner.map((c) => row(c.name, labels(c), () => go('int')))}
            {data.techniques.current.map((old, i) =>
              swaps[i]
                ? row(
                    `Vaga do nível ${old.slotLevel}`,
                    `${pickName(data, old)} → ${pickName(data, effective[i])}`,
                    () => go('retr')
                  )
                : null
            )}
            <InlineNotice tone="info">
              {retraining ? (
                <>
                  <b>Depois de confirmar não dá para retreinar.</b>{' '}
                  {swapCount
                    ? 'As trocas acima são definitivas.'
                    : 'Você não trocou nada: a chance se encerra mesmo assim.'}{' '}
                </>
              ) : null}
              O arquétipo não tem troca livre.
            </InlineNotice>
          </>
        )
      }
      seal={{
        label,
        ...(retraining
          ? { back: { label: 'Rever retreinamento', step: 'retr' } }
          : {}),
        warnings: chosen && (
          <li>
            <b>{chosen.name}</b> não tem troca livre.
          </li>
        ),
      }}
      busy={busy}
      error={error || loadError}
      conflict={conflict}
      onRefresh={() => {
        clearError();
        reload();
      }}
      onExit={close}
      onSeal={async () => {
        const ok = await chooseArchetype({
          archetypeId: archetypeId ?? '',
          ...(retraining && swapCount
            ? {
                retrain: effective.map(({ slotLevel, powerId, option }) => ({
                  slotLevel,
                  powerId,
                  ...(option ? { option } : {}),
                })),
              }
            : {}),
          choices: inner.flatMap((c) =>
            (choices[c.setId] ?? []).map((optionId) => ({
              setId: c.setId,
              optionId,
            }))
          ),
          updatedAt: data.updatedAt,
        });
        if (ok) close();
        // The sheet changed: the next try needs what it holds now.
        else reload();
        return ok;
      }}
    />
  );
};

export default KitLateArchetype;
