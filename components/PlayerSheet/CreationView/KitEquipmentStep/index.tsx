'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { DECLINED_GRANT } from '@/lib/creationKit';
import { sheetSounds } from '@/lib/sheetSounds';
import type { IKitCreationView } from '@/services/kitCreation.service';
import { CheckIcon } from '../../../Icons';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { chosenItem, declinedGrant } from '../kit';
import { useStep } from '../useStep';

interface IProps {
  view: IKitCreationView;
}

const itemText = (item: { categoryName: string; twoHanded: boolean }) =>
  `${item.categoryName}${item.twoHanded ? ' · duas mãos' : ''}`;

/** Free starting equipment and the fixed Gil of a class 2.0. */
const KitEquipmentStep = ({ view }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data } = useStep();
  const picks = data.creation.kit;
  const [open, setOpen] = useState('');
  const { grants, extras } = view.equipment;

  const choose = (grantId: string, itemId: string) => {
    if (!creation.canEdit) return;
    creation.patch({
      creation: { kit: { equipment: { [grantId]: itemId } } },
    });
    sheetSounds.play(itemId ? 'pick' : 'unpick');
    // Moves on to the next one still open.
    const next = grants.find(
      (g) => g.id !== grantId && g.options.length && !picks?.equipment?.[g.id]
    );
    setOpen(itemId ? (next?.id ?? '') : grantId);
  };

  return (
    <div className={`${lu.luContent} ${lu.luContent}--single`}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Equipamento inicial</h3>
          <p>Tudo aqui é de graça e não sai do seu Gil.</p>
        </div>
        <ul className={handles.crEquip}>
          {grants.map((grant) => {
            const current = chosenItem(view, picks, grant.id);
            const declined = declinedGrant(view, picks, grant.id);
            const expanded = open === grant.id;
            const none = !grant.options.length && !grant.excluded.length;
            return (
              <li key={grant.id} className={handles.crEquipItem}>
                <button
                  type="button"
                  className={handles.crEquipHead}
                  aria-expanded={expanded}
                  disabled={none}
                  onClick={() => setOpen(expanded ? '' : grant.id)}
                >
                  <span>
                    <b>{grant.label}</b>
                    <small>
                      {current
                        ? `${current.name} · ${itemText(current)}`
                        : declined
                          ? 'Dispensada, sem compensação'
                          : none
                            ? 'O catálogo não tem item disponível, a staff acerta.'
                            : `Rank ${grant.tier}`}
                    </small>
                  </span>
                  {(current || declined) && <CheckIcon />}
                  {!none && (
                    <em>
                      {expanded
                        ? 'Fechar'
                        : current || declined
                          ? 'Trocar'
                          : 'Escolher'}
                    </em>
                  )}
                </button>
                {expanded && (
                  <div
                    className={lu.luChoices}
                    role="group"
                    aria-label={grant.label}
                  >
                    {grant.options.map((item) => {
                      const on = current?.itemId === item.itemId;
                      return (
                        <LevelUpChoice
                          key={item.itemId}
                          name={item.name}
                          description={itemText(item)}
                          selected={on}
                          onHover={() => {}}
                          onSelect={() =>
                            choose(grant.id, on ? '' : item.itemId)
                          }
                        />
                      );
                    })}
                    {grant.optional && (
                      <LevelUpChoice
                        name="Dispensar"
                        description="Sem Gil, item ou outra compensação"
                        selected={declined}
                        onHover={() => {}}
                        onSelect={() =>
                          choose(grant.id, declined ? '' : DECLINED_GRANT)
                        }
                      />
                    )}
                    {grant.excluded.map((item) => (
                      <LevelUpChoice
                        key={item.itemId}
                        name={item.name}
                        description={itemText(item)}
                        selected={false}
                        locked
                        reason={item.reason}
                        onHover={() => {}}
                        onSelect={() => {}}
                      />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
          {[
            ...extras.map((name) => [name, 'Já incluso']),
            [`${view.gil} Gil`, 'Valor inicial fixo, sem rolagem'],
          ].map(([name, note]) => (
            <li key={name} className={handles.crEquipItem}>
              <div className={handles.crEquipHead}>
                <span>
                  <b>{name}</b>
                  <small>{note}</small>
                </span>
                <CheckIcon />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default KitEquipmentStep;
