'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { IKitArchetypeOption } from '@/lib/levelUp';
import type { IClassViewPower } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { leadOf, norm } from '@/lib/classView/screen';
import { withoutPreamble } from '@/lib/classRules/sheetView';
import { sheetSounds } from '@/lib/sheetSounds';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import ActivationLabel from '../../ActivationLabel';
import GameText from '../../GameText';
import ClassDescription from '../../ClassDescription';
import PowerUsage from '../../PowerUsage';
import SearchBox from '../../SearchBox';
import Segmented from '../../Segmented';
import LevelUpButton from '../../LevelUpButton';
import LevelUpPill from '../LevelUpPill';
import { ArrowLeftIcon, CheckIcon, LockIcon } from '../../Icons';
import KitReasonField, { type IStaffPick } from '../KitReasonField';
import KitFlowHandles from './handles';

interface IProps {
  options: IKitArchetypeOption[];
  value: string | null;
  level: number;
  /** "Decidir depois", when the choice may wait. */
  defer?: { checked: boolean; onToggle: () => void };
  staff?: IStaffPick;
  onPick: (id: string) => void;
}

/** Filter by what the archetype does, over its free-text roles. */
const ROLES: [string, string, RegExp][] = [
  ['dps', 'Ataque', /dps|armas naturais/],
  ['tank', 'Defesa', /tank|protecao/],
  ['controle', 'Controle', /controle|captura/],
  ['mobilidade', 'Mobilidade', /mobilidade/],
  ['versatil', 'Versátil', /versatil|adaptacao|mimetismo/],
];

/** One power, folded. */
export const KitPowerMini = ({ power }: { power: IClassViewPower }) => {
  const handles = useCssHandles(KitFlowHandles);
  return (
    <details className={handles.kfMini}>
      <summary>
        <span className={handles.kfRowLevel}>{power.level ?? 1}</span>
        <b>{power.name}</b>
        <small>
          <ActivationLabel usage={power} />
          {power.cost && <span>{power.cost}</span>}
        </small>
      </summary>
      <PowerUsage usage={power} />
      <ClassDescription
        text={withoutPreamble(
          power.description || power.summary || leadOf(power)
        )}
        tables={power.tables.map((t) => ({ headers: t.head, rows: t.rows }))}
      />
    </details>
  );
};

/** Roster on the left, the archetype on the stage. */
const KitArchetypePicker = ({
  options,
  value,
  level,
  defer,
  staff,
  onPick,
}: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const [role, setRole] = useState('');
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(value ?? '');
  const [open, setOpen] = useState(false);
  const narrow = useMediaQuery('(max-width: 749px)');
  useEscapeLayer(open && narrow, () => setOpen(false));

  const q = norm(query);
  const does = ROLES.find((r) => r[0] === role)?.[2];
  const list = options
    .filter((a) => !q || norm(`${a.name} ${a.roles.join(' ')}`).includes(q))
    .filter((a) => !does || does.test(norm(a.roles.join(' '))))
    .sort((a, b) => Number(!a.eligible) - Number(!b.eligible));
  const current =
    options.find((a) => a.id === focus) ??
    (defer?.checked ? undefined : list[0]);
  const reach = options.filter((a) => a.eligible).length;

  const stage = (a: IKitArchetypeOption) => {
    const now = a.abilities.filter((p) => (p.level ?? 1) <= level);
    const later = a.abilities.filter((p) => (p.level ?? 1) > level);
    const why = a.eligible ? '' : a.reasons.join(' ');
    return (
      <>
        {a.image && (
          <Image
            className={handles.kfStageImage}
            src={a.image.url}
            alt={a.image.alt}
            width={1280}
            height={720}
            unoptimized
          />
        )}
        <div className={handles.kfStageHead}>
          <div>
            <h3>{a.name}</h3>
            <span className={handles.kfMuted}>{a.roles.join(' · ')}</span>
          </div>
          {value === a.id ? (
            <LevelUpPill tone="ok">Escolhido</LevelUpPill>
          ) : (
            (a.eligible || staff) && (
              <LevelUpButton
                variant="primary"
                disabled={!a.eligible && !staff?.reason.trim()}
                aria-label={`Escolher ${a.name}`}
                onClick={() => {
                  onPick(a.id);
                  sheetSounds.play('pick');
                }}
              >
                {a.eligible ? 'Escolher' : 'Usar mesmo assim'}
              </LevelUpButton>
            )
          )}
        </div>
        {why && (
          <p className={handles.kfReason}>
            <LockIcon />
            <span>{why}</span>
          </p>
        )}
        {why && staff && <KitReasonField staff={staff} />}
        {a.notes.map((n) => (
          <p key={n} className={handles.kfMuted}>
            {n}
          </p>
        ))}
        {a.quote && <q>{a.quote}</q>}
        {a.description[0] && <GameText text={a.description[0]} />}
        <h4>
          {now.length > 1 ? 'Entram agora, todas de uma vez' : 'Entra agora'}
        </h4>
        {now.map((p) => (
          <KitPowerMini key={p.id} power={p} />
        ))}
        {now.length === 0 && (
          <p className={handles.kfMuted}>Nada neste nível.</p>
        )}
        {later.length > 0 && (
          <details className={handles.kfGroup}>
            <summary>
              <b>Chegam depois</b>
              <small>níveis {later.map((p) => p.level).join(', ')}</small>
            </summary>
            {later.map((p) => (
              <KitPowerMini key={p.id} power={p} />
            ))}
          </details>
        )}
        {a.techniques.length > 0 && (
          <details className={handles.kfGroup}>
            <summary>
              <b>Técnicas exclusivas que ele libera</b>
              <span>{a.techniques.length}</span>
            </summary>
            {a.techniques.map((p) => (
              <KitPowerMini key={p.id} power={p} />
            ))}
          </details>
        )}
      </>
    );
  };

  return (
    <div
      className={`${handles.kfArc}${
        open ? ` ${applyModifiers(handles.kfArc, 'open')}` : ''
      }`}
    >
      <div className={handles.kfArcList}>
        {defer && (
          <button
            type="button"
            role="checkbox"
            className={handles.kfDefer}
            aria-checked={defer.checked}
            onClick={defer.onToggle}
          >
            <i>{defer.checked && <CheckIcon />}</i>
            <span>
              <b>Decidir depois</b>
              <small>
                Você sobe de nível sem arquétipo. Quando escolher, recebe tudo o
                que já teria ganho, e o retreinamento continua guardado.
              </small>
            </span>
          </button>
        )}
        <SearchBox
          value={query}
          onChange={setQuery}
          label="Buscar arquétipo"
          placeholder="Nome ou papel"
        />
        <Segmented
          label="Papel"
          variant="tabs"
          value={role}
          onChange={setRole}
          options={[
            { value: '', label: 'Todos' },
            ...ROLES.map(([value, label]) => ({ value, label })),
          ]}
        />
        <p className={handles.kfMuted}>
          {list.length} de {options.length} · {reach} ao seu alcance
        </p>
        <ul className={handles.kfRoster}>
          {list.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className={handles.kfRosterBtn}
                aria-current={current?.id === a.id ? 'true' : undefined}
                data-locked={!a.eligible || undefined}
                onClick={() => {
                  setFocus(a.id);
                  setOpen(true);
                }}
              >
                <span className={handles.kfRosterThumb} aria-hidden="true">
                  {a.image ? (
                    <Image
                      src={a.image.url}
                      alt=""
                      width={320}
                      height={180}
                      unoptimized
                    />
                  ) : (
                    a.name[0]
                  )}
                </span>
                <span className={handles.kfRowText}>
                  <b>{a.name}</b>
                  <span className={handles.kfRowLead}>
                    {a.eligible ? a.roles.join(' · ') : a.reasons.join(' ')}
                  </span>
                </span>
                {value === a.id ? (
                  <CheckIcon aria-label="Escolhido" />
                ) : (
                  !a.eligible && <LockIcon aria-label="Travado" />
                )}
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li className={handles.kfEmpty}>
              Nenhum arquétipo com essa busca.
            </li>
          )}
        </ul>
      </div>
      <div className={handles.kfStage}>
        <button
          type="button"
          className={`${handles.kfLink} ${handles.kfStageBack}`}
          onClick={() => setOpen(false)}
        >
          <ArrowLeftIcon />
          Todos os arquétipos
        </button>
        {current ? (
          stage(current)
        ) : (
          <p className={handles.kfMuted}>
            Você vai decidir depois. Toque em um arquétipo para ler sem
            compromisso.
          </p>
        )}
      </div>
    </div>
  );
};

export default KitArchetypePicker;
