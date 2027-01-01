'use client';

import { useState } from 'react';
import type ISpell from '@/db/spells/spell.d';
import type {
  IPlayerSpell,
  IPlayerSpellLevel,
  IPlayerSpellRef,
} from '@/db/citizens/citizen';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { whyNotLearn } from '@/lib/classRules/casting';
import { sheetSounds } from '@/lib/sheetSounds';
import { useCssHandles } from '@/hooks/useCssHandles';
import ConfirmModal from '../../ConfirmModal';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import Spinner from '../../Spinner';
import KitLayerFrame from '../KitLayerFrame';
import KitFlowHandles from '../KitFlow/handles';
import { useEditing } from '../EditingContext';
import { useLevelUp } from '../LevelUpContext';
import {
  LEVELS_PATH,
  REASON_PATH,
  REFS_PATH,
  knownSpells,
} from '../kitSpellsModel';
import { useGrimoire } from '../useGrimoire';
import Pick from './Pick';
import Write from './Write';
import KitSpellLayerHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/kitFlow.scss';
import '@/styles/components/kitSpells.scss';

/** Learn (owner) or add (staff draft) a spell over the sheet. */
const KitSpellLayer = () => {
  const handles = useCssHandles(KitSpellLayerHandles);
  const flow = useCssHandles(KitFlowHandles);
  const { player, pickRequest, close, absorb, showNotice } = useLevelUp();
  const { editable, objects, read, setField } = useEditing();
  const { spells, failed, reload } = useGrimoire(true);
  const [confirming, setConfirming] = useState<ISpell | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const casting = player.classSheet?.casting;
  if (!casting) return null;
  const refs = objects<IPlayerSpellRef>(REFS_PATH);
  const levels = objects<IPlayerSpellLevel>(LEVELS_PATH);
  const held = knownSpells(refs, levels, spells ?? []);
  const known = new Set(held.flatMap((k) => k.spellId ?? []));
  const limits = {
    level: player.classSheet?.level ?? 1,
    opensAt: casting.opensAt,
    only: casting.only,
    classId: casting.classId,
    archetype: casting.archetype,
    granted: casting.granted,
    budget: casting.budget,
    held: held.map((k) => k.circle),
  };
  const name = String(player.name);

  const keepReason = (what: string, reason: string) => {
    if (!reason) return;
    const before = read<string>(REASON_PATH);
    setField(
      REASON_PATH,
      [before, `${what}: ${reason}`].filter(Boolean).join(' · ')
    );
  };

  const write = (circle: number, spell: IPlayerSpell, reason: string) => {
    const has = levels.some((l) => l.level === circle);
    setField(
      LEVELS_PATH,
      (has
        ? levels
        : [...levels, { level: circle, slotsTotal: 0, slotsUsed: 0 }]
      )
        .map((l) =>
          l.level === circle
            ? { ...l, spells: [...(l.spells ?? []), spell] }
            : l
        )
        .sort((a, b) => a.level - b.level)
    );
    keepReason(spell.name, reason);
    close();
  };

  const learn = async (spell: ISpell) => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch(
        `/api/embed/players/${String(player._id)}/spells`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spellId: String(spell._id) }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        player?: IPublicPlayer;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error);
      absorb({ player: data.player });
      sheetSounds.play('pick');
      showNotice(`${spell.name} agora é uma magia conhecida.`);
      close();
    } catch (e) {
      setError((e instanceof Error && e.message) || 'Não deu para aprender.');
      setSending(false);
    }
  };

  const take = (spell: ISpell, reason: string) => {
    if (!editable) return setConfirming(spell);
    setField(REFS_PATH, [
      ...refs,
      { spellId: String(spell._id), prepared: true },
    ]);
    keepReason(spell.name, reason);
    close();
  };

  const writing = editable && pickRequest?.kind === 'writeSpell';
  const title = writing
    ? `Escrever magia para ${name}`
    : editable
      ? `Adicionar magia a ${name}`
      : 'Aprender magia';

  return (
    <KitLayerFrame title={title}>
      {writing ? (
        <Write
          opensAt={casting.opensAt}
          referenceCosts={casting.referenceCosts}
          whyNot={(circle) =>
            whyNotLearn({ circle, protection: true, byHand: true }, limits)
          }
          onCancel={close}
          onAdd={write}
        />
      ) : !spells ? (
        <div className={flow.kfCenter}>
          {failed ? (
            <>
              <InlineNotice tone="error">
                Não deu para abrir o grimório.
              </InlineNotice>
              <LevelUpButton variant="primary" onClick={reload}>
                Tentar de novo
              </LevelUpButton>
            </>
          ) : (
            <Spinner>Abrindo o grimório…</Spinner>
          )}
        </div>
      ) : (
        <>
          {error && (
            <div className={handles.kspFoot}>
              <InlineNotice tone="error">{error}</InlineNotice>
            </div>
          )}
          <Pick
            spells={spells}
            limits={limits}
            known={known}
            staff={editable}
            busy={sending}
            onTake={take}
          />
        </>
      )}
      <ConfirmModal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && void learn(confirming)}
        title={`Aprender ${confirming?.name ?? ''}?`}
        message="Ela entra nas suas magias conhecidas. Depois, só a staff pode remover."
        confirmLabel="Aprender"
        cancelLabel="Rever"
        variant="primary"
      />
    </KitLayerFrame>
  );
};

export default KitSpellLayer;
