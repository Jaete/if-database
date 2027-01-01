'use client';

import { useState } from 'react';
import type ISpell from '@/db/spells/spell.d';
import type { IPlayerSpell } from '@/db/citizens/citizen';
import {
  circleName,
  grantOrigins,
  isCircleOpen,
  whyNotLearn,
  isOnClassList,
  type ICastingLimits,
} from '@/lib/classRules/casting';
import { norm } from '@/lib/classView/screen';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { LockIcon } from '../../../Icons';
import { spellSchoolText } from '@/db/l10n/spells';
import LevelUpButton from '../../../LevelUpButton';
import SearchBox from '../../../SearchBox';
import ToggleSwitch from '../../../ToggleSwitch';
import LevelUpPill from '../../LevelUpPill';
import LevelUpViewHandles from '../../LevelUpView/handles';
import Reading from '../../SpellReading';
import { costText, metaOf } from '../../kitSpellsModel';
import KitSpellsHandles from '../../kitSpellsHandles';
import KitSpellLayerHandles from '../handles';

interface IProps {
  spells: ISpell[];
  limits: ICastingLimits;
  known: ReadonlySet<string>;
  staff: boolean;
  busy: boolean;
  onTake: (spell: ISpell, reason: string) => void;
}

/** The whole grimoire, with what may be learned and why not. */
const Pick = ({ spells, limits, known, staff, busy, onTake }: IProps) => {
  const handles = useCssHandles(KitSpellLayerHandles);
  const list = useCssHandles(KitSpellsHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const [query, setQuery] = useState('');
  const [onlyFree, setOnlyFree] = useState(false);
  const [focus, setFocus] = useState('');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  // Only on the phone is the reading a sheet over the list.
  const narrow = useMediaQuery('(max-width: 749px)');
  useEscapeLayer(open && narrow, () => setOpen(false));

  const q = norm(query);
  const shown = spells
    .filter(
      (s) =>
        (!q || norm(`${s.name} ${spellSchoolText(s)}`).includes(q)) &&
        (!onlyFree || (!known.has(String(s._id)) && !whyNotLearn(s, limits)))
    )
    .sort(
      (a, b) => a.circle - b.circle || a.name.localeCompare(b.name, 'pt-BR')
    );
  const other = (s: ISpell) =>
    (limits.only === 'protection' && !s.protection) ||
    !isOnClassList(s, limits);
  const circles = [
    ...new Set(shown.filter((s) => !other(s)).map((s) => s.circle)),
  ];
  const groups = [
    ...circles.map((c) => ({
      key: String(c),
      title: circleName(c),
      note: isCircleOpen(c, limits)
        ? ''
        : limits.opensAt[c] === undefined
          ? 'Fora do arquétipo'
          : `Abre no nível ${limits.opensAt[c]}`,
      spells: shown.filter((s) => !other(s) && s.circle === c),
    })),
    {
      key: 'other',
      title: 'Outras magias',
      note:
        limits.only === 'protection'
          ? 'Só magias de Proteção'
          : 'Fora da lista da classe',
      spells: shown.filter(other),
    },
  ].filter((g) => g.spells.length);

  const current = spells.find((s) => String(s._id) === focus);
  const why = current ? whyNotLearn(current, limits) : '';

  const row = (spell: ISpell) => {
    const id = String(spell._id);
    const sheet = spell as unknown as IPlayerSpell;
    return (
      <li key={id} className={list.ksRow} data-on={id === focus || undefined}>
        <button
          type="button"
          className={list.ksRowName}
          onClick={() => {
            if (id !== focus) setReason('');
            setFocus(id);
            setOpen(true);
          }}
        >
          <b className={list.ksRowTitle}>{spell.name}</b>
          <span className={list.ksRowMeta}>
            {[
              other(spell) && circleName(spell.circle),
              spellSchoolText(spell),
              metaOf(sheet),
              ...grantOrigins(spell, limits),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </button>
        <span
          className={`${list.ksCost}${
            spell.mpCost ? '' : ` ${applyModifiers(list.ksCost, 'none')}`
          }`}
        >
          {costText(spell.mpCost)}
        </span>
        {known.has(id) ? (
          <span className={handles.kspKnown}>
            <LevelUpPill tone="ok">Conhecida</LevelUpPill>
          </span>
        ) : (
          whyNotLearn(spell, limits) && (
            <span className={handles.kspLock}>
              <LockIcon />
            </span>
          )
        )}
      </li>
    );
  };

  return (
    <div className={handles.kspBody}>
      <div className={`${lu.luPane} ${handles.kspPane}`}>
        <div className={handles.kspTools}>
          <SearchBox
            value={query}
            onChange={setQuery}
            label="Buscar magia"
            placeholder="Nome ou escola"
          />
          <ToggleSwitch
            label="Só as que posso aprender"
            checked={onlyFree}
            onChange={setOnlyFree}
          />
        </div>
        {groups.map((group) => (
          <section
            key={group.key}
            className={handles.kspGroup}
            data-off={group.note ? true : undefined}
          >
            <h4 className={handles.kspGroupHead}>
              {group.title}
              {group.note && (
                <span className={handles.kspGroupNote}>{group.note}</span>
              )}
            </h4>
            <ul className={list.ksRows}>{group.spells.map(row)}</ul>
          </section>
        ))}
        {!groups.length && (
          <p className={list.ksNone}>Nenhuma magia encontrada.</p>
        )}
      </div>
      <div
        className={`${handles.kspAside}${
          current && open ? ` ${applyModifiers(handles.kspAside, 'open')}` : ''
        }`}
      >
        {current && open ? (
          <Reading
            key={focus}
            spell={current as unknown as IPlayerSpell}
            circle={current.circle}
            origins={grantOrigins(current, limits)}
            why={why || undefined}
            onClose={() => setOpen(false)}
          >
            <div className={handles.kspDo}>
              {known.has(focus) ? (
                <LevelUpPill tone="ok">Já conhecida</LevelUpPill>
              ) : why && staff ? (
                <>
                  <label className={handles.kspField}>
                    Justificativa da staff
                    <input
                      type="text"
                      maxLength={200}
                      value={reason}
                      placeholder="Por que usar mesmo assim"
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <LevelUpButton
                    variant="primary"
                    disabled={!reason.trim()}
                    onClick={() => onTake(current, reason.trim())}
                  >
                    Adicionar mesmo assim
                  </LevelUpButton>
                </>
              ) : (
                <LevelUpButton
                  variant="primary"
                  busy={busy}
                  disabled={!!why}
                  onClick={() => onTake(current, '')}
                >
                  {staff ? 'Adicionar' : 'Aprender'}
                </LevelUpButton>
              )}
            </div>
          </Reading>
        ) : (
          <p className={handles.kspAsideHint}>Toque em uma magia para ler.</p>
        )}
      </div>
    </div>
  );
};

export default Pick;
