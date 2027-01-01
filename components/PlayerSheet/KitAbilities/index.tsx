'use client';

import type { IKitSheetView } from '@/lib/classRules/sheetView';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../../LevelUpButton';
import { useEditing } from '../EditingContext';
import KitArchetypeHandles from '../KitArchetype/handles';
import type { IKitStaffDraft } from '../KitPickLayer/draft';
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
  const preview = editable
    ? read<IKitStaffDraft>('classPicks')?.preview
    : undefined;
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
      {editable && sheet.levelSets && (
        <dl className={own.kitChoices}>
          {sheet.levelSets.map((set) => {
            const draft = preview?.[`set:${set.id}`];
            return (
              <div key={set.id}>
                <dt>{set.name}</dt>
                <dd>
                  {draft !== undefined
                    ? `${draft || '—'} (não salvo)`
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
      {sheet.devotion && <KitDevotion devotion={sheet.devotion} />}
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
