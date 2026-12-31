'use client';

import { rulesText } from '@/lib/classView/pages';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import GameText from '../../GameText';
import EditTools from '../EditTools';
import Folio from '../Folio';
import ScreenHandles from '../handles';
import RulesHandles from './handles';
import '@/styles/components/classRules.scss';

interface IProps {
  screen: IScreen;
}

/** "Regras": the stances and everything that holds for the whole class. */
const Rules = ({ screen }: IProps) => {
  const handles = useCssHandles(RulesHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit } = screen;
  const staffNotes = view.stances.flatMap((s) => s.staff?.pending ?? []);
  const stanceUsers = (stance: string) =>
    items.filter((i) => i.power.tags.includes(`Postura ${stance}`)).length;

  const pencil = (target: string, fields: string[], name: string) =>
    edit?.fields && (
      <EditTools
        name={name}
        onEdit={() => edit.fields!(target, fields, name)}
      />
    );

  return (
    <>
      <div className={shared.csHead}>
        <div>
          <h2>Regras</h2>
          <p>Valem para todo {view.header.name}. Leia antes de jogar.</p>
        </div>
        {pencil('class', ['rules'], 'regras da classe')}
      </div>
      <Folio min={350} className={handles.csRules}>
        {view.stances.length > 0 && (
          <section>
            <h3>Posturas</h3>
            {view.stances.map((s) => (
              <div key={s.id} className={handles.csRulesStance}>
                <h4>
                  {s.name}{' '}
                  {pencil(`stance:${s.id}`, ['name', 'summary'], s.name)}
                </h4>
                <GameText text={s.summary} staff={!!view.staff} />
                {stanceUsers(s.name) > 0 && (
                  <button
                    type="button"
                    className={shared.csLink}
                    onClick={() =>
                      screen.showCatalog('busca', { tag: `Postura ${s.name}` })
                    }
                  >
                    {stanceUsers(s.name) === 1
                      ? '1 habilidade pede'
                      : `${stanceUsers(s.name)} habilidades pedem`}{' '}
                    esta postura
                  </button>
                )}
              </div>
            ))}
            {view.stanceSwitch && (
              <div className={handles.csRulesStance}>
                <h4>
                  Trocar de postura{' '}
                  {pencil('class', ['stanceSwitch'], 'troca de postura')}
                </h4>
                <GameText text={view.stanceSwitch.text} staff={!!view.staff} />
              </div>
            )}
            {staffNotes.length > 0 && (
              <p className={shared.csPend}>
                <b>Pendente:</b> {[...new Set(staffNotes)].join(' ')}
              </p>
            )}
          </section>
        )}
        <GameText text={rulesText(view)} staff={!!view.staff} />
        {!view.sharedRules.length && !view.stances.length && (
          <p className={shared.csEmpty}>Nenhuma regra geral ainda.</p>
        )}
      </Folio>
    </>
  );
};

export default Rules;
