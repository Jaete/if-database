'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  dropUnoffered,
  judgeChoice,
  judgeTechnique,
  narrowChoice,
  type IDraftPick,
  type ISlotPick,
} from '@/lib/kitDraft';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import Spinner from '../../Spinner';
import KitTechniquePicker from '../KitTechniquePicker';
import KitArchetypePicker from '../KitArchetypePicker';
import KitChoiceSets from '../KitChoiceSets';
import Frame from '../KitLayerFrame';
import LevelUpViewHandles from '../LevelUpView/handles';
import { useEditing } from '../EditingContext';
import { useLevelUp, type TPickRequest } from '../LevelUpContext';
import {
  addReason,
  bySlot,
  droppedNotice,
  replaceAt,
  type IKitStaffDraft,
} from './draft';
import {
  useKitPicks,
  type IKitPending,
  type IKitStaffOptions,
} from './useKitPicks';
import KitFlowHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/kitFlow.scss';

const Waiting = ({ error, reload }: { error: string; reload: () => void }) => {
  const handles = useCssHandles(KitFlowHandles);
  return (
    <div className={handles.kfCenter}>
      {error ? (
        <>
          <InlineNotice tone="error">{error}</InlineNotice>
          <LevelUpButton variant="primary" onClick={reload}>
            Tentar de novo
          </LevelUpButton>
        </>
      ) : (
        <Spinner>Lendo a ficha…</Spinner>
      )}
    </div>
  );
};

/** The spell requests belong to KitSpellLayer. */
type TSheetPick = Exclude<TPickRequest, { kind: 'spells' | 'writeSpell' }>;

/** The owner fills what is open; it is written at once. */
const OwnerPick = ({ request }: { request: TSheetPick }) => {
  const { player, answerPicks, showNotice, close } = useLevelUp();
  const handles = useCssHandles(KitFlowHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const [failed, setFailed] = useState('');
  const [sending, setSending] = useState(false);
  const [values, setValues] = useState<Record<string, string[]>>({});
  const { data, error, reload } = useKitPicks<IKitPending>(
    String(player._id),
    false,
    null
  );

  const send = async (
    answers: Parameters<typeof answerPicks>[0],
    success = ''
  ) => {
    if (sending) return;
    setSending(true);
    const message = await answerPicks(answers);
    setSending(false);
    if (message === null) {
      showNotice(success);
      return close();
    }
    setFailed(message);
    reload();
  };

  const notice = failed && <InlineNotice tone="error">{failed}</InlineNotice>;

  if (request.kind === 'technique') {
    const slot = player.classSheet?.slots[request.slot];
    const level = slot?.slotLevel ?? 0;
    const title = `Vaga do nível ${level}`;
    if (!data) {
      return (
        <Frame title={title}>
          <Waiting error={error} reload={reload} />
        </Frame>
      );
    }
    return (
      <Frame title={title}>
        <KitTechniquePicker
          slotLevel={level}
          catalog={data.techniques.bySlot[level] ?? []}
          powers={data.techniques.powers}
          value={null}
          others={data.techniques.current}
          archetypeId={data.archetypeId}
          clearable={false}
          head={
            <>
              {notice}
              <p className={handles.kfMuted}>
                {sending
                  ? 'Gravando…'
                  : 'A técnica entra na ficha assim que for escolhida.'}
              </p>
            </>
          }
          onChange={(pick) => {
            if (!pick) return;
            const name = data.techniques.powers.find(
              (p) => p.id === pick.powerId
            )?.name;
            void send(
              { techniques: [{ slotLevel: level, ...pick }] },
              `${name ?? 'A técnica'} entrou na vaga do nível ${level}.`
            );
          }}
        />
      </Frame>
    );
  }

  const setId = request.kind === 'choice' ? request.setId : '';
  const choice = data?.choices.find((c) => c.setId === setId);
  const picked = values[setId] ?? [];
  return (
    <Frame title="Completar escolhas">
      {!data ? (
        <Waiting error={error} reload={reload} />
      ) : (
        <div className={`${lu.luContent} ${lu.luContent}--single`}>
          <div className={lu.luPane}>
            {notice}
            {choice ? (
              <>
                <KitChoiceSets
                  choices={[choice]}
                  values={values}
                  onChange={(id, next) => setValues({ [id]: next })}
                  powers={[]}
                />
                <LevelUpButton
                  variant="primary"
                  busy={sending}
                  disabled={!picked.length}
                  onClick={() =>
                    void send({
                      choices: picked.map((optionId) => ({ setId, optionId })),
                    })
                  }
                >
                  Confirmar
                </LevelUpButton>
              </>
            ) : (
              <p className={handles.kfMuted}>Essa escolha já foi feita.</p>
            )}
          </div>
        </div>
      )}
    </Frame>
  );
};

/** The staff changes anything; it goes to the draft, saved with the sheet. */
const StaffPick = ({ request }: { request: TSheetPick }) => {
  const { player, close } = useLevelUp();
  const { read, setField } = useEditing();
  const lu = useCssHandles(LevelUpViewHandles);
  const [reason, setReason] = useState('');
  const draftArchetype = read<{ slug?: string } | null>('archetype')?.slug;
  const { data, error, reload } = useKitPicks<IKitStaffOptions>(
    String(player._id),
    true,
    draftArchetype ?? null
  );
  const name = String(player.name);
  const staff = { reason, onReason: setReason };

  if (!data) {
    return (
      <Frame title={`Edição de ${name}`}>
        <Waiting error={error} reload={reload} />
      </Frame>
    );
  }

  const draft: IKitStaffDraft =
    read<IKitStaffDraft>('classPicks') ?? data.picks;
  const write = (next: IKitStaffDraft) => setField('classPicks', next);
  const marked: Record<string, string[]> = {};
  for (const { setId, optionId } of draft.choices ?? []) {
    marked[setId] = [...(marked[setId] ?? []), optionId];
  }
  const locked = (reasons: readonly string[], what: string) =>
    reasons.length && reason.trim()
      ? addReason(draft.reason, `${what}: ${reason.trim()}`)
      : draft.reason;

  if (request.kind === 'archetype') {
    return (
      <Frame title={`Arquétipo de ${name}`}>
        <KitArchetypePicker
          options={data.archetypes}
          value={data.archetypeId}
          level={data.level}
          staff={staff}
          onPick={(id) => {
            const option = data.archetypes.find((a) => a.id === id);
            setField('archetype', { slug: id });
            write({
              ...draft,
              archetypeChosenAtLevel: data.level,
              retrainClosed: true,
              archetypeName: option?.name,
              reason: locked(option?.reasons ?? [], option?.name ?? id),
            });
            close();
          }}
        />
      </Frame>
    );
  }

  if (request.kind === 'choice') {
    const found = data.choices.find((c) => c.setId === request.setId);
    const stored = draft.choices ?? [];
    const values: Record<string, string[]> = {
      [request.setId]: stored
        .filter((c) => c.setId === request.setId)
        .map((c) => c.optionId),
    };
    // A set within another follows the parent of the draft.
    const parent = found?.within?.setId;
    if (parent && marked[parent]) values[parent] = marked[parent];
    // Judged with the draft included: the reason typed follows these locks.
    const choice =
      found &&
      narrowChoice(
        judgeChoice(
          found,
          {
            openSlots: [],
            current: [],
            powers: data.powers,
            bySlot: data.bySlot,
          },
          draft.techniques ?? [],
          values
        ),
        values,
        true
      );
    const dropped = droppedNotice(draft);
    return (
      <Frame title={`Escolhas de ${name}`}>
        <div className={`${lu.luContent} ${lu.luContent}--single`}>
          <div className={lu.luPane}>
            {dropped && <InlineNotice tone="info">{dropped}</InlineNotice>}
            <KitChoiceSets
              choices={choice ? [choice] : []}
              values={values}
              powers={[]}
              staff={staff}
              onChange={(setId, next) => {
                const option = (id: string) =>
                  choice?.options.find((o) => o.id === id);
                const added = next
                  .filter((id) => !values[setId].includes(id))
                  .map(option)
                  .find((o) => o?.locked);
                const named = (id: string, set = choice) =>
                  set?.options.find((o) => o.id === id)?.name.split(' / ')[0] ??
                  id;
                const held = draft.techniques ?? [];
                const picked = [
                  ...stored.filter((c) => c.setId !== setId),
                  ...next.map((optionId) => ({ setId, optionId })),
                ];
                const kept =
                  next.at(-1) === values[setId].at(-1)
                    ? { choices: picked, techniques: held, dropped: [] }
                    : dropUnoffered(
                        setId,
                        next.at(-1),
                        data.choices,
                        data.bySlot,
                        { choices: picked, techniques: held }
                      );
                const preview: Record<string, string> = {
                  ...draft.preview,
                  [`set:${setId}`]: next.map((id) => named(id)).join(', '),
                };
                for (const child of data.choices) {
                  if (child.within?.setId !== setId) continue;
                  const left = kept.choices.filter(
                    (c) => c.setId === child.setId
                  );
                  if (
                    left.length ===
                    picked.filter((c) => c.setId === child.setId).length
                  ) {
                    continue;
                  }
                  preview[`set:${child.setId}`] = left
                    .map((c) => named(c.optionId, child))
                    .join(', ');
                }
                bySlot(data.slots, held).forEach((t, i) => {
                  if (t && !kept.techniques.includes(t)) {
                    preview[`v${i}`] = 'Vaga em aberto';
                  }
                });
                write({
                  ...draft,
                  choices: kept.choices,
                  techniques: kept.techniques,
                  preview,
                  dropped: [...(draft.dropped ?? []), ...kept.dropped],
                  reason: locked(
                    added?.reason ? [added.reason] : [],
                    added?.name ?? ''
                  ),
                });
              }}
            />
            <LevelUpButton variant="primary" onClick={close}>
              Pronto
            </LevelUpButton>
          </div>
        </div>
      </Frame>
    );
  }

  const placed = bySlot(data.slots, draft.techniques ?? []);
  const level = data.slots[request.slot];
  const current = placed[request.slot];
  const others = placed.filter(
    (t, i): t is NonNullable<typeof t> => i !== request.slot && !!t
  ) as ISlotPick[];
  const put = (pick: IDraftPick | null) => {
    const state = data.bySlot[level]?.find((s) => s.powerId === pick?.powerId);
    const power = data.powers.find((p) => p.id === pick?.powerId);
    // As the picker judged it, the draft included.
    const judged =
      state && power
        ? judgeTechnique(state, power, others, current ? [current] : [], marked)
        : null;
    const option = judged?.options?.find((o) => o.id === pick?.option);
    const label = pick
      ? `${power?.name ?? pick.powerId}${
          pick.option ? `: ${option?.name.split(' / ')[0] ?? pick.option}` : ''
        }`
      : 'Vaga em aberto';
    write({
      ...draft,
      techniques: replaceAt(
        data.slots,
        draft.techniques ?? [],
        request.slot,
        pick ? { slotLevel: level, ...pick, acquiredAtLevel: level } : undefined
      ),
      preview: { ...draft.preview, [`v${request.slot}`]: label },
      reason: pick
        ? locked(
            [
              ...(judged?.reasons ?? []),
              ...(option?.locked && option.reason ? [option.reason] : []),
            ],
            label
          )
        : draft.reason,
    });
    close();
  };

  return (
    <Frame title={`Vaga do nível ${level}`}>
      <KitTechniquePicker
        slotLevel={level}
        catalog={data.bySlot[level] ?? []}
        powers={data.powers}
        value={current ?? null}
        others={others}
        freed={current ? [current] : []}
        chosen={marked}
        archetypeId={data.archetypeId}
        staff={staff}
        onChange={put}
      />
    </Frame>
  );
};

/** One choice over the sheet, for its owner or for the staff edit. */
const KitPickLayer = () => {
  const { pickRequest } = useLevelUp();
  const { editable } = useEditing();
  if (
    !pickRequest ||
    pickRequest.kind === 'spells' ||
    pickRequest.kind === 'writeSpell'
  ) {
    return null;
  }
  return editable ? (
    <StaffPick request={pickRequest} />
  ) : (
    <OwnerPick request={pickRequest} />
  );
};

export default KitPickLayer;
