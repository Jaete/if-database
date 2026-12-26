'use client';

import type { IKitSheetSlot, IKitSheetView } from '@/lib/classRules/sheetView';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../../LevelUpButton';
import { useEditing } from '../EditingContext';
import KitReader, { type IKitRow } from '../KitReader';
import type { IKitStaffDraft } from '../KitPickLayer/draft';
import { useKitNotes } from '../KitNotesContext';
import { useLevelUp } from '../LevelUpContext';
import KitTechniquesHandles from './handles';

interface IProps {
  sheet: IKitSheetView;
}

const KitTechniques = ({ sheet }: IProps) => {
  const handles = useCssHandles(KitTechniquesHandles);
  const notes = useKitNotes();
  const { access, openPick } = useLevelUp();
  const { editable, read } = useEditing();
  const preview = editable
    ? read<IKitStaffDraft>('classPicks')?.preview
    : undefined;
  // Visitors see what the character knows, never what is left to pick.
  const sees = access.isOwner || access.isStaff;

  const rowOf = (slot: IKitSheetSlot): IKitRow | null => {
    const base = { key: slot.key, level: slot.slotLevel };
    const { entry } = slot;
    switch (slot.state) {
      case 'empty':
        return sees
          ? {
              ...base,
              name: 'Vaga em aberto',
              off: true,
              lead: 'Técnica ainda por escolher.',
            }
          : null;
      case 'gone':
        return {
          ...base,
          name: 'Técnica indisponível',
          tag: 'Fora da classe',
          off: true,
          warn: true,
          lead: sees
            ? 'Saiu da classe. Escolha a substituta.'
            : 'Saiu da classe.',
        };
      case 'foreign':
        return {
          ...base,
          name: 'Técnica indisponível',
          tag: 'Outro arquétipo',
          off: true,
          warn: true,
          lead: 'Pertence a outro arquétipo.',
        };
      default: {
        if (!entry) return null;
        const note = notes?.staff?.slots[slot.key];
        return {
          ...base,
          name: entry.name,
          cost: entry.cost,
          has: !entry.unusable && !entry.waiting,
          off: !!(entry.unusable || entry.waiting),
          warn: !!entry.unusable,
          lead: entry.unusable ?? entry.waiting ?? entry.lead,
          tag: note ? 'Fora da regra' : undefined,
          note,
          entry,
        };
      }
    }
  };
  // The owner fills what is open or what left the class; the staff, anything.
  const owns = access.isOwner && !!notes;
  const open = !!notes?.pendings.some((p) => p.to === 'tecnicas');
  const actionOf = (slot: IKitSheetSlot, index: number) => {
    const label = editable
      ? slot.state === 'empty'
        ? 'Escolher'
        : 'Trocar'
      : owns && slot.state === 'empty' && open
        ? 'Escolher'
        : owns && slot.state === 'gone'
          ? 'Trocar'
          : '';
    return label ? (
      <LevelUpButton
        variant={editable ? 'secondary' : 'primary'}
        aria-label={`${label} a técnica da vaga do nível ${slot.slotLevel}`}
        onClick={() => openPick({ kind: 'technique', slot: index })}
      >
        {label}
      </LevelUpButton>
    ) : undefined;
  };
  const rows = sheet.slots.flatMap((slot, i) => {
    const row = rowOf(slot);
    if (!row) return [];
    const draft = preview?.[slot.key];
    return [
      {
        ...row,
        ...(draft
          ? {
              name: draft,
              tag: 'Não salvo',
              lead: 'Salve a ficha para ver o texto.',
              off: false,
              warn: false,
              entry: undefined,
              note: undefined,
            }
          : {}),
        action: actionOf(slot, i),
      },
    ];
  });

  if (sheet.slots.length === 0) {
    return (
      <p className={handles.kitTechNote}>
        Ainda não há vaga de técnica neste nível.
      </p>
    );
  }
  return (
    <>
      <p className={handles.kitTechNote}>O número é o nível da vaga.</p>
      <KitReader rows={rows} label="Técnicas">
        {sheet.nextSlotLevel && `Próxima vaga no nível ${sheet.nextSlotLevel}.`}
      </KitReader>
    </>
  );
};

export default KitTechniques;
