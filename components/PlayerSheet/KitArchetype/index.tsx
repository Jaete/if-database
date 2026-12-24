'use client';

import { useState } from 'react';
import type { IKitSheetEntry, IKitSheetView } from '@/lib/classRules/sheetView';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../../LevelUpButton';
import { useEditing } from '../EditingContext';
import KitReader, { type IKitRow } from '../KitReader';
import type { IKitStaffDraft } from '../KitPickLayer/draft';
import { useKitNotes } from '../KitNotesContext';
import { useLevelUp } from '../LevelUpContext';
import KitArchetypeHandles from './handles';

interface IProps {
  sheet: IKitSheetView;
}

const rowOf = (entry: IKitSheetEntry, has: boolean): IKitRow => ({
  key: entry.key,
  level: entry.level,
  name: entry.name,
  cost: entry.cost,
  lead: entry.unusable ?? entry.lead,
  has: has && !entry.unusable,
  off: !!entry.unusable,
  warn: !!entry.unusable,
  entry,
});

/** The archetype of the sheet, and the way to take or change it. */
const KitArchetype = ({ sheet }: IProps) => {
  const handles = useCssHandles(KitArchetypeHandles);
  const notes = useKitNotes();
  const { access, openPick, openArchetype } = useLevelUp();
  const { editable, read } = useEditing();
  const drafted = editable
    ? read<IKitStaffDraft>('classPicks')?.archetypeName
    : undefined;
  const owns = access.isOwner && !!notes;
  const unsaved = drafted && (
    <p className={handles.kitDue}>
      Arquétipo novo: {drafted}. Salve a ficha para vê-lo aqui.
    </p>
  );
  const { archetype, archetypeLevel } = sheet;
  const [laterOpen, setLaterOpen] = useState(false);

  if (!archetype) {
    const early = archetypeLevel !== undefined && sheet.level < archetypeLevel;
    return (
      <div className={handles.kitNoArchetype}>
        <h3>Sem arquétipo</h3>
        <p>
          {early
            ? `O arquétipo é escolhido a partir do nível ${archetypeLevel}.`
            : access.isOwner
              ? `A escolha pode ficar para depois: tudo o que os níveis já teriam dado entra de uma vez.${
                  notes?.retrain
                    ? ' O seu retreinamento continua guardado.'
                    : ''
                }`
              : 'Ainda não escolheu o arquétipo.'}
        </p>
        {unsaved}
        {editable ? (
          <LevelUpButton onClick={() => openPick({ kind: 'archetype' })}>
            Definir arquétipo
          </LevelUpButton>
        ) : (
          owns &&
          !early && (
            <LevelUpButton variant="primary" onClick={openArchetype}>
              Escolher arquétipo
            </LevelUpButton>
          )
        )}
      </div>
    );
  }

  const missing = (id: string) => notes?.missing[id];
  const complete = (id: string) =>
    (editable || (owns && !!missing(id))) && (
      <LevelUpButton
        variant="ghost"
        onClick={() => openPick({ kind: 'choice', setId: id })}
      >
        {editable ? 'Trocar' : 'Escolher'}
      </LevelUpButton>
    );
  return (
    <>
      <div className={handles.kitBanner}>
        {archetype.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={handles.kitBannerImage}
            src={archetype.image.url}
            alt={archetype.image.alt}
          />
        )}
        <div className={handles.kitBannerText}>
          <h3 className={handles.kitBannerName}>{archetype.name}</h3>
          {archetype.roles.length > 0 && (
            <span className={handles.kitBannerRoles}>
              {archetype.roles.join(' · ')}
            </span>
          )}
        </div>
        {editable && (
          <LevelUpButton onClick={() => openPick({ kind: 'archetype' })}>
            Trocar arquétipo
          </LevelUpButton>
        )}
      </div>
      {unsaved}

      {(archetype.dc || archetype.sets.length > 0) && (
        <dl className={handles.kitChoices}>
          {archetype.dc && (
            <div>
              <dt>Dificuldade (CD)</dt>
              <dd>
                {archetype.dc}
                {archetype.dcSetId && missing(archetype.dcSetId) && (
                  <em className={handles.kitChoiceMissing}>
                    Falta {missing(archetype.dcSetId)}
                  </em>
                )}
                {archetype.dcSetId && complete(archetype.dcSetId)}
              </dd>
            </div>
          )}
          {archetype.sets.map((set) => (
            <div key={set.id}>
              <dt>{set.name}</dt>
              <dd>
                {set.values.map((v) => v.split(' / ')[0]).join(', ') || '—'}
                {missing(set.id) && (
                  <em className={handles.kitChoiceMissing}>
                    Falta {missing(set.id)}
                  </em>
                )}
                {complete(set.id)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <KitReader
        label={`Habilidades de ${archetype.name}`}
        rows={archetype.abilities.map((entry) => rowOf(entry, true))}
      />

      {archetype.later.length > 0 && (
        <details
          className={handles.kitLater}
          onToggle={(e) => setLaterOpen(e.currentTarget.open)}
        >
          <summary>
            Ainda por vir{' '}
            <span>
              {archetype.later.length === 1 ? 'nível' : 'níveis'}{' '}
              {archetype.later.map((e) => e.level).join(', ')}
            </span>
          </summary>
          {/* Unmounted when folded: no reading stays open out of sight. */}
          {laterOpen && (
            <div className={handles.kitLaterList}>
              <KitReader
                label="Ainda por vir"
                rows={archetype.later.map((entry) => rowOf(entry, false))}
              />
            </div>
          )}
        </details>
      )}
    </>
  );
};

export default KitArchetype;
