'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  IKitLevelPlan,
  IKitPlanPool,
  IKitSealChoices,
} from '@/lib/levelUp';
import { ATTRIBUTE_CAP, ATTRIBUTE_LABELS } from '@/lib/levelUp';
import {
  isWholePick,
  isIdleChoice,
  judgeChoice,
  narrowChoice,
  judgeTechnique,
  type ISlotPick,
} from '@/lib/kitDraft';
import { formatModifier, modifierOf, type AttributeKey } from '@/lib/stats';
import { leadOf } from '@/lib/classView/screen';
import { withoutPreamble } from '@/lib/classRules/sheetView';
import { sheetSounds } from '@/lib/sheetSounds';
import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../../InlineNotice';
import { circleName } from '@/lib/classRules/casting';
import KitFlow, { type IKitStep } from '../KitFlow';
import KitTechniquePicker from '../KitTechniquePicker';
import KitArchetypePicker from '../KitArchetypePicker';
import KitChoiceSets from '../KitChoiceSets';
import KitInnerStep from '../KitInnerStep';
import KitRetrain, { pickName } from '../KitRetrain';
import KitPools, { poolGain, poolNames, type IPoolView } from '../KitPools';
import { KitAttributes, KitTalents } from '../KitUniversal';
import RollAskDialog from '../LevelUpView/RollAskDialog';
import RollStage from '../LevelUpView/RollStage';
import LevelUpViewHandles from '../LevelUpView/handles';
import { useLevelUp } from '../LevelUpContext';
import { useKitDraft } from './useKitDraft';
import KitFlowHandles from './handles';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const Inner = ({ plan }: { plan: IKitLevelPlan }) => {
  const {
    player,
    progress,
    editingLevel,
    close,
    seal,
    roll,
    busy,
    error,
    conflict,
    planLost,
    refreshKitPlan,
    clearError,
  } = useLevelUp();
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(KitFlowHandles);
  const editing = editingLevel !== null;
  const { draft, patch, setDraft, clear } = useKitDraft(
    plan,
    String(player._id),
    editing
  );
  const [slotAt, setSlotAt] = useState(0);
  const [asking, setAsking] = useState<IPoolView['id'] | null>(null);
  const [stage, setStage] = useState<null | {
    pool: IPoolView['id'];
    phase: 'tumble' | 'settled';
    result?: number;
    rolledAt?: string;
    rollId?: string;
  }>(null);
  const timers = useRef<number[]>([]);

  // A restored draft may hold an archetype the plan was not read with.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (draft.archetypeId && plan.archetype) {
      void refreshKitPlan(draft.archetypeId);
    }
  }, [draft.archetypeId, plan.archetype, refreshKitPlan]);
  useEffect(() => {
    const held = timers.current;
    return () => held.forEach((id) => window.clearTimeout(id));
  }, []);

  const staff = editing
    ? {
        reason: draft.reason,
        onReason: (reason: string) => patch({ reason }),
      }
    : undefined;
  const { techniques } = plan;
  const chosen = plan.archetype?.options.find(
    (a) => a.id === draft.archetypeId
  );
  const archetypeId =
    draft.archetypeId ?? (plan.archetype ? null : plan.archetypeId);
  const open = techniques.openSlots;
  const stateOf = (slot: number, powerId?: string) =>
    techniques.bySlot[slot]?.find((s) => s.powerId === powerId);

  const effective: ISlotPick[] = techniques.current.map((t, i) =>
    draft.swaps[i] ? { slotLevel: t.slotLevel, ...draft.swaps[i] } : t
  );
  const fresh: (ISlotPick | null)[] = open.map((slotLevel, i) =>
    draft.picks[i] ? { slotLevel, ...draft.picks[i] } : null
  );
  const freshPicks = fresh.filter((p): p is ISlotPick => !!p);
  // As on the server: without Chi the repertoire may run out for a slot.
  const unfillable = (slot: number) =>
    !!techniques.noChi &&
    !(techniques.bySlot[slot] ?? []).some((state) => {
      const power = techniques.powers.find((p) => p.id === state.powerId);
      return (
        power &&
        !judgeTechnique(
          state,
          power,
          [...effective, ...freshPicks],
          [],
          draft.choices
        ).reasons.length
      );
    });
  const freshDone = open.every((slot, i) =>
    draft.picks[i]
      ? isWholePick(draft.picks[i], stateOf(slot, draft.picks[i]?.powerId))
      : unfillable(slot)
  );
  const nameOf = (pick: ISlotPick) => pickName(plan, pick);

  const attributeAfter = (key: AttributeKey) =>
    plan.attributes[key].total + (draft.points[key] ?? 0);
  const proficiency = plan.proficiency.to;
  const describe = (abbr: string) => {
    const key = (Object.keys(ATTRIBUTE_LABELS) as AttributeKey[]).find(
      (k) => ATTRIBUTE_LABELS[k][0] === abbr
    );
    return key && proficiency !== null
      ? `CD ${8 + proficiency + modifierOf(attributeAfter(key))} no nível ${plan.level}`
      : undefined;
  };

  const judged = (c: (typeof plan.choices)[number]) =>
    narrowChoice(
      judgeChoice(c, techniques, [...effective, ...freshPicks], draft.choices),
      draft.choices,
      !!staff
    );
  const inner = (
    chosen ? chosen.choices : plan.choices.filter((c) => c.archetypeId)
  ).map(judged);
  const general = plan.choices
    .filter((c) => !c.archetypeId)
    .map(judged)
    .filter((c) => staff || !isIdleChoice(c));
  const choiceDone = (c: (typeof inner)[number]) => {
    const takeable = c.freeText
      ? c.missing
      : c.options.filter((o) => !o.locked && !c.chosen.includes(o.id)).length;
    return (
      !c.waiting &&
      (draft.choices[c.setId]?.length ?? 0) >= Math.min(c.missing, takeable)
    );
  };
  const setChoice = (setId: string, next: string[]) => {
    // What was chosen within the old parent goes with it.
    const nested = new Set(
      plan.choices.filter((c) => c.within?.setId === setId).map((c) => c.setId)
    );
    patch({
      choices: {
        ...Object.fromEntries(
          Object.entries(draft.choices).filter(([id]) => !nested.has(id))
        ),
        [setId]: next,
      },
    });
  };
  const optionLabels = (c: (typeof inner)[number]) =>
    (draft.choices[c.setId] ?? [])
      .map((v) => c.options.find((o) => o.id === v)?.name.split(' / ')[0] ?? v)
      .join(', ');

  const pickArchetype = (id: string | null, defer: boolean) => {
    // Choices and swaps of another archetype do not carry over.
    const own = new Set(
      plan.archetype?.options.flatMap((a) => a.choices.map((c) => c.setId))
    );
    setDraft((prev) => ({
      ...prev,
      archetypeId: id,
      defer,
      swaps: {},
      picks: {},
      choices: Object.fromEntries(
        Object.entries(prev.choices).filter(([setId]) => !own.has(setId))
      ),
    }));
    void refreshKitPlan(id);
  };

  const universal = plan.universal;
  const points = Object.values(draft.points).reduce((a, b) => a + (b ?? 0), 0);
  const room = (Object.keys(plan.attributes) as AttributeKey[]).reduce(
    (sum, k) =>
      sum + Math.min(2, Math.max(0, ATTRIBUTE_CAP - plan.attributes[k].total)),
    0
  );
  const talentWant = Math.min(
    universal?.generalTalents ?? 0,
    universal?.talentOptions.filter((t) => t.ok).length ?? 0
  );
  const talentNames = draft.talents
    .map((k) => universal?.talentOptions.find((t) => t.key === k)?.name ?? k)
    .join(', ');
  const attrNames = Object.entries(draft.points)
    .map(([k, v]) => `${ATTRIBUTE_LABELS[k as AttributeKey][0]} +${v}`)
    .join(', ');

  const poolView = (
    id: IPoolView['id'],
    title: string,
    unit: string,
    pool: IKitPlanPool,
    attribute: AttributeKey,
    since: number
  ): IPoolView => {
    const mod = modifierOf(attributeAfter(attribute));
    return {
      id,
      title,
      unit,
      pool,
      mode: draft[id],
      attr: ATTRIBUTE_LABELS[attribute][0],
      mod,
      // A raised modifier counts for the levels already taken too.
      retro: (mod - pool.conMod) * Math.max(0, plan.level - since),
      since,
    };
  };
  const { mana } = plan;
  const pools: IPoolView[] = [
    poolView('hp', 'Vida', 'PV', plan.hp, 'con', 1),
    ...(plan.energy
      ? [
          {
            ...poolView(
              'energy',
              plan.energy.label,
              'PC',
              plan.energy,
              plan.energy.attribute ?? 'con',
              plan.energy.swap?.fromLevel ?? 1
            ),
            ...(plan.energy.swap
              ? {
                  earlier: {
                    attr: ATTRIBUTE_LABELS[plan.energy.swap.earlier][0],
                    mod: modifierOf(attributeAfter(plan.energy.swap.earlier)),
                    retro:
                      (modifierOf(attributeAfter(plan.energy.swap.earlier)) -
                        plan.energy.swap.earlierMod) *
                      (Math.min(plan.level, plan.energy.swap.fromLevel) - 1),
                    until: plan.energy.swap.fromLevel - 1,
                  },
                }
              : {}),
            source: chosen?.name,
          },
        ]
      : []),
    ...(mana
      ? [
          {
            ...poolView(
              'mana',
              mana.label,
              'MP',
              mana,
              mana.attribute,
              mana.fromLevel
            ),
            first: mana.first,
          },
        ]
      : []),
  ];
  const poolsTitle = poolNames(pools);
  const undecided = pools.filter((p) => poolGain(p) === null);
  const setMode = (id: IPoolView['id'], mode: 'fixed' | 'roll') =>
    patch({ [id]: mode });

  const doRoll = async (id: IPoolView['id']) => {
    setAsking(null);
    setStage({ pool: id, phase: 'tumble' });
    const result = await roll(id, id === 'hp' ? undefined : draft.archetypeId);
    if (!result) {
      setStage(null);
      return;
    }
    const wait = reducedMotion() ? 250 : 1500;
    sheetSounds.die(wait / 1000);
    timers.current.push(
      window.setTimeout(() => {
        setMode(id, 'roll');
        setStage({
          pool: id,
          phase: 'settled',
          result: result.result,
          rolledAt: result.at,
          rollId: result.rollId,
        });
      }, wait)
    );
  };

  const steps: IKitStep[] = [];
  const gains: [string, string][] = [
    ...plan.autoFeatures.map((f): [string, string] => [
      f.name,
      withoutPreamble(leadOf(f)),
    ]),
    ...(plan.archetype
      ? [['Arquétipo', 'Escolha o seu, ou decida depois'] as [string, string]]
      : []),
    ...(open.length
      ? [
          [
            'Técnica',
            count(open.length, 'vaga para preencher', 'vagas para preencher'),
          ] as [string, string],
        ]
      : []),
    ...general.map((c): [string, string] => [c.name, 'Uma escolha nova']),
    ...(universal?.attributePoints
      ? [
          ['Atributos', `Distribua ${universal.attributePoints} pontos`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(universal?.generalTalents
      ? [['Talento', 'Escolha além dos atributos'] as [string, string]]
      : []),
    ...(plan.proficiency.from !== null &&
    plan.proficiency.to !== null &&
    plan.proficiency.from !== plan.proficiency.to
      ? [
          [
            'Bônus de Proficiência',
            `+${plan.proficiency.from} → +${plan.proficiency.to}`,
          ] as [string, string],
        ]
      : []),
    ...(mana?.first
      ? [
          [
            mana.label,
            `Você passa a ter uma reserva de ${mana.label}, com ${ATTRIBUTE_LABELS[mana.attribute][0]}`,
          ] as [string, string],
        ]
      : []),
    [
      poolsTitle,
      pools.length > 1
        ? 'Rolar ou metade do dado, cada um'
        : 'Rolar ou metade do dado',
    ],
  ];
  steps.push({
    id: 'ganhos',
    title: 'Ganhos',
    desc: `Nível ${plan.level}`,
    done: true,
    optional: true,
    render: () => (
      <div className={`${lu.luContent} ${lu.luContent}--single`}>
        <div className={lu.luPane}>
          <div className={lu.luPaneHead}>
            <h3>O que o nível {plan.level} traz</h3>
          </div>
          <div className={lu.luGains}>
            {gains.map(([name, text]) => (
              <div key={name} className={lu.luGain}>
                <span className={lu.luGainKey}>{name}</span>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
  });

  if (plan.archetype) {
    const options = plan.archetype.options;
    steps.push({
      id: 'arc',
      title: 'Arquétipo',
      desc: draft.defer
        ? 'Decidir depois'
        : (chosen?.name ?? 'Escolher ou adiar'),
      done: editing || draft.defer || !!chosen,
      miss: 'Escolha o arquétipo ou marque decidir depois.',
      render: () => (
        <KitArchetypePicker
          options={options}
          value={draft.archetypeId}
          level={plan.level}
          staff={staff}
          defer={{
            checked: draft.defer,
            onToggle: () => pickArchetype(null, !draft.defer),
          }}
          onPick={(id) => pickArchetype(id, false)}
        />
      ),
    });
  }

  if (inner.length) {
    steps.push({
      id: 'int',
      title: 'Escolhas do arquétipo',
      desc: chosen?.name ?? inner.map((c) => c.name).join(', '),
      done: editing || inner.every(choiceDone),
      miss: 'Complete as escolhas do arquétipo.',
      render: () => (
        <KitInnerStep
          choices={inner}
          values={draft.choices}
          onChange={setChoice}
          powers={chosen?.abilities ?? plan.autoFeatures}
          describe={describe}
          staff={staff}
        />
      ),
    });
  }

  if (open.length) {
    const at = Math.min(slotAt, open.length - 1);
    const slot = open[at];
    steps.push({
      id: 'tec',
      title: open.length > 1 ? 'Técnicas' : 'Técnica',
      desc: freshPicks.map(nameOf).join(', ') || 'Escolher',
      done: editing || freshDone,
      miss: 'Escolha a técnica.',
      render: () => (
        <KitTechniquePicker
          key={at}
          slotLevel={slot}
          catalog={techniques.bySlot[slot] ?? []}
          powers={techniques.powers}
          value={draft.picks[at] ?? null}
          others={[...effective, ...freshPicks.filter((p) => p !== fresh[at])]}
          archetypeId={archetypeId}
          chosen={draft.choices}
          staff={staff}
          onChange={(pick) => {
            const picks = { ...draft.picks };
            if (pick) picks[at] = pick;
            else delete picks[at];
            patch({ picks });
            const next = open.findIndex((_, i) => i !== at && !picks[i]);
            if (pick && next >= 0) setSlotAt(next);
          }}
          head={
            <>
              <div className={lu.luPaneHead}>
                <h3>{open.length > 1 ? 'Técnicas' : 'Técnica'}</h3>
                <p>
                  Toque no nome para ler e no losango para escolher.
                  {open.length > 1 && ` São ${open.length} vagas.`}
                </p>
              </div>
              {open.length > 1 && (
                <div
                  className={handles.kfSlots}
                  role="group"
                  aria-label="Vagas de técnica"
                >
                  {open.map((s, i) => (
                    <button
                      key={i}
                      type="button"
                      className={handles.kfSlot}
                      aria-current={i === at ? 'true' : undefined}
                      onClick={() => setSlotAt(i)}
                    >
                      <small>Vaga do nível {s}</small>
                      <b>{fresh[i] ? nameOf(fresh[i]!) : 'Vazia'}</b>
                    </button>
                  ))}
                </div>
              )}
            </>
          }
        />
      ),
    });
  }

  for (const choice of general) {
    steps.push({
      id: `set-${choice.setId}`,
      title: choice.name,
      desc: optionLabels(choice) || 'Escolher',
      done: editing || choiceDone(choice),
      miss: `Escolha em ${choice.name}.`,
      render: () => (
        <div className={`${lu.luContent} ${lu.luContent}--single`}>
          <div className={lu.luPane}>
            <KitChoiceSets
              choices={[choice]}
              values={draft.choices}
              onChange={setChoice}
              powers={plan.autoFeatures}
              describe={describe}
              staff={staff}
            />
          </div>
        </div>
      ),
    });
  }

  if (universal?.attributePoints) {
    steps.push({
      id: 'attr',
      title: 'Atributos',
      desc: attrNames || `${universal.attributePoints} pontos`,
      done: editing || points === Math.min(universal.attributePoints, room),
      miss: `Distribua os ${universal.attributePoints} pontos de atributo.`,
      render: () => (
        <KitAttributes
          plan={plan}
          points={draft.points}
          onChange={(next) => patch({ points: next })}
        />
      ),
    });
  }
  if (universal?.generalTalents) {
    steps.push({
      id: 'tal',
      title: 'Talento',
      desc: talentNames || 'Escolher',
      done: editing || draft.talents.length === talentWant,
      miss: 'Escolha o talento.',
      render: () => (
        <KitTalents
          plan={plan}
          value={draft.talents}
          staff={staff}
          onChange={(next) => patch({ talents: next })}
        />
      ),
    });
  }

  const retraining =
    !!plan.archetype?.retrain &&
    !!draft.archetypeId &&
    techniques.current.length > 0;
  const swapCount = Object.keys(draft.swaps).length;
  if (retraining) {
    steps.push({
      id: 'retr',
      title: 'Retreinamento',
      desc: count(swapCount, 'troca', 'trocas'),
      done: true,
      optional: true,
      render: () => (
        <KitRetrain
          view={plan}
          archetypeId={draft.archetypeId!}
          swaps={draft.swaps}
          extra={freshPicks}
          chosen={draft.choices}
          staff={staff}
          onSwap={(index, pick) => {
            const swaps = { ...draft.swaps };
            if (pick) swaps[index] = pick;
            else delete swaps[index];
            patch({ swaps });
          }}
        />
      ),
    });
  }

  steps.push({
    id: 'vida',
    title: poolsTitle,
    desc:
      pools
        .map(poolGain)
        .filter((g) => g !== null)
        .map((g) => `+${g}`)
        .join(', ') || 'Rolar ou metade',
    done: !undecided.length,
    miss: `Decida ${poolNames(undecided).replace('Vida', 'a vida')} do nível.`,
    render: () => (
      <KitPools
        level={plan.level}
        pools={pools}
        editing={editing}
        onHalf={(id) => {
          setMode(id, 'fixed');
          sheetSounds.play('pick');
        }}
        onKeep={(id) => setMode(id, 'roll')}
        onRoll={(id) => {
          setAsking(id);
          sheetSounds.play('paperSlide');
        }}
      />
    ),
  });

  const payload = (): IKitSealChoices => ({
    techniques: freshPicks,
    ...(draft.archetypeId ? { archetypeId: draft.archetypeId } : {}),
    ...(retraining && swapCount
      ? {
          retrain: effective.map(({ slotLevel, powerId, option }) => ({
            slotLevel,
            powerId,
            ...(option ? { option } : {}),
          })),
        }
      : {}),
    // Only the sets on screen: a draft may hold leftovers of another archetype.
    choices: [...inner, ...general].flatMap((c) =>
      (draft.choices[c.setId] ?? []).map((optionId) => ({
        setId: c.setId,
        optionId,
      }))
    ),
    attributes: draft.points,
    talentKeys: draft.talents,
    hp: { mode: draft.hp! },
    ...(plan.energy ? { energy: { mode: draft.energy! } } : {}),
    // The first Mana level has no choice; an edit may keep the locked mode.
    ...(mana && !mana.first && draft.mana
      ? { mana: { mode: draft.mana } }
      : {}),
  });

  // Circles this level opens, for a class or an archetype that casts.
  const circlesOpened = () => {
    // An archetype that brings casting opens every circle up to this level.
    const own = chosen?.casting?.opensAt;
    const opensAt = own ?? player.classSheet?.casting?.opensAt;
    return (opensAt ?? []).flatMap((at, circle) =>
      (own ? at <= plan.level : at === plan.level) ? [circle] : []
    );
  };

  const review = (go: (id: string) => void) => {
    const circles = circlesOpened();
    const top = circles.at(-1);
    const spellsLine =
      top === undefined
        ? ''
        : `${
            circles.length === 1
              ? `${circleName(top)} ${top ? 'aberto' : 'abertos'}`
              : `Truques e ${circles.length > 2 ? `círculos até o ${top}º` : `${top}º círculo`} abertos`
          }. Aprenda pela aba Magias.`;
    const rows: [string, string, string][] = [];
    if (chosen) rows.push(['Arquétipo', chosen.name, 'arc']);
    else if (plan.archetype) {
      rows.push([
        'Arquétipo',
        'Decidir depois. Um aviso fica na ficha até você escolher.',
        'arc',
      ]);
    }
    for (const c of [...inner, ...general]) {
      const value = optionLabels(c);
      if (value) {
        rows.push([c.name, value, c.archetypeId ? 'int' : `set-${c.setId}`]);
      }
    }
    if (freshPicks.length) {
      rows.push(['Técnica', freshPicks.map(nameOf).join(', '), 'tec']);
    }
    if (attrNames) rows.push(['Atributos', attrNames, 'attr']);
    if (talentNames) rows.push(['Talento', talentNames, 'tal']);
    for (const p of pools) {
      const gain = poolGain(p);
      if (gain === null) continue;
      const past = [
        p.retro
          ? ` e ${formatModifier(p.retro)} ${p.unit} pela ${p.attr} nova`
          : '',
        p.pool.retro
          ? `, mais ${formatModifier(p.pool.retro)} ${p.unit} nos níveis já concluídos (arquétipo)`
          : '',
      ].join('');
      const max = p.pool.max + gain + p.retro + (p.pool.retro ?? 0);
      rows.push([
        p.title,
        `+${gain} ${p.unit}${past}${editing ? '' : `. Máximo ${max}`}`,
        'vida',
      ]);
    }
    if (retraining) {
      techniques.current.forEach((old, i) => {
        if (!draft.swaps[i]) return;
        rows.push([
          `Vaga do nível ${old.slotLevel}`,
          `${nameOf(old)} → ${nameOf(effective[i])}`,
          'retr',
        ]);
      });
    }
    return (
      <>
        {rows.map(([key, value, to]) => (
          <div key={`${key}-${value}`} className={lu.luReviewRow}>
            <span data-k>{key}</span>
            <span data-v>{value}</span>
            <button type="button" onClick={() => go(to)}>
              Mudar
            </button>
          </div>
        ))}
        {spellsLine && (
          <div className={lu.luReviewRow}>
            <span data-k>Magias</span>
            <span data-v>{spellsLine}</span>
          </div>
        )}
        {retraining && (
          <InlineNotice tone="info">
            <b>Depois de confirmar não dá para retreinar.</b>{' '}
            {swapCount
              ? 'As trocas acima são definitivas.'
              : 'Você não trocou nada: a chance se encerra mesmo assim.'}{' '}
            O arquétipo também não tem troca livre.
          </InlineNotice>
        )}
      </>
    );
  };

  const askedPool = asking ? pools.find((p) => p.id === asking) : undefined;
  const rolling = stage ? pools.find((p) => p.id === stage.pool) : undefined;
  const poolName = (p: IPoolView) =>
    p.id === 'hp'
      ? { name: 'vida', of: 'a vida', half: true }
      : {
          name: p.title,
          of: `${p.id === 'mana' ? 'a' : 'o'} ${p.title}`,
          half: true,
        };

  return (
    <KitFlow
      kicker={`${plan.playerName} · ${plan.className}${
        progress.pending > 1 && !editing
          ? ` · nível ${plan.level} de ${progress.earned}`
          : ''
      }`}
      title={
        <>
          {editing ? 'Editar o nível ' : 'Subir para o nível '}
          <span>{plan.level}</span>
        </>
      }
      label={`Subir para o nível ${plan.level}`}
      steps={steps}
      review={review}
      seal={{
        label: editing
          ? `Gravar nível ${plan.level}`
          : `Selar o nível ${plan.level}`,
        ...(retraining
          ? { back: { label: 'Rever retreinamento', step: 'retr' } }
          : {}),
        warnings:
          chosen && !editing ? (
            <>
              <li>
                <b>{chosen.name}</b> não tem troca livre.
              </li>
              {plan.archetype?.retrain && (
                <li>
                  <b>É a sua única chance de retreinar.</b>{' '}
                  {swapCount
                    ? `${count(swapCount, 'técnica será trocada', 'técnicas serão trocadas')}.`
                    : 'Você não trocou nenhuma técnica, e não dá para fazer isso depois.'}
                </li>
              )}
            </>
          ) : undefined,
      }}
      busy={busy}
      error={error}
      conflict={conflict}
      lost={planLost}
      onRefresh={() => void refreshKitPlan(draft.archetypeId)}
      onExit={close}
      onSeal={async () => {
        clearError();
        const ok = await seal(
          payload(),
          editing
            ? draft.reason.trim() || 'Escolhas editadas pelo admin'
            : undefined
        );
        if (ok) clear();
        return ok;
      }}
      blocked={!!asking || !!stage}
      overlay={
        <>
          {askedPool && (
            <RollAskDialog
              level={plan.level}
              die={askedPool.pool.die}
              pool={poolName(askedPool)}
              conMod={askedPool.mod}
              attr={askedPool.attr}
              fixed={askedPool.pool.fixed}
              onCancel={() => setAsking(null)}
              onFixed={() => {
                setMode(askedPool.id, 'fixed');
                setAsking(null);
                sheetSounds.play('pick');
              }}
              onRoll={() => void doRoll(askedPool.id)}
            />
          )}
          {stage && rolling && (
            <RollStage
              phase={stage.phase}
              die={rolling.pool.die}
              result={stage.result}
              conMod={rolling.mod}
              attr={rolling.attr}
              hpFrom={
                rolling.pool.max + rolling.retro + (rolling.pool.retro ?? 0)
              }
              pool={{
                unit: rolling.unit,
                noun: rolling.id === 'hp' ? 'vida' : rolling.title,
              }}
              rolledAt={stage.rolledAt}
              rollId={stage.rollId}
              onContinue={() => {
                setStage(null);
                sheetSounds.play('paperSlide');
              }}
            />
          )}
        </>
      }
    />
  );
};

/** The level-up of a class 2.0, over the sheet. */
const KitLevelUp = () => {
  const { kitPlan } = useLevelUp();
  if (!kitPlan) return null;
  return (
    <Inner
      key={`${kitPlan.level}-${kitPlan.sealed ? 'edit' : 'new'}`}
      plan={kitPlan}
    />
  );
};

export default KitLevelUp;
