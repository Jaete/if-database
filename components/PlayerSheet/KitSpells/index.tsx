'use client';

import { useContext, useState } from 'react';
import type { IPlayerSpellLevel, IPlayerSpellRef } from '@/db/citizens/citizen';
import type { IKitSheetCasting } from '@/lib/classRules/sheetView';
import {
  circleName,
  grantOrigins,
  isCircleOpen,
  isOnClassList,
  whyNotLearn,
  type IListedSpell,
} from '@/lib/classRules/casting';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { CloseIcon, LockIcon } from '../../Icons';
import LevelUpButton from '../../LevelUpButton';
import { useEditing } from '../EditingContext';
import { useLevelUp } from '../LevelUpContext';
import { PanelHiddenContext } from '../PanelHiddenContext';
import Cast from './Cast';
import Reading from '../SpellReading';
import {
  LEVELS_PATH,
  REFS_PATH,
  costText,
  knownSpells,
  metaOf,
  type IKnownSpell,
} from '../kitSpellsModel';
import { useGrimoire } from '../useGrimoire';
import KitSpellsHandles from '../kitSpellsHandles';
import '@/styles/components/kitSpells.scss';
import '@/styles/components/levelUp.scss';

interface IProps {
  casting: IKitSheetCasting;
}

/** The "Magias" tab of a class 2.0 that casts: known spells. */
const KitSpells = ({ casting }: IProps) => {
  const handles = useCssHandles(KitSpellsHandles);
  const { editable, objects, setField } = useEditing();
  const { access, openPick, player } = useLevelUp();
  const hidden = useContext(PanelHiddenContext);
  const [openKey, setOpenKey] = useState('');
  if (hidden && openKey) setOpenKey('');

  const owner =
    access.isOwner && (!player.status || player.status === 'approved');
  const refs = objects<IPlayerSpellRef>(REFS_PATH);
  const levels = objects<IPlayerSpellLevel>(LEVELS_PATH);
  // Only who may add needs the grimoire.
  const grimoire = useGrimoire((owner || editable) && !hidden);
  const known = knownSpells(refs, levels, grimoire.spells ?? []);
  // Circle and list only: the room left never faults what is already known.
  const limits = {
    level: player.classSheet?.level ?? 1,
    opensAt: casting.opensAt,
    only: casting.only,
    classId: casting.classId,
    archetype: casting.archetype,
    granted: casting.granted,
  };
  const { budget } = casting;
  const full = !!budget && known.length >= budget.total;

  const open = known.find((k) => k.key === openKey);
  useEscapeLayer(!!open, () => setOpenKey(''));

  const outside = (k: IKnownSpell) =>
    access.isStaff
      ? whyNotLearn(
          {
            circle: k.circle,
            protection: k.spellId ? k.spell.protection : true,
            slug: k.spell.slug,
            classIds: (k.spell as IListedSpell).classIds,
            access: (k.spell as IListedSpell).access,
            byHand: !k.spellId,
          },
          limits
        )
      : '';

  const metaLine = (k: IKnownSpell) =>
    [metaOf(k.spell), ...grantOrigins(k.spell, limits)]
      .filter(Boolean)
      .join(' · ');

  const remove = (k: IKnownSpell) => {
    if (openKey === k.key) setOpenKey('');
    if (k.spellId) {
      setField(
        REFS_PATH,
        refs.filter((r) => String(r.spellId) !== k.spellId)
      );
    } else {
      setField(
        LEVELS_PATH,
        levels.map((l) =>
          l.level === k.circle
            ? { ...l, spells: (l.spells ?? []).filter((_, i) => i !== k.at) }
            : l
        )
      );
    }
  };

  // The catalog holds nothing the owner could learn.
  const empty =
    !editable &&
    !!grimoire.spells &&
    (casting.only === 'protection'
      ? !grimoire.spells.some((s) => s.protection)
      : !!casting.classId &&
        !grimoire.spells.some((s) => isOnClassList(s, limits)));

  const actions = editable ? (
    <div className={handles.ksActs}>
      <LevelUpButton
        variant="ghost"
        onClick={() => openPick({ kind: 'writeSpell' })}
      >
        Escrever à mão
      </LevelUpButton>
      <LevelUpButton
        variant="primary"
        onClick={() => openPick({ kind: 'spells' })}
      >
        Adicionar magia
      </LevelUpButton>
    </div>
  ) : (
    owner && (
      <div className={handles.ksActs}>
        <LevelUpButton
          variant="primary"
          disabled={empty || full}
          onClick={() => openPick({ kind: 'spells' })}
        >
          Aprender magia
        </LevelUpButton>
      </div>
    )
  );

  const row = (k: IKnownSpell) => (
    <li
      key={k.key}
      className={handles.ksRow}
      data-on={k.key === openKey || undefined}
    >
      <button
        type="button"
        className={handles.ksRowName}
        aria-expanded={k.key === openKey}
        onClick={() => setOpenKey(k.key === openKey ? '' : k.key)}
      >
        <b className={handles.ksRowTitle}>{k.spell.name}</b>
        {metaLine(k) && (
          <span className={handles.ksRowMeta}>{metaLine(k)}</span>
        )}
        {outside(k) && <em className={handles.ksTag}>Fora da regra</em>}
      </button>
      <span
        className={`${handles.ksCost}${
          k.spell.mpCost ? '' : ` ${applyModifiers(handles.ksCost, 'none')}`
        }`}
      >
        {costText(k.spell.mpCost)}
      </span>
      {editable && (
        <button
          type="button"
          className={handles.ksRemove}
          onClick={() => remove(k)}
          aria-label={`Remover ${k.spell.name}`}
        >
          <CloseIcon />
        </button>
      )}
    </li>
  );

  const circles = Math.max(
    casting.opensAt.length,
    ...known.map((k) => k.circle + 1)
  );

  return (
    <div className={handles.ksRoot}>
      <Cast casting={casting} player={player} />

      {known.length > 0 && (
        <div className={handles.ksTop}>
          <p className={handles.ksText}>
            {casting.only === 'protection'
              ? 'Só magias de Proteção, aprendidas uma a uma, sem limite de quantidade.'
              : budget
                ? `${known.length} de ${budget.total} magias conhecidas neste nível.`
                : 'Magias aprendidas uma a uma, sem limite de quantidade.'}
          </p>
          {actions}
        </div>
      )}

      <div
        className={`${handles.ksRead}${
          open ? ` ${applyModifiers(handles.ksRead, 'open')}` : ''
        }`}
      >
        <div className={handles.ksList}>
          {known.length === 0 && (
            <div className={handles.ksEmpty}>
              <h3>Nenhuma magia aprendida</h3>
              <p>
                {casting.only === 'protection'
                  ? empty && owner
                    ? 'O catálogo ainda não tem magias de Proteção, as únicas que este arquétipo aprende. Quando elas entrarem, você aprende por aqui.'
                    : owner
                      ? 'O arquétipo abre os círculos, mas não dá magias. Aprenda a primeira entre as de Proteção.'
                      : 'Este personagem ainda não aprendeu magias de Proteção.'
                  : empty && owner
                    ? 'O catálogo ainda não tem magias publicadas desta classe. Quando elas entrarem, você aprende por aqui.'
                    : owner
                      ? `Aprenda as magias da sua classe${budget ? `, até ${budget.total} neste nível` : ''}.`
                      : 'Este personagem ainda não aprendeu magias.'}
              </p>
              {actions}
            </div>
          )}
          {Array.from({ length: circles }, (_, circle) => {
            const list = known.filter((k) => k.circle === circle);
            const isOpen = isCircleOpen(circle, limits);
            const opens = casting.opensAt[circle];
            const later =
              opens === undefined
                ? 'Fora do arquétipo'
                : `Abre no nível ${opens}`;
            if (!list.length && (!isOpen || !known.length)) {
              return (
                <div
                  key={circle}
                  className={`${handles.ksBand}${
                    isOpen ? '' : ` ${applyModifiers(handles.ksBand, 'locked')}`
                  }`}
                >
                  {!isOpen && <LockIcon />}
                  <b className={handles.ksBandName}>{circleName(circle)}</b>
                  <span className={handles.ksBandNote}>
                    {isOpen ? 'Aberto' : later}
                  </span>
                </div>
              );
            }
            return (
              <section
                key={circle}
                className={handles.ksCircle}
                aria-label={circleName(circle)}
              >
                <div className={handles.ksCircleHead}>
                  <h3 className={handles.ksCircleTitle}>
                    {circleName(circle)}
                  </h3>
                  <span className={handles.ksCircleNote}>
                    {!isOpen
                      ? later
                      : list.length
                        ? `${list.length} ${list.length === 1 ? 'conhecida' : 'conhecidas'}`
                        : ''}
                  </span>
                </div>
                {list.length ? (
                  <ul className={handles.ksRows}>{list.map(row)}</ul>
                ) : (
                  <p className={handles.ksNone}>Nenhuma ainda.</p>
                )}
              </section>
            );
          })}
        </div>
        {open && (
          <Reading
            key={open.key}
            spell={open.spell}
            circle={open.circle}
            origins={grantOrigins(open.spell, limits)}
            onClose={() => setOpenKey('')}
            why={
              outside(open)
                ? `Fora da regra do arquétipo. ${outside(open)}`
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
};

export default KitSpells;
