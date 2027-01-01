'use client';

import type { IKitSheetView } from '@/lib/classRules/sheetView';
import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import { useEditing } from '../EditingContext';
import KitArchetypeHandles from '../KitArchetype/handles';
import { droppedNotice, type IKitStaffDraft } from '../KitPickLayer/draft';
import KitReader from '../KitReader';
import { useLevelUp } from '../LevelUpContext';
import { useKitNotes } from '../KitNotesContext';
import KitDevotion from './KitDevotion';
import KitAbilitiesHandles from './handles';

interface IProps {
  sheet: IKitSheetView;
}

/** Stances and base class abilities; the rest stays in `AbilitiesPanel`. */
const KitAbilities = ({ sheet }: IProps) => {
  const handles = useCssHandles(KitAbilitiesHandles);
  const own = useCssHandles(KitArchetypeHandles);
  const { access, openPick } = useLevelUp();
  const { editable, read } = useEditing();
  const draft = editable ? read<IKitStaffDraft>('classPicks') : undefined;
  const preview = draft?.preview;
  const dropped = droppedNotice(draft);
  // A set the parent on screen offers nothing of is not listed.
  const levelSets = sheet.levelSets?.filter(({ values, within }) => {
    if (!within || values.length) return true;
    const parent = draft
      ? draft.choices?.filter((c) => c.setId === within.setId).at(-1)?.optionId
      : within.held;
    return !parent || within.offering.includes(parent);
  });
  // Only the owner and the staff receive notes.
  const due = useKitNotes()?.pendings.filter((p) => p.to === 'habilidades');
  return (
    <>
      {sheet.stances.length > 0 && (
        <section>
          <h3 className={handles.kitHeading}>
            Suas posturas <small>valores do nível {sheet.level}</small>
          </h3>
          <ul className={handles.kitStances}>
            {sheet.stances.map((stance) => (
              <li key={stance.id} className={handles.kitStance}>
                <span className={handles.kitStanceName}>{stance.name}</span>
                {stance.value && (
                  <b className={handles.kitStanceValue}>{stance.value}</b>
                )}
                {stance.note && (
                  <small className={handles.kitStanceNote}>{stance.note}</small>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {due?.map((pending) => (
        <p key={pending.text} className={handles.kitDue}>
          {pending.text}.{' '}
          {access.isOwner && pending.setId && (
            <LevelUpButton
              variant="primary"
              onClick={() =>
                openPick({ kind: 'choice', setId: pending.setId! })
              }
            >
              Escolher
            </LevelUpButton>
          )}
        </p>
      ))}
      {dropped && <InlineNotice tone="info">{dropped}</InlineNotice>}
      {editable && levelSets && (
        <dl className={own.kitChoices}>
          {levelSets.map((set) => {
            const changed = preview?.[`set:${set.id}`];
            return (
              <div key={set.id}>
                <dt>{set.name}</dt>
                <dd>
                  {changed !== undefined
                    ? `${changed || '—'} (não salvo)`
                    : set.values.map((v) => v.split(' / ')[0]).join(', ') ||
                      '—'}
                  <LevelUpButton
                    variant="ghost"
                    aria-label={`Trocar ${set.name}`}
                    onClick={() => openPick({ kind: 'choice', setId: set.id })}
                  >
                    Trocar
                  </LevelUpButton>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {sheet.devotion && (
        <KitDevotion devotion={sheet.devotion} faith={sheet.faith} />
      )}
      <KitReader
        label="Habilidades-base"
        rows={sheet.abilities.map((entry) => ({
          key: entry.key,
          level: entry.level,
          name: entry.name,
          lead: entry.unusable ?? entry.lead,
          has: !entry.unusable,
          off: !!entry.unusable,
          warn: !!entry.unusable,
          entry,
        }))}
      >
        {sheet.nextAbilities.length > 0 &&
          `Ainda por vir: ${sheet.nextAbilities
            .map((a) => `${a.name} (nível ${a.level})`)
            .join(', ')}.`}
      </KitReader>
    </>
  );
};

export default KitAbilities;
