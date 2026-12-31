'use client';

import { PROFILE_AXES } from '@/lib/classView/screen';
import type { IClassViewArchetype } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../../useClassScreen';
import ClassDescription from '../../../ClassDescription';
import ProfileBar from '../../../ProfileBar';
import ChoiceTag from '../../../ChoiceTag';
import EditTools from '../../EditTools';
import ScreenHandles from '../../handles';
import StageHandles from './handles';

interface IProps {
  screen: IScreen;
  archetype: IClassViewArchetype;
}

/** Who the archetype is: name, the way to take it and its text. */
const Stage = ({ screen, archetype: a }: IProps) => {
  const handles = useCssHandles(StageHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, edit, choice } = screen;
  const at = view.archetypes.indexOf(a);
  const chosen =
    choice &&
    (choice.draftSlug === a.id ||
      (!choice.draftSlug && choice.currentSlug === a.id));
  const primary = `${shared.csBtn} ${applyModifiers(shared.csBtn, 'primary')}`;
  const pencil = (target: string, fields: string[], name: string) =>
    edit?.fields && (
      <EditTools
        name={name}
        onEdit={() => edit.fields!(target, fields, name)}
      />
    );

  const action = () => {
    if (choice) {
      return (
        <button
          type="button"
          className={primary}
          disabled={chosen}
          onClick={() => choice.onPick(a.id)}
        >
          {chosen ? 'Arquétipo escolhido' : 'Escolher este arquétipo'}
        </button>
      );
    }
    if (screen.arc !== a.id) {
      return (
        <button
          type="button"
          className={primary}
          onClick={() => {
            screen.setArc(a.id);
            screen.notify(
              `${a.name} marcado. Níveis, Habilidades e Técnicas já mostram as dele.`
            );
          }}
        >
          {screen.sheets.length
            ? 'Simular com este arquétipo'
            : `Usar no meu ${view.header.name}`}
        </button>
      );
    }
    if (!screen.manual) {
      return <p>Este é o arquétipo da sua ficha.</p>;
    }
    return (
      <button
        type="button"
        className={shared.csBtn}
        onClick={() => screen.setArc('')}
      >
        {screen.sheets.length
          ? 'Tirar da simulação'
          : `Tirar do meu ${view.header.name}`}
      </button>
    );
  };

  return (
    <>
      <div className={handles.csStageHead} data-hd={a.name}>
        <h3 className={handles.csStageName}>{a.name}</h3>
        {choice?.currentSlug === a.id && (
          <ChoiceTag kind="current">Atual</ChoiceTag>
        )}
        {choice?.draftSlug === a.id && choice.currentSlug !== a.id && (
          <ChoiceTag kind="chosen">Escolhido</ChoiceTag>
        )}
        {edit && (
          <EditTools
            name={a.name}
            onEdit={() => edit.archetype(at)}
            onRemove={edit.removeArchetype && (() => edit.removeArchetype!(at))}
          />
        )}
        {action()}
      </div>
      {a.roles.length > 0 && (
        <p className={handles.csStageRoles}>{a.roles.join(', ')}</p>
      )}
      {a.quote && <q className={handles.csStageQuote}>{a.quote}</q>}
      {a.profile && (
        <div className={handles.csProfile}>
          {PROFILE_AXES.map(([key, label]) => (
            <div key={key}>
              <span aria-hidden="true">{label}</span>
              <ProfileBar label={label} value={a.profile![key]} />
            </div>
          ))}
        </div>
      )}
      {a.profileNote && <p className={shared.csNote}>{a.profileNote}</p>}
      {pencil(
        `archetype:${a.id}`,
        ['profile', 'profileNote'],
        `barras de ${a.name}`
      )}
      <ClassDescription
        text={a.description.join('\n\n')}
        staff={!!view.staff}
      />
      <div className={handles.csStageMeta}>
        {a.requirementText && (
          <p>
            <b>Requisito:</b> {a.requirementText}
          </p>
        )}
        {a.dc && (
          <p>
            <b>CD:</b> {a.dc}
          </p>
        )}
        {pencil(
          `archetype:${a.id}`,
          ['requirement', 'dc'],
          `requisito e CD de ${a.name}`
        )}
      </div>
      {a.staff && (a.staff.pending.length > 0 || a.staff.notes?.length) ? (
        <p className={shared.csPend}>
          <b>Pendente:</b>{' '}
          {[...a.staff.pending, ...(a.staff.notes ?? [])].join(' ')}
        </p>
      ) : null}
    </>
  );
};

export default Stage;
